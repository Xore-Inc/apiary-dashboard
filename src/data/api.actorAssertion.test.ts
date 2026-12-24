// The BFF signs every call it makes on an operator's behalf (#249): the seam
// functions `request`, `raw` and `stream` attach `x-actor-assertion` for the
// explicit user or the request scope's caller, and nothing without a key or a
// caller. The signature is checked with the public key, as the backend does.
import { createHash, generateKeyPairSync, verify } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRaw, liveQuery, openLiveStream } from './api'
import { rememberActor } from '#/server/actorAssertion'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const alice = rememberActor(
  { name: 'Alice Example', email: 'a@example.test', roles: ['admin'] },
  { sub: 'sub-alice', username: 'alice' },
)
const verifier = rememberActor(
  { name: 'Vera Viewer', email: 'v@example.test', roles: ['viewer'] },
  { sub: 'sub-vera', username: 'vera' },
)

type Sent = { url: URL; method: string; headers: Record<string, string> }
const sent: Sent[] = []

function stubFetch(status = 200, body: unknown = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      sent.push({
        url: new URL(url),
        method: init.method ?? 'GET',
        headers: init.headers as Record<string, string>,
      })
      // The read-only guard reads the config before every write.
      const answer =
        new URL(url).pathname === '/api/v1/config'
          ? { payload: { behavior: {} } }
          : body
      return new Response(JSON.stringify(answer), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    }),
  )
}

const claimsOf = (headers: Record<string, string>) => {
  const [head, body, signature] = headers['x-actor-assertion'].split('.')
  expect(
    verify(
      null,
      Buffer.from(`${head}.${body}`),
      publicKey,
      Buffer.from(signature, 'base64url'),
    ),
  ).toBe(true)
  return JSON.parse(Buffer.from(body, 'base64url').toString())
}

beforeEach(() => {
  sent.length = 0
  process.env.SERVICE_TOKEN = 'test-token'
  process.env.BACKEND_URL = 'http://backend-service'
  process.env.ACTOR_ASSERTION_PRIVATE_KEY = privateKey
    .export({ type: 'pkcs8', format: 'pem' })
    .toString()
})
afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.BACKEND_URL
  delete process.env.ACTOR_ASSERTION_PRIVATE_KEY
})

describe('x-actor-assertion on the calls to the Rust tier', () => {
  it('signs a mounted mutation for the caller, matching the outgoing method and path', async () => {
    stubFetch(200, { ok: true, job_id: 'gj-1', abort_requested: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    const call = sent.at(-1)!
    const claims = claimsOf(call.headers)
    expect(claims).toMatchObject({
      sub: 'sub-alice',
      username: 'alice',
      role: 'admin',
      aud: 'apiary-backend',
      htm: call.method,
      htu: call.url.pathname,
    })
    expect(claims.exp - claims.iat).toBe(60)
    expect(call.headers['x-service-token']).toBe('test-token')
  })

  it('signs a mutation that passes no explicit user, from the request scope', async () => {
    stubFetch()
    // setIpBlocked reads the config first (read-only guard), then POSTs with no `user`.
    await liveQuery('setIpBlocked', alice)!('203.0.113.9', true, 7).catch(
      () => undefined,
    )
    const post = sent.find((call) => call.method === 'POST')!
    expect(post.url.pathname).toBe('/api/v1/ip-block')
    expect(claimsOf(post.headers)).toMatchObject({
      username: 'alice',
      htm: 'POST',
      htu: '/api/v1/ip-block',
    })
  })

  it('binds htu to the encoded path, query excluded: an IPv6 address', async () => {
    stubFetch(500)
    await liveQuery('getIpProfile', verifier)!('2001:db8::1').catch(
      () => undefined,
    )
    const call = sent.find((c) => c.url.pathname.includes('/investigate/ip/'))!
    expect(call.url.pathname).toBe(
      '/api/v1/investigate/ip/2001%3Adb8%3A%3A1/page',
    )
    expect(claimsOf(call.headers)).toMatchObject({
      role: 'viewer',
      username: 'vera',
      htm: 'GET',
      htu: call.url.pathname,
    })
  })

  it('binds htq to the query the request is sent with (dash#853)', async () => {
    const digest = (query: string) =>
      createHash('sha256').update(query).digest('base64url')
    // A query with characters that are percent-encoded on the wire.
    stubFetch(200, { query: '', redirect: null, groups: [], total: 0 })
    await liveQuery('searchAll', alice)!('a b&c=#é %41')
    const searched = sent.at(-1)!
    expect(searched.url.search).toBe('?q=a+b%26c%3D%23%C3%A9+%2541')
    expect(claimsOf(searched.headers)).toMatchObject({
      htu: '/api/v1/search',
      htq: digest('q=a+b%26c%3D%23%C3%A9+%2541'),
    })
    // A request without one signs the empty string.
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', alice)!('gj-1').catch(() => undefined)
    const bare = sent.at(-1)!
    expect(bare.url.search).toBe('')
    expect(claimsOf(bare.headers).htq).toBe(digest(''))
  })

  it('binds htu to the encoded path: a name with a space', async () => {
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', alice)!('gpu job 1').catch(() => undefined)
    const call = sent.at(-1)!
    expect(call.url.pathname).toBe('/api/v1/gpu-queue/gpu%20job%201/abort')
    expect(claimsOf(call.headers).htu).toBe(
      '/api/v1/gpu-queue/gpu%20job%201/abort',
    )
  })

  it('signs a file download (raw) with its encoded path and no query', async () => {
    stubFetch(200, {})
    await liveQuery('getArtifactFile', alice)!(
      'malware',
      'a b',
      'file name.bin',
    )
    const call = sent.at(-1)!
    expect(call.url.pathname).toBe(
      '/api/v1/artifacts/malware/a%20b/file%20name.bin',
    )
    expect(claimsOf(call.headers)).toMatchObject({
      username: 'alice',
      htm: 'GET',
      htu: '/api/v1/artifacts/malware/a%20b/file%20name.bin',
    })
  })

  it('sends no assertion without a caller (a machine read)', async () => {
    stubFetch(404)
    await getRaw('getArtifactFile', '/api/v1/artifacts/x', undefined).catch(
      () => undefined,
    )
    expect(sent.at(-1)!.headers['x-actor-assertion']).toBeUndefined()
    await liveQuery('getEvents', undefined)!({}).catch(() => undefined)
    await openLiveStream(new AbortController().signal).catch(() => undefined)
    expect(sent.length).toBeGreaterThan(2)
    for (const call of sent)
      expect(call.headers['x-actor-assertion']).toBeUndefined()
  })

  it('sends no assertion when no key is configured, and the plain headers still work', async () => {
    delete process.env.ACTOR_ASSERTION_PRIVATE_KEY
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    const headers = sent.at(-1)!.headers
    expect(headers['x-actor-assertion']).toBeUndefined()
    expect(headers['x-actor-role']).toBe('admin')
  })

  it('x-actor-username carries the username, matching the assertion, not the display name', async () => {
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    const headers = sent.at(-1)!.headers
    expect(headers['x-actor-username']).toBe('alice')
    expect(headers['x-actor-username']).toBe(claimsOf(headers).username)
  })

  it('mints a fresh assertion with iss, nbf and a new jti for every call (APIARY#4422)', async () => {
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    await liveQuery('abortGpuJob', alice)!('gj-1')
    const [first, second] = sent.slice(-2).map((call) => claimsOf(call.headers))
    expect(first).toMatchObject({ iss: 'apiary-dashboard', nbf: first.iat })
    expect(first.jti).not.toBe(second.jti)
  })

  it('builds every backend header itself: only service token, actor, assertion, request id and transport headers (APIARY#4422)', async () => {
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    await liveQuery('getArtifactFile', alice)!('malware', 'k', 'f.bin').catch(
      () => undefined,
    )
    await liveQuery('getEvents', verifier)!({}).catch(() => undefined)
    const allowed = new Set([
      'x-service-token',
      'x-actor-username',
      'x-actor-role',
      'x-actor-assertion',
      'x-request-id',
      'content-type',
      'content-length',
      'range',
    ])
    expect(sent.length).toBeGreaterThan(2)
    for (const call of sent)
      for (const name of Object.keys(call.headers))
        expect(allowed.has(name.toLowerCase()), name).toBe(true)
  })

  it('falls back to the display name for a user with no known username', async () => {
    stubFetch(200, { ok: true })
    await liveQuery('abortGpuJob', {
      name: 'carol',
      email: '',
      roles: ['admin'],
    })!('gj-1')
    const headers = sent.at(-1)!.headers
    expect(headers['x-actor-username']).toBe('carol')
    expect(headers['x-actor-assertion']).toBeUndefined()
  })
})

// APIARY#4424: a call with no operator behind it is signed with the dashboard's
// own service identity, alone; every call is addressed to one backend instance.
describe('x-service-assertion and the per-instance audience', () => {
  const service = generateKeyPairSync('ed25519')
  const serviceClaimsOf = (headers: Record<string, string>) => {
    const [head, body, signature] = headers['x-service-assertion'].split('.')
    expect(
      verify(
        null,
        Buffer.from(`${head}.${body}`),
        service.publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true)
    return {
      header: JSON.parse(Buffer.from(head, 'base64url').toString()),
      claims: JSON.parse(Buffer.from(body, 'base64url').toString()),
    }
  }
  beforeEach(() => {
    process.env.SERVICE_ASSERTION_PRIVATE_KEY = service.privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString()
    process.env.SERVICE_ASSERTION_KID = 'dashboard-test-1'
  })
  afterEach(() => {
    for (const name of [
      'SERVICE_ASSERTION_PRIVATE_KEY',
      'SERVICE_ASSERTION_KID',
      'BACKEND_AUDIENCE',
      'BACKEND_MOUNTED_AUDIENCE',
      'BACKEND_MOUNTED_URL',
    ])
      delete process.env[name]
  })

  it('signs the live stream with no caller as the dashboard, alone: no bearer, no actor header', async () => {
    process.env.BACKEND_AUDIENCE = 'apiary-backend:api'
    stubFetch(200, {})
    await openLiveStream(new AbortController().signal).catch(() => undefined)
    const headers = sent.at(-1)!.headers
    expect(headers['x-service-token']).toBeUndefined()
    expect(headers['x-actor-assertion']).toBeUndefined()
    expect(headers['x-actor-username']).toBeUndefined()
    const { header, claims } = serviceClaimsOf(headers)
    expect(header).toEqual({
      alg: 'EdDSA',
      typ: 'JWT',
      kid: 'dashboard-test-1',
    })
    expect(Object.keys(claims).sort()).toEqual([
      'aud',
      'exp',
      'htm',
      'htq',
      'htu',
      'iat',
      'iss',
      'jti',
      'nbf',
      'sub',
    ])
    expect(claims).toMatchObject({
      iss: 'dashboard',
      sub: 'service:dashboard',
      aud: 'apiary-backend:api',
      htm: 'GET',
      htu: '/api/v1/live',
    })
    expect(claims.exp - claims.iat).toBe(60)
  })

  it('opens the live stream as the signed-in reader, never the service identity, so the backend redacts it per role', async () => {
    stubFetch(200, {})
    await openLiveStream(new AbortController().signal, verifier).catch(
      () => undefined,
    )
    const headers = sent.at(-1)!.headers
    expect(headers['x-service-assertion']).toBeUndefined()
    expect(claimsOf(headers)).toMatchObject({
      role: 'viewer',
      username: 'vera',
      htm: 'GET',
      htu: '/api/v1/live',
    })
  })

  it('signs the blocklist export (no session behind it) as the dashboard', async () => {
    stubFetch(200, {})
    await getRaw('blackholeExport', '/api/v1/ip-block-export', undefined)
    const headers = sent.at(-1)!.headers
    expect(headers['x-service-token']).toBeUndefined()
    expect(serviceClaimsOf(headers).claims).toMatchObject({
      htm: 'GET',
      htu: '/api/v1/ip-block-export',
      aud: 'apiary-backend',
    })
  })

  it("signs a code holder's share-link open (no session behind it) as the dashboard (apiary-dashboard#578)", async () => {
    stubFetch(200, {
      opened: false,
      refused: 'code',
      message: 'The code does not match this link.',
    })
    await liveQuery('openSharedRun', undefined)!('a.b', '123456')
    const headers = sent.at(-1)!.headers
    expect(headers['x-service-token']).toBeUndefined()
    expect(headers['x-actor-assertion']).toBeUndefined()
    expect(serviceClaimsOf(headers).claims).toMatchObject({
      htm: 'POST',
      htu: '/api/v1/workbench/shares/open',
    })
  })

  it('never signs a call off its allow-list: a machine read keeps the bearer, which a strict backend refuses', async () => {
    stubFetch(404)
    await getRaw('getArtifactFile', '/api/v1/artifacts/x', undefined).catch(
      () => undefined,
    )
    await liveQuery('getEvents', undefined)!({}).catch(() => undefined)
    for (const call of sent) {
      expect(call.headers['x-service-assertion']).toBeUndefined()
      expect(call.headers['x-service-token']).toBe('test-token')
    }
  })

  it('an operator whose assertion cannot be minted keeps the bearer, never the service identity', async () => {
    delete process.env.ACTOR_ASSERTION_PRIVATE_KEY
    stubFetch(200, {})
    await openLiveStream(new AbortController().signal, verifier).catch(
      () => undefined,
    )
    const live = sent.at(-1)!.headers
    expect(live['x-service-assertion']).toBeUndefined()
    expect(live['x-service-token']).toBe('test-token')
    // The live stream sends no plain actor headers without an assertion.
    expect(live['x-actor-username']).toBeUndefined()
  })

  it('an operator behind the call is always the operator, never the service identity', async () => {
    stubFetch(200, {})
    await liveQuery('getArtifactFile', alice)!('malware', 'a', 'b.bin')
    const headers = sent.at(-1)!.headers
    expect(headers['x-service-assertion']).toBeUndefined()
    expect(claimsOf(headers).username).toBe('alice')
  })

  it('addresses each backend instance by its own audience', async () => {
    process.env.BACKEND_MOUNTED_URL = 'http://backend-mounted'
    process.env.BACKEND_AUDIENCE = 'apiary-backend:api'
    process.env.BACKEND_MOUNTED_AUDIENCE = 'apiary-backend:mounted'
    stubFetch(200, { ok: true, job_id: 'gj-1', abort_requested: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    const mounted = sent.at(-1)!
    expect(mounted.url.host).toBe('backend-mounted')
    expect(claimsOf(mounted.headers).aud).toBe('apiary-backend:mounted')
    await liveQuery('getIpProfile', alice)!('203.0.113.9').catch(
      () => undefined,
    )
    const regular = sent.find((c) =>
      c.url.pathname.includes('/investigate/ip/'),
    )!
    expect(regular.url.host).toBe('backend-service')
    expect(claimsOf(regular.headers).aud).toBe('apiary-backend:api')
  })

  it('a mounted call that falls back to BACKEND_URL takes the regular audience', async () => {
    process.env.BACKEND_AUDIENCE = 'apiary-backend:api'
    process.env.BACKEND_MOUNTED_AUDIENCE = 'apiary-backend:mounted'
    stubFetch(200, { ok: true, job_id: 'gj-1', abort_requested: true })
    await liveQuery('abortGpuJob', alice)!('gj-1')
    expect(sent.at(-1)!.url.host).toBe('backend-service')
    expect(claimsOf(sent.at(-1)!.headers).aud).toBe('apiary-backend:api')
  })
})
