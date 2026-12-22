// Session revocation (#599): a session is only as good as Keycloak's last
// word on it. Once a session is RECHECK_INTERVAL_MS old, the next request
// that reads it trades its refresh token at Keycloak for the user's current
// role. A user disabled, signed out or whose session was ended at Keycloak
// gets a refused grant, and the session is deleted; a demoted user's next
// tokens carry the new role, which replaces the stored one. So a change at
// the identity provider reaches the dashboard within about a minute of the
// user's next request, not after the 12-hour session lifetime.
//
// Keycloak rotates refresh tokens (each one works once), so the trade runs
// under a short Redis lock per session: one request across every instance
// refreshes, and re-reads the session under the lock first, so it never
// spends a token another request already used. Server-only.
import { randomBytes } from 'node:crypto'
import { safeLogText } from '#/server/logText'
import { warnThrottled } from './faults'
import { sameValue } from './loginBinding'
import type {
  RedisLike,
  Session,
  SessionStore,
  UpdatableSessionStore,
} from './session'

/** How long Keycloak's last answer stands before the next request asks again. */
export const RECHECK_INTERVAL_MS = 60_000
/** How long a session outlives its last good check while Keycloak cannot be
 * reached. Past it the session answers as signed out (it is kept, so it works
 * again once Keycloak answers), never as still valid. */
export const RECHECK_GRACE_MS = 5 * 60_000
/** Longer than one refresh can take (the OIDC client's own timeout is 30 s
 * at most; Keycloak answers in milliseconds). */
const LOCK_MS = 30_000
const LOCK_PREFIX = 'bff:session-check:'

/** What Keycloak said about a session. `ok` carries the fields that replace
 * the stored ones; `revoked` means the session must end; `unreachable` means
 * no answer, which decides nothing. */
export type RecheckResult =
  | {
      kind: 'ok'
      update: Pick<
        Session,
        | 'role'
        | 'username'
        | 'displayName'
        | 'email'
        | 'refreshToken'
        | 'idToken'
      >
    }
  | { kind: 'revoked'; reason: string }
  | { kind: 'unreachable'; error: unknown }

export type Recheck = (session: Session) => Promise<RecheckResult>

/** One holder per session at a time; `acquire` answers null when another
 * holds it. */
export interface RecheckLock {
  acquire: (sid: string) => Promise<string | null>
  release: (sid: string, token: string) => Promise<void>
}

export function redisRecheckLock(client: RedisLike): RecheckLock {
  return {
    async acquire(sid) {
      const token = randomBytes(16).toString('base64url')
      const set = await client.set(
        LOCK_PREFIX + sid,
        token,
        'PX',
        LOCK_MS,
        'NX',
      )
      return set === 'OK' ? token : null
    },
    async release(sid, token) {
      // Only our own lock: one that timed out may belong to another request.
      const held = await client.get(LOCK_PREFIX + sid)
      if (held && sameValue(held, token)) await client.del(LOCK_PREFIX + sid)
    },
  }
}

export class RecheckingSessionStore implements SessionStore {
  constructor(
    private readonly inner: UpdatableSessionStore,
    private readonly recheck: Recheck,
    private readonly lock: RecheckLock,
    private readonly now: () => number = Date.now,
  ) {}

  create(data: Omit<Session, 'createdAt'>): Promise<string> {
    return this.inner.create({ ...data, checkedAt: this.now() })
  }

  destroy(sid: string | undefined): Promise<void> {
    return this.inner.destroy(sid)
  }

  async get(sid: string | undefined): Promise<Session | null> {
    const session = await this.inner.get(sid)
    if (!session || !sid) return null
    // A session from before #599 has no refresh token and so cannot be
    // re-checked: it ends, and the user signs in once more.
    if (!session.refreshToken) {
      await this.inner.destroy(sid)
      return null
    }
    if (this.fresh(session)) return session
    const token = await this.lock.acquire(sid)
    // Another request is asking Keycloak right now; its answer lands shortly.
    if (!token) return this.withinGrace(session) ? session : null
    try {
      return await this.recheckUnderLock(sid)
    } finally {
      await this.lock.release(sid, token)
    }
  }

  private async recheckUnderLock(sid: string): Promise<Session | null> {
    // Re-read: the request that held the lock before may have refreshed it,
    // and its refresh token is the only one that still works.
    const current = await this.inner.get(sid)
    if (!current?.refreshToken) return null
    if (this.fresh(current)) return current
    const result = await this.recheck(current)
    if (result.kind === 'revoked') {
      await this.inner.destroy(sid)
      // No name: who it was is in the identity provider's own records.
      console.info(
        `[session] ended: Keycloak refused the refresh (${safeLogText(result.reason)})`,
      )
      return null
    }
    if (result.kind === 'unreachable') {
      warnThrottled(
        '[session] Keycloak did not answer the re-check:',
        result.error,
      )
      return this.withinGrace(current) ? current : null
    }
    const next: Session = {
      ...current,
      ...result.update,
      checkedAt: this.now(),
    }
    await this.inner.update(sid, next)
    return next
  }

  private age(session: Session): number {
    return this.now() - (session.checkedAt ?? session.createdAt)
  }

  private fresh(session: Session): boolean {
    return this.age(session) < RECHECK_INTERVAL_MS
  }

  private withinGrace(session: Session): boolean {
    return this.age(session) < RECHECK_INTERVAL_MS + RECHECK_GRACE_MS
  }
}
