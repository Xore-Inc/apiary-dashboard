import { describe, expect, it } from 'vitest'
import {
  MIN_SECRET_LENGTH,
  readShareSecret,
  resolveSharedRun,
  signShareToken,
  verifyShareToken,
} from './runShare'

const SECRET = 'x'.repeat(MIN_SECRET_LENGTH)
const NOW = 1_800_000_000
const claims = {
  run: 'run_' + 'a'.repeat(64),
  share: 'share_' + 'b'.repeat(32),
  exp: NOW + 3600,
}

describe('share tokens', () => {
  it('verify a token signed with the same secret, before expiry', () => {
    const token = signShareToken(claims, SECRET)
    const result = verifyShareToken(token, SECRET, NOW)
    expect(result).toEqual({ ok: true, claims: { v: 1, ...claims } })
  })

  it('refuse a token at and after its expiry', () => {
    const token = signShareToken(claims, SECRET)
    expect(verifyShareToken(token, SECRET, claims.exp)).toEqual({
      ok: false,
      reason: 'expired',
    })
    expect(verifyShareToken(token, SECRET, claims.exp + 60)).toEqual({
      ok: false,
      reason: 'expired',
    })
  })

  it('refuse a payload whose expiry was edited, even by one second', () => {
    const token = signShareToken(claims, SECRET)
    const [payload, signature] = token.split('.')
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    )
    const extended = Buffer.from(
      JSON.stringify({ ...decoded, exp: decoded.exp + 1 }),
    ).toString('base64url')
    expect(verifyShareToken(`${extended}.${signature}`, SECRET, NOW)).toEqual({
      ok: false,
      reason: 'signature',
    })
  })

  it('refuse a payload that names another run', () => {
    const token = signShareToken(claims, SECRET)
    const [, signature] = token.split('.')
    const swapped = Buffer.from(
      JSON.stringify({
        v: 1,
        run: 'run_' + 'c'.repeat(64),
        share: claims.share,
        exp: claims.exp,
      }),
    ).toString('base64url')
    expect(verifyShareToken(`${swapped}.${signature}`, SECRET, NOW)).toEqual({
      ok: false,
      reason: 'signature',
    })
  })

  it('refuse a signature from another secret', () => {
    const token = signShareToken(claims, 'y'.repeat(MIN_SECRET_LENGTH))
    expect(verifyShareToken(token, SECRET, NOW)).toEqual({
      ok: false,
      reason: 'signature',
    })
  })

  it('refuse a mangled signature or a signature of the wrong length', () => {
    const token = signShareToken(claims, SECRET)
    const [payload, signature] = token.split('.')
    expect(
      verifyShareToken(`${payload}.${signature.slice(0, -2)}`, SECRET, NOW),
    ).toEqual({ ok: false, reason: 'signature' })
    expect(verifyShareToken(`${payload}.`, SECRET, NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it('refuse anything that is not two parts with JSON claims', () => {
    expect(verifyShareToken('', SECRET, NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    })
    expect(verifyShareToken('a.b.c', SECRET, NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    })
    const junk = Buffer.from('{not json').toString('base64url')
    const sig = Buffer.from('x').toString('base64url')
    expect(verifyShareToken(`${junk}.${sig}`, SECRET, NOW)).toEqual({
      ok: false,
      reason: 'signature',
    })
  })

  it('will not sign with a short secret', () => {
    expect(() => signShareToken(claims, 'short')).toThrow(/too short/)
  })
})

describe('the share secret', () => {
  it('comes from the environment, or from the 0600 file it names', () => {
    expect(readShareSecret({ SHARE_LINK_SECRET: SECRET }, () => '')).toBe(
      SECRET,
    )
    expect(
      readShareSecret(
        { SHARE_LINK_SECRET_FILE: '/run/s' },
        () => `${SECRET}\n`,
      ),
    ).toBe(SECRET)
  })

  it('refuses to run without a usable secret', () => {
    expect(() => readShareSecret({}, () => '')).toThrow(/not configured/)
    expect(() =>
      readShareSecret({ SHARE_LINK_SECRET: 'short' }, () => ''),
    ).toThrow(/not configured/)
  })
})

describe('resolving a link', () => {
  const view = { run: { id: 'run' }, share: { id: 'share' } }

  function deps(
    fetchView: (run: string, share: string) => Promise<unknown | null>,
    now = NOW,
  ) {
    const events: Array<{ outcome: string }> = []
    return {
      events,
      deps: {
        secret: SECRET,
        nowSeconds: now,
        fetchView,
        log: (event: { outcome: string }) => events.push(event),
      },
    }
  }

  it('shows the redacted view while the share is live, and logs the access', async () => {
    const token = signShareToken(claims, SECRET)
    const seen = deps(async () => view)
    expect(await resolveSharedRun(token, seen.deps)).toEqual({
      kind: 'ok',
      view,
    })
    expect(seen.events).toEqual([
      { outcome: 'ok', run: claims.run, share: claims.share },
    ])
  })

  it('refuses a revoked (or unknown) share even though its token is valid', async () => {
    const token = signShareToken(claims, SECRET)
    const seen = deps(async () => null)
    expect(await resolveSharedRun(token, seen.deps)).toEqual({
      kind: 'refused',
      reason: 'unavailable',
    })
    expect(seen.events.at(-1)?.outcome).toBe('unavailable')
  })

  it('refuses an expired token without asking the backend', async () => {
    const token = signShareToken(claims, SECRET)
    let asked = false
    const seen = deps(async () => {
      asked = true
      return view
    }, claims.exp + 1)
    expect(await resolveSharedRun(token, seen.deps)).toEqual({
      kind: 'refused',
      reason: 'expired',
    })
    expect(asked).toBe(false)
  })

  it('refuses a tampered token without asking the backend, and never logs the token', async () => {
    const token = signShareToken(claims, SECRET)
    let asked = false
    const seen = deps(async () => {
      asked = true
      return view
    })
    const tampered = `${token.slice(0, -2)}AA`
    expect(await resolveSharedRun(tampered, seen.deps)).toEqual({
      kind: 'refused',
      reason: 'signature',
    })
    expect(asked).toBe(false)
    expect(JSON.stringify(seen.events)).not.toContain(token)
  })
})

describe('opening a link without a session (access codes)', () => {
  const view = { run: { id: 'run' }, share: { id: 'share' } }
  const token = () => signShareToken(claims, SECRET)
  const base = (over: Partial<Parameters<typeof resolveSharedRun>[1]>) => ({
    secret: SECRET,
    nowSeconds: NOW,
    fetchView: async () => view as unknown,
    log: () => {},
    ...over,
  })

  it('asks for the code before anything is fetched or counted', async () => {
    let asked = 0
    let counted = 0
    const outcome = await resolveSharedRun(
      token(),
      base({
        signedIn: false,
        code: '  ',
        fetchView: async () => (asked++, view),
        reserveAttempt: async () => (counted++, true),
      }),
    )
    expect(outcome).toEqual({ kind: 'refused', reason: 'code' })
    expect([asked, counted]).toEqual([0, 0])
  })

  it('counts a code attempt first and stops at the address limit', async () => {
    let asked = 0
    const outcome = await resolveSharedRun(
      token(),
      base({
        signedIn: false,
        code: 'ABCD234567',
        fetchView: async () => (asked++, view),
        reserveAttempt: async () => false,
      }),
    )
    expect(outcome).toEqual({ kind: 'refused', reason: 'rate' })
    expect(asked).toBe(0)
  })

  it('passes on the backend refusals of the code and of a locked link', async () => {
    expect(
      await resolveSharedRun(
        token(),
        base({
          signedIn: false,
          code: 'x',
          fetchView: async () => ({ refused: 'code' }),
        }),
      ),
    ).toEqual({ kind: 'refused', reason: 'code' })
    expect(
      await resolveSharedRun(
        token(),
        base({
          signedIn: false,
          code: 'x',
          fetchView: async () => ({ refused: 'locked' }),
        }),
      ),
    ).toEqual({ kind: 'refused', reason: 'locked' })
  })

  it('opens with the right code, and for a signed-in caller without one', async () => {
    expect(
      await resolveSharedRun(token(), base({ signedIn: false, code: 'right' })),
    ).toEqual({ kind: 'ok', view })
    expect(await resolveSharedRun(token(), base({ signedIn: true }))).toEqual({
      kind: 'ok',
      view,
    })
  })
})
