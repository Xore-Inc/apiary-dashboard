// The VPS export identity verifier (APIARY#4432): every way to forge, stretch
// or reuse an assertion is refused with a fixed reason.
import { createHmac, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  EXPORT_AUDIENCE,
  ReplayCache,
  exportIdentityMode,
  exportIdentityPolicy,
  liveStore,
  parseDenylist,
  parseRegistry,
  resetExportIdentityState,
  verifyExportAssertion,
} from './exportIdentity'
import type { VerifyStore } from './exportIdentity'
import {
  fingerprint,
  mint,
  newKeys,
  registryLine,
} from './exportIdentity.testkit'

const KID = 'vps-export-20261206-abcdef'
const PATH = '/export/portbridge-manual-blackhole.txt'
const keys = newKeys()
const now = () => Math.floor(Date.now() / 1000)
const store = (deny: string[] = []): VerifyStore => ({
  registry: parseRegistry(registryLine(KID, keys)),
  denylist: new Set(deny),
  replay: new ReplayCache(),
})
const check = (token: string, s = store(), method = 'GET', path = PATH) =>
  verifyExportAssertion(token, method, path, now(), s)
const b64 = (value: string) => Buffer.from(value).toString('base64url')

describe('verifyExportAssertion', () => {
  it('accepts a well-formed assertion once, and names the caller and kid', () => {
    expect(check(mint(keys, { kid: KID }))).toEqual({
      ok: true,
      caller: 'vps-export',
      kid: KID,
    })
  })

  it('refuses a forged signature (claims edited after signing)', () => {
    const [head, , sig] = mint(keys, { kid: KID }).split('.')
    const forged = b64(
      JSON.stringify({
        iss: 'vps-export',
        sub: 'service:vps-export',
        aud: EXPORT_AUDIENCE,
        iat: now(),
        nbf: now(),
        exp: now() + 300,
        jti: 'f'.repeat(32),
        htm: 'GET',
        htu: PATH,
      }),
    )
    expect(check(`${head}.${forged}.${sig}`)).toMatchObject({
      ok: false,
      reason: 'signature does not verify',
      kid: KID,
    })
  })

  it('refuses a token signed with the wrong key', () => {
    expect(
      check(mint(keys, { kid: KID, signWith: newKeys().privateKey })),
    ).toMatchObject({ ok: false, reason: 'signature does not verify' })
  })

  it('refuses alg none, an unsigned token and alg switching (HS256 keyed with the public key, RS256, ES256)', () => {
    const claims = b64(
      JSON.stringify({
        iss: 'vps-export',
        sub: 'service:vps-export',
        aud: EXPORT_AUDIENCE,
        iat: now(),
        nbf: now(),
        exp: now() + 60,
        jti: 'a'.repeat(32),
        htm: 'GET',
        htu: PATH,
      }),
    )
    const none = `${b64(JSON.stringify({ alg: 'none', typ: 'JWT', kid: KID }))}.${claims}.`
    expect(check(none)).toMatchObject({ ok: false })
    expect(
      check(
        `${b64(JSON.stringify({ alg: 'none', kid: KID }))}.${claims}.${b64('x')}`,
      ),
    ).toMatchObject({ ok: false, reason: 'alg is not EdDSA' })
    const hsHead = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: KID }))
    const hmac = createHmac(
      'sha256',
      keys.publicKey.export({ type: 'spki', format: 'der' }),
    )
      .update(`${hsHead}.${claims}`)
      .digest('base64url')
    expect(check(`${hsHead}.${claims}.${hmac}`)).toMatchObject({
      ok: false,
      reason: 'alg is not EdDSA',
    })
    for (const alg of ['RS256', 'ES256', 'EdDSA ', 'eddsa'])
      expect(
        check(mint(keys, { header: { alg, typ: 'JWT', kid: KID } })),
      ).toMatchObject({ ok: false, reason: 'alg is not EdDSA' })
  })

  it('refuses header fields that point at other keys (jwk, jku, x5u, crit)', () => {
    for (const extra of [
      { jwk: {} },
      { jku: 'https://example.test/k' },
      { x5u: 'https://example.test/c' },
      { crit: ['b64'] },
    ]) {
      expect(
        check(
          mint(keys, {
            header: { alg: 'EdDSA', typ: 'JWT', kid: KID, ...extra },
          }),
        ),
      ).toMatchObject({
        ok: false,
        reason: 'header carries fields other than alg, typ and kid',
      })
    }
  })

  it('refuses an expired token, one not valid yet, and a lifetime over 300 s', () => {
    expect(check(mint(keys, { kid: KID, now: now() - 400 }))).toMatchObject({
      ok: false,
      reason: 'expired',
    })
    expect(check(mint(keys, { kid: KID, now: now() + 120 }))).toMatchObject({
      ok: false,
      reason: 'not valid yet',
    })
    expect(
      check(mint(keys, { kid: KID, claims: { exp: now() + 301 } })),
    ).toMatchObject({ ok: false, reason: 'lifetime is not 1..300 s' })
    expect(
      check(
        mint(keys, {
          kid: KID,
          claims: { nbf: now() + 100, exp: now() + 120 },
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'not valid yet' })
  })

  it('refuses a replayed jti', () => {
    const s = store()
    const token = mint(keys, { kid: KID })
    expect(check(token, s).ok).toBe(true)
    expect(check(token, s)).toMatchObject({ ok: false, reason: 'jti replayed' })
  })

  it('refuses the wrong audience, including the backend audiences and an array', () => {
    for (const aud of [
      'apiary-backend',
      'apiary-backend:api',
      'apiary-dashboard',
      [EXPORT_AUDIENCE],
    ]) {
      expect(check(mint(keys, { kid: KID, claims: { aud } }))).toMatchObject({
        ok: false,
        reason: 'aud is not the export audience',
      })
    }
  })

  it('refuses a token used off its route: another path, another method, or minted for another path', () => {
    expect(
      check(mint(keys, { kid: KID }), store(), 'GET', '/export/other.txt'),
    ).toMatchObject({ ok: false, reason: 'htm/htu do not match this request' })
    expect(
      check(mint(keys, { kid: KID }), store(), 'POST', PATH),
    ).toMatchObject({ ok: false, reason: 'htm/htu do not match this request' })
    const elsewhere = mint(keys, {
      kid: KID,
      claims: { htu: '/api/download/events.csv' },
    })
    expect(
      check(elsewhere, store(), 'GET', '/api/download/events.csv'),
    ).toMatchObject({
      ok: false,
      reason: 'route is outside the caller allow-list',
    })
    expect(check(elsewhere)).toMatchObject({
      ok: false,
      reason: 'htm/htu do not match this request',
    })
  })

  it('refuses an unknown or denylisted kid, and a denylisted key fingerprint', () => {
    expect(
      check(mint(keys, { kid: 'vps-export-20261206-000000' })),
    ).toMatchObject({ ok: false, reason: 'kid is not registered' })
    expect(check(mint(keys, { kid: KID }), store([KID]))).toMatchObject({
      ok: false,
      reason: 'kid or key is denylisted',
    })
    expect(
      check(mint(keys, { kid: KID }), store([fingerprint(keys)])),
    ).toMatchObject({ ok: false, reason: 'kid or key is denylisted' })
  })

  it('refuses extra or missing claims: a service identity never carries a role or a username', () => {
    for (const claims of [
      { role: 'admin' },
      { username: 'root' },
      { scope: 'all' },
    ]) {
      expect(check(mint(keys, { kid: KID, claims }))).toMatchObject({
        ok: false,
        reason:
          'claim set is not exactly iss, sub, aud, iat, nbf, exp, jti, htm, htu',
      })
    }
    expect(check(mint(keys, { kid: KID, drop: ['jti'] }))).toMatchObject({
      ok: false,
    })
    expect(
      check(mint(keys, { kid: KID, claims: { iss: 'dashboard' } })),
    ).toMatchObject({
      ok: false,
      reason: 'iss/sub do not name the caller of this kid',
    })
    expect(
      check(mint(keys, { kid: KID, claims: { jti: 'short' } })),
    ).toMatchObject({ ok: false, reason: 'no valid jti' })
  })

  it('refuses a non-canonical spelling of a valid signature', () => {
    const token = mint(keys, { kid: KID })
    const [head, claims, sig] = token.split('.')
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    const last = alphabet.indexOf(sig[sig.length - 1])
    const sibling = alphabet[(last & ~0b1111) | ((last + 1) & 0b1111)]
    expect(
      check(`${head}.${claims}.${sig.slice(0, -1)}${sibling}`),
    ).toMatchObject({ ok: false, reason: 'signature does not verify' })
  })

  it('refuses junk without throwing', () => {
    for (const token of [
      '',
      'a.b',
      'a.b.c.d',
      '!!.??.**',
      `${'a'.repeat(5000)}.b.c`,
      'eyJ.eyJ.eyJ',
    ])
      expect(check(token).ok).toBe(false)
  })

  it('fails closed when the replay cache is full of live entries', () => {
    const cache = new ReplayCache(2)
    expect(cache.claim('a', now() + 60, now())).toBe('fresh')
    expect(cache.claim('b', now() + 60, now())).toBe('fresh')
    expect(cache.claim('c', now() + 60, now())).toBe('full')
    expect(cache.claim('d', now() + 60, now() + 200)).toBe('fresh')
  })
})

describe('registry and denylist', () => {
  it('refuses unknown callers (prototype names too), non-Ed25519 keys, duplicate kids and keys, and junk', () => {
    expect(() => parseRegistry(registryLine(KID, keys, 'dashboard'))).toThrow()
    for (const caller of [
      'constructor',
      'toString',
      '__proto__',
      'hasOwnProperty',
    ])
      expect(() => parseRegistry(registryLine(KID, keys, caller))).toThrow()
    expect(() =>
      parseRegistry(
        `${registryLine(KID, keys)}\n${registryLine('vps-export-20261206-000002', keys)}`,
      ),
    ).toThrow()
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .publicKey.export({ type: 'spki', format: 'der' })
      .toString('base64')
    expect(() => parseRegistry(`${KID} vps-export ${rsa}`)).toThrow()
    expect(() =>
      parseRegistry(
        `${registryLine(KID, keys)}\n${registryLine(KID, newKeys())}`,
      ),
    ).toThrow()
    expect(() => parseRegistry('one two')).toThrow()
    expect(
      parseRegistry(`# comment\n\n${registryLine(KID, keys)}\n`).size,
    ).toBe(1)
    expect(() => parseDenylist('not a kid!')).toThrow()
    expect(parseDenylist(`${KID}\n${fingerprint(keys)}\n`).size).toBe(2)
  })

  it("skips a registry line whose key is one of the dashboard's own signing keys", () => {
    const own = new Set([
      keys.publicKey
        .export({ type: 'spki', format: 'der' })
        .subarray(-32)
        .toString('hex'),
    ])
    expect(parseRegistry(registryLine(KID, keys), own).size).toBe(0)
  })
})

describe('the live store', () => {
  const dir = mkdtempSync(join(tmpdir(), 'export-identity-'))
  const registry = join(dir, 'registry')
  const denylist = join(dir, 'denylist')
  afterEach(() => resetExportIdentityState())

  it('revokes within seconds of a denylist edit, without a restart, and keeps the last good denylist when it breaks', () => {
    writeFileSync(registry, `${registryLine(KID, keys)}\n`)
    writeFileSync(denylist, '')
    const env = {
      EXPORT_IDENTITIES_FILE: registry,
      EXPORT_IDENTITY_DENYLIST_FILE: denylist,
    }
    const t0 = 1_000_000
    expect(
      verifyExportAssertion(
        mint(keys, { kid: KID }),
        'GET',
        PATH,
        now(),
        liveStore(env, t0),
      ).ok,
    ).toBe(true)
    writeFileSync(denylist, `${KID}\n`)
    expect(
      verifyExportAssertion(
        mint(keys, { kid: KID }),
        'GET',
        PATH,
        now(),
        liveStore(env, t0 + 2_500),
      ),
    ).toMatchObject({ ok: false, reason: 'kid or key is denylisted' })
    writeFileSync(denylist, 'broken line!\n')
    expect(
      verifyExportAssertion(
        mint(keys, { kid: KID }),
        'GET',
        PATH,
        now(),
        liveStore(env, t0 + 5_000),
      ),
    ).toMatchObject({ ok: false, reason: 'kid or key is denylisted' })
    writeFileSync(denylist, '')
    expect(
      verifyExportAssertion(
        mint(keys, { kid: KID }),
        'GET',
        PATH,
        now(),
        liveStore(env, t0 + 7_500),
      ).ok,
    ).toBe(true)
  })

  it('refuses every signed pull while the denylist has never parsed, and recovers when it does', () => {
    writeFileSync(registry, `${registryLine(KID, keys)}\n`)
    writeFileSync(denylist, 'bad entry!\n')
    const env = {
      EXPORT_IDENTITIES_FILE: registry,
      EXPORT_IDENTITY_DENYLIST_FILE: denylist,
    }
    expect(
      verifyExportAssertion(
        mint(keys, { kid: KID }),
        'GET',
        PATH,
        now(),
        liveStore(env, 3_000_000),
      ),
    ).toMatchObject({ ok: false, reason: 'kid is not registered' })
    writeFileSync(denylist, '')
    expect(
      verifyExportAssertion(
        mint(keys, { kid: KID }),
        'GET',
        PATH,
        now(),
        liveStore(env, 3_005_000),
      ).ok,
    ).toBe(true)
  })

  it('empties the registry when it stops parsing or disappears', () => {
    writeFileSync(registry, 'garbage\n')
    expect(
      liveStore({ EXPORT_IDENTITIES_FILE: registry }, 2_000_000).registry.size,
    ).toBe(0)
    expect(
      liveStore({ EXPORT_IDENTITIES_FILE: join(dir, 'missing') }, 2_010_000)
        .registry.size,
    ).toBe(0)
  })

  it('checks the mode and the files at boot', () => {
    writeFileSync(registry, `${registryLine(KID, keys)}\n`)
    expect(exportIdentityPolicy({ EXPORT_IDENTITIES_FILE: registry })).toEqual({
      kind: 'ok',
      mode: 'observe',
      identities: 1,
    })
    expect(
      exportIdentityPolicy({
        EXPORT_IDENTITY_MODE: 'enforce',
        EXPORT_IDENTITIES_FILE: registry,
      }),
    ).toMatchObject({ kind: 'ok', mode: 'enforce' })
    expect(
      exportIdentityPolicy({ EXPORT_IDENTITY_MODE: 'enforce' }),
    ).toMatchObject({ kind: 'refuse' })
    expect(
      exportIdentityPolicy({
        EXPORT_IDENTITY_MODE: 'enforce',
        EXPORT_IDENTITIES_FILE: registry,
        EXPORT_TOKEN: 'still-set',
      }),
    ).toMatchObject({ kind: 'refuse' })
    expect(
      exportIdentityPolicy({ EXPORT_IDENTITY_MODE: 'strict' }),
    ).toMatchObject({ kind: 'refuse' })
    expect(
      exportIdentityPolicy({ EXPORT_IDENTITIES_FILE: join(dir, 'missing') }),
    ).toMatchObject({ kind: 'refuse' })
    writeFileSync(registry, 'garbage\n')
    expect(
      exportIdentityPolicy({ EXPORT_IDENTITIES_FILE: registry }),
    ).toMatchObject({ kind: 'refuse' })
    expect(exportIdentityMode({})).toBe('observe')
    expect(exportIdentityMode({ EXPORT_IDENTITY_MODE: 'typo' })).toBe('enforce')
  })
})
