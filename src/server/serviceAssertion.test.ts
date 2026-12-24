// APIARY#4424: the dashboard's own service identity, held apart from the
// user-assertion key, and the per-instance audience.
import { generateKeyPairSync, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  backendAudience,
  backendAudiencePolicy,
  mintServiceAssertion,
  readServiceKey,
  serviceRouteAllowed,
} from './serviceAssertion'
import { assertBootPolicies } from './policy'

const pem = (key: ReturnType<typeof generateKeyPairSync>['privateKey']) =>
  key.export({ type: 'pkcs8', format: 'pem' }).toString()
const service = generateKeyPairSync('ed25519')
const actor = generateKeyPairSync('ed25519')
const env = (extra: Record<string, string> = {}) => ({
  SERVICE_ASSERTION_PRIVATE_KEY: pem(service.privateKey),
  SERVICE_ASSERTION_KID: 'dashboard-20261206-abcdef',
  ACTOR_ASSERTION_PRIVATE_KEY: pem(actor.privateKey),
  ...extra,
})
const refusal = (e: Record<string, string | undefined>) => {
  const result = readServiceKey(e)
  expect(result.kind).toBe('refuse')
  return result.kind === 'refuse' ? result.message : ''
}

describe('readServiceKey', () => {
  it('reads a key with its kid', () => {
    const result = readServiceKey(env())
    expect(result.kind).toBe('key')
    expect(result.kind === 'key' && result.kid).toBe(
      'dashboard-20261206-abcdef',
    )
  })

  it('unset signs nothing', () => {
    expect(readServiceKey({}).kind).toBe('unset')
  })

  it('refuses a key without its kid, a kid without its key, and a malformed kid', () => {
    expect(
      refusal({ SERVICE_ASSERTION_PRIVATE_KEY: pem(service.privateKey) }),
    ).toContain('SERVICE_ASSERTION_KID')
    expect(refusal({ SERVICE_ASSERTION_KID: 'k' })).toContain(
      'without SERVICE_ASSERTION_PRIVATE_KEY',
    )
    expect(refusal(env({ SERVICE_ASSERTION_KID: 'bad kid/x' }))).toContain(
      '1..64',
    )
  })

  it('refuses a non-Ed25519 or unparsable key, and the user-assertion key reused', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
    expect(
      refusal(env({ SERVICE_ASSERTION_PRIVATE_KEY: pem(rsa.privateKey) })),
    ).toContain('Ed25519')
    expect(
      refusal(env({ SERVICE_ASSERTION_PRIVATE_KEY: 'not a key' })),
    ).toContain('not a parsable')
    const message = refusal(
      env({ ACTOR_ASSERTION_PRIVATE_KEY: pem(service.privateKey) }),
    )
    expect(message).toContain('same key as ACTOR_ASSERTION_PRIVATE_KEY')
    expect(message).not.toContain('PRIVATE KEY-----')
  })

  it('a refusal stops the boot', () => {
    const base = {
      BACKEND_URL: 'http://backend',
      SERVICE_TOKEN: 't',
      OIDC_DISABLED: '1',
      NODE_ENV: 'development',
    }
    expect(() =>
      assertBootPolicies({ ...base, SERVICE_ASSERTION_KID: 'k' }),
    ).toThrow(/E-SERVICE-ASSERTION-KEY/)
    expect(() =>
      assertBootPolicies({ ...base, BACKEND_AUDIENCE: 'apiary-backend' }),
    ).toThrow(/E-BACKEND-AUDIENCE/)
    expect(() => assertBootPolicies({ ...base, ...env() })).not.toThrow()
  })
})

describe('mintServiceAssertion', () => {
  it('signs exactly the claims the backend accepts, with the kid, for one request', () => {
    const token = mintServiceAssertion(
      'POST',
      '/api/v1/workbench/runs/run_1/shares/s 1/open',
      'apiary-backend:api',
      1_800_000_000_000,
      env(),
    )!
    const [head, body, signature] = token.split('.')
    expect(
      verify(
        null,
        Buffer.from(`${head}.${body}`),
        service.publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true)
    expect(
      verify(
        null,
        Buffer.from(`${head}.${body}`),
        actor.publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(false)
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({
      alg: 'EdDSA',
      typ: 'JWT',
      kid: 'dashboard-20261206-abcdef',
    })
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString())
    expect(claims).toMatchObject({
      iss: 'dashboard',
      sub: 'service:dashboard',
      aud: 'apiary-backend:api',
      iat: 1_800_000_000,
      nbf: 1_800_000_000,
      exp: 1_800_000_060,
      htm: 'POST',
      htu: '/api/v1/workbench/runs/run_1/shares/s%201/open',
      htq: '47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU',
    })
    expect(claims.jti).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect('role' in claims || 'username' in claims).toBe(false)
  })

  it('a fresh jti every time', () => {
    const a = JSON.parse(
      Buffer.from(
        mintServiceAssertion(
          'GET',
          '/api/v1/live',
          'x',
          Date.now(),
          env(),
        )!.split('.')[1],
        'base64url',
      ).toString(),
    )
    const b = JSON.parse(
      Buffer.from(
        mintServiceAssertion(
          'GET',
          '/api/v1/live',
          'x',
          Date.now(),
          env(),
        )!.split('.')[1],
        'base64url',
      ).toString(),
    )
    expect(a.jti).not.toBe(b.jti)
  })

  it('signs nothing off the allow-list or without a key', () => {
    for (const [method, path] of [
      ['GET', '/api/v1/events'],
      ['POST', '/api/v1/live'],
      ['GET', '/api/v1/workbench/runs/r/shares/s/open'],
      ['GET', '/api/v1/credentials'],
      ['DELETE', '/api/v1/ip-block-export'],
      ['GET', '/api/v1/live/../credentials'],
    ]) {
      expect(
        mintServiceAssertion(method, path, 'apiary-backend', Date.now(), env()),
        `${method} ${path}`,
      ).toBeUndefined()
    }
    expect(
      mintServiceAssertion(
        'GET',
        '/api/v1/live',
        'apiary-backend',
        Date.now(),
        {},
      ),
    ).toBeUndefined()
    expect(serviceRouteAllowed('GET', '/api/v1/ip-block-export')).toBe(true)
    expect(serviceRouteAllowed('POST', '/api/v1/workbench/shares/open')).toBe(
      true,
    )
    expect(serviceRouteAllowed('GET', '/api/v1/workbench/shares/open')).toBe(
      false,
    )
  })
})

describe('the per-instance audience', () => {
  it('names the instance a call goes to', () => {
    const both = {
      BACKEND_URL: 'http://a',
      BACKEND_MOUNTED_URL: 'http://b',
      BACKEND_AUDIENCE: 'apiary-backend:api',
      BACKEND_MOUNTED_AUDIENCE: 'apiary-backend:mounted',
    }
    expect(backendAudience(false, both)).toBe('apiary-backend:api')
    expect(backendAudience(true, both)).toBe('apiary-backend:mounted')
    expect(backendAudience(true, { ...both, BACKEND_MOUNTED_URL: '' })).toBe(
      'apiary-backend:api',
    )
    expect(backendAudience(false, {})).toBe('apiary-backend')
  })

  it('refuses a malformed audience, the generic one, or one audience for two instances', () => {
    expect(backendAudiencePolicy({ BACKEND_AUDIENCE: 'has space' }).kind).toBe(
      'refuse',
    )
    expect(
      backendAudiencePolicy({ BACKEND_MOUNTED_AUDIENCE: 'apiary-backend' })
        .kind,
    ).toBe('refuse')
    expect(
      backendAudiencePolicy({
        BACKEND_URL: 'http://a',
        BACKEND_MOUNTED_URL: 'http://b',
        BACKEND_AUDIENCE: 'x',
        BACKEND_MOUNTED_AUDIENCE: 'x',
      }).kind,
    ).toBe('refuse')
    expect(
      backendAudiencePolicy({
        BACKEND_URL: 'http://a',
        BACKEND_MOUNTED_URL: 'http://a',
        BACKEND_AUDIENCE: 'x',
        BACKEND_MOUNTED_AUDIENCE: 'x',
      }).kind,
    ).toBe('per-instance')
    expect(backendAudiencePolicy({}).kind).toBe('generic')
    expect(
      backendAudiencePolicy({
        BACKEND_URL: 'http://a',
        BACKEND_MOUNTED_URL: 'http://b',
        BACKEND_AUDIENCE: 'x',
      }).kind,
    ).toBe('refuse')
    expect(
      backendAudiencePolicy({ BACKEND_URL: 'http://a', BACKEND_AUDIENCE: 'x' })
        .kind,
    ).toBe('per-instance')
  })
})
