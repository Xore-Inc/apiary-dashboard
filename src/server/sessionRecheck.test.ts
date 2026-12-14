import { describe, expect, it, vi } from 'vitest'
import { fakeRedis } from './fakeRedis.test-util'
import { MemorySessionStore, RedisSessionStore } from './session'
import type { Session } from './session'
import {
  RECHECK_GRACE_MS,
  RECHECK_INTERVAL_MS,
  RecheckingSessionStore,
  redisRecheckLock,
} from './sessionRecheck'
import type { Recheck, RecheckLock, RecheckResult } from './sessionRecheck'

const account = {
  sub: 's',
  username: 'u',
  displayName: 'U',
  email: 'u@example.test',
  role: 'admin' as const,
  idToken: 'id-1',
  refreshToken: 'rt-1',
}

/** A lock in this process: what Redis does across instances. */
function memoryLock(): RecheckLock & { held: Set<string> } {
  const held = new Set<string>()
  return {
    held,
    acquire: async (sid) => (held.has(sid) ? null : (held.add(sid), sid)),
    release: async (sid) => void held.delete(sid),
  }
}

function setup(answers: RecheckResult[] = []) {
  let clock = 1_000_000
  const now = () => clock
  const inner = new MemorySessionStore(now)
  const recheck = vi.fn<Recheck>(async () => {
    const next = answers.shift()
    if (!next) throw new Error('unexpected re-check')
    return next
  })
  const lock = memoryLock()
  const store = new RecheckingSessionStore(inner, recheck, lock, now)
  return {
    inner,
    recheck,
    lock,
    store,
    advance: (ms: number) => void (clock += ms),
    now,
  }
}

const ok = (update: Partial<Session> = {}): RecheckResult => ({
  kind: 'ok',
  update: {
    role: 'admin',
    username: 'u',
    displayName: 'U',
    email: 'u@example.test',
    idToken: 'id-2',
    refreshToken: 'rt-2',
    ...update,
  },
})

describe('session re-check against Keycloak (#599)', () => {
  it('serves a session Keycloak confirmed within the interval without asking', async () => {
    const { store, recheck, advance } = setup()
    const sid = await store.create(account)
    advance(RECHECK_INTERVAL_MS - 1)
    expect(await store.get(sid)).toMatchObject({ role: 'admin' })
    expect(recheck).not.toHaveBeenCalled()
  })

  it('takes the role and the rotated tokens from the next answer', async () => {
    const { store, inner, recheck, advance, now } = setup([
      ok({ role: 'viewer' }),
    ])
    const sid = await store.create(account)
    advance(RECHECK_INTERVAL_MS)
    const session = await store.get(sid)
    expect(recheck).toHaveBeenCalledWith(
      expect.objectContaining({ refreshToken: 'rt-1' }),
    )
    expect(session).toMatchObject({
      role: 'viewer',
      refreshToken: 'rt-2',
      idToken: 'id-2',
      checkedAt: now(),
    })
    expect(await inner.get(sid)).toEqual(session)
    // confirmed again: the next request inside the interval does not ask
    expect(await store.get(sid)).toEqual(session)
    expect(recheck).toHaveBeenCalledTimes(1)
  })

  it('ends a session Keycloak refuses (disabled user, ended SSO session)', async () => {
    const { store, inner, advance } = setup([
      { kind: 'revoked', reason: 'invalid_grant' },
    ])
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const sid = await store.create(account)
    advance(RECHECK_INTERVAL_MS)
    expect(await store.get(sid)).toBeNull()
    expect(await inner.get(sid)).toBeNull()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('invalid_grant'))
    info.mockRestore()
  })

  it('keeps a session through a short Keycloak outage, then answers signed out', async () => {
    const { store, inner, advance } = setup([
      { kind: 'unreachable', error: new Error('ECONNREFUSED') },
      { kind: 'unreachable', error: new Error('ECONNREFUSED') },
      ok(),
    ])
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const sid = await store.create(account)
    advance(RECHECK_INTERVAL_MS)
    expect(await store.get(sid)).toMatchObject({ refreshToken: 'rt-1' })
    advance(RECHECK_GRACE_MS)
    expect(await store.get(sid)).toBeNull()
    // kept, not destroyed: it works again once Keycloak answers
    expect(await inner.get(sid)).not.toBeNull()
    expect(await store.get(sid)).toMatchObject({ refreshToken: 'rt-2' })
    warn.mockRestore()
  })

  it('ends a session from before #599, which has no refresh token', async () => {
    const { store, inner, recheck } = setup()
    const sid = await inner.create({ ...account, refreshToken: undefined })
    expect(await store.get(sid)).toBeNull()
    expect(await inner.get(sid)).toBeNull()
    expect(recheck).not.toHaveBeenCalled()
  })

  it('asks once while another request holds the lock, never spending a used token', async () => {
    const { store, recheck, lock, advance } = setup([ok()])
    const sid = await store.create(account)
    advance(RECHECK_INTERVAL_MS)
    lock.held.add(sid)
    // another request is refreshing: this one serves the last confirmed state
    expect(await store.get(sid)).toMatchObject({ refreshToken: 'rt-1' })
    expect(recheck).not.toHaveBeenCalled()
    lock.held.delete(sid)
    const [a, b] = await Promise.all([store.get(sid), store.get(sid)])
    expect(recheck).toHaveBeenCalledTimes(1)
    expect([a?.refreshToken, b?.refreshToken].sort()).toEqual(['rt-1', 'rt-2'])
  })

  it('re-reads under the lock: a session refreshed meanwhile is not refreshed again', async () => {
    const { store, inner, recheck, advance, now } = setup()
    const sid = await store.create(account)
    advance(RECHECK_INTERVAL_MS)
    const stale = await inner.get(sid)
    // the previous lock holder wrote the rotated token just before
    const original = inner.get.bind(inner)
    let reads = 0
    vi.spyOn(inner, 'get').mockImplementation(async (id) => {
      reads += 1
      return reads === 1
        ? stale
        : { ...(await original(id))!, refreshToken: 'rt-2', checkedAt: now() }
    })
    expect(await store.get(sid)).toMatchObject({ refreshToken: 'rt-2' })
    expect(recheck).not.toHaveBeenCalled()
  })
})

describe('the Redis side of the re-check', () => {
  it('locks one holder per session and releases only its own lock', async () => {
    const redis = fakeRedis()
    const lock = redisRecheckLock(redis)
    const token = await lock.acquire('sid')
    expect(token).toBeTruthy()
    expect(await lock.acquire('sid')).toBeNull()
    await lock.release('sid', 'someone-else')
    expect(await lock.acquire('sid')).toBeNull()
    await lock.release('sid', token!)
    expect(await lock.acquire('sid')).toBeTruthy()
  })

  it('rewrites a live session in place and never revives a deleted one', async () => {
    const redis = fakeRedis()
    const set = vi.spyOn(redis, 'set')
    const store = new RedisSessionStore(redis, () => 5)
    const sid = await store.create(account)
    const updated = { ...account, role: 'viewer' as const, createdAt: 5 }
    await store.update(sid, updated)
    expect(set).toHaveBeenLastCalledWith(
      `bff:session:${sid}`,
      JSON.stringify(updated),
      'KEEPTTL',
      'XX',
    )
    expect(await store.get(sid)).toEqual(updated)
    await store.destroy(sid)
    await store.update(sid, updated)
    expect(await store.get(sid)).toBeNull()
  })
})
