import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeRedis } from './fakeRedis.test-util'
import type * as SessionModule from './session'
import type { MemorySessionStore } from './session'

const grant = vi.fn()
const refresh = vi.fn()
/** openid-client's error for an OAuth error answer (invalid_grant and kin). */
class ResponseBodyError extends Error {
  constructor(readonly error: string) {
    super(error)
  }
}
vi.mock('openid-client', () => ({
  ResponseBodyError,
  refreshTokenGrant: (...args: unknown[]) => refresh(...args),
  discovery: vi.fn(async () => ({
    issuer: 'kc',
    serverMetadata: () => ({
      end_session_endpoint: 'https://kc.example.test/end-session',
    }),
  })),
  allowInsecureRequests: vi.fn(),
  randomPKCECodeVerifier: () => 'verifier',
  calculatePKCECodeChallenge: async (v: string) => `challenge-of-${v}`,
  buildAuthorizationUrl: (_c: unknown, params: Record<string, string>) =>
    new URL(`https://kc.example.test/auth?${new URLSearchParams(params)}`),
  authorizationCodeGrant: (...args: unknown[]) => grant(...args),
  buildEndSessionUrl: (_c: unknown, params: Record<string, string>) =>
    new URL(`https://kc.example.test/logout?${new URLSearchParams(params)}`),
}))

const { store } = vi.hoisted(() => ({
  store: { current: null as MemorySessionStore | null },
}))
vi.mock('./session', async (original) => {
  const actual = await original<typeof SessionModule>()
  store.current = new actual.MemorySessionStore()
  return { ...actual, sessions: store.current, redis: () => null }
})

const {
  beginLogin,
  completeLogin,
  clientId,
  LoginRefused,
  logoutURL,
  recheckSession,
} = await import('./oidc.server')
const { BINDING_COOKIE, signBinding } = await import('./loginBinding')

const SECRET = 'x'.repeat(40)
const claims = (extra: object) => ({
  sub: 'kc-1',
  preferred_username: 'ada',
  name: 'Ada',
  email: 'ada@example.test',
  ...extra,
})

/** The Cookie header a browser sends back: the name=value of what was set. */
const cookieOf = (setCookie: string) => setCookie.split(';')[0]

describe('Keycloak sign-in', () => {
  beforeEach(() => {
    vi.stubEnv('OIDC_ISSUER_URL', 'https://kc.example.test/realms/apiary')
    vi.stubEnv('OIDC_CLIENT_ID', 'apiary-dashboard-rewrite')
    vi.stubEnv('OIDC_BINDING_SECRET', SECRET)
    vi.stubEnv('EXTERNAL_URL', 'https://dash.example.test')
    vi.stubEnv('OIDC_PENDING_MAX', '')
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '')
    vi.stubEnv('OIDC_LOGIN_RATE_EXEMPT', '')
    vi.stubEnv('TRUSTED_EDGE_CIDRS', '')
    grant.mockReset()
    refresh.mockReset()
  })

  async function begin(returnTo: string, redis = fakeRedis(), ip?: string) {
    const headers: Record<string, string> = ip ? { 'x-forwarded-for': ip } : {}
    const started = await beginLogin(
      new Request(
        `http://internal:3000/auth/login?return_to=${encodeURIComponent(returnTo)}`,
        { headers },
      ),
      redis,
    )
    const location = new URL(started.location)
    return {
      redis,
      started,
      location,
      state: location.searchParams.get('state') ?? '',
      cookie: cookieOf(started.setCookie),
    }
  }

  const callbackWith = (state: string, cookie?: string) =>
    new Request(
      `http://x/auth/callback?code=c&state=${state}`,
      cookie ? { headers: { cookie } } : {},
    )

  it('starts with PKCE, a nonce, and a one-time state that keeps a safe return path', async () => {
    const { redis, location, state } = await begin('/events?q=1')
    expect(location.searchParams.get('code_challenge')).toBe(
      'challenge-of-verifier',
    )
    expect(location.searchParams.get('code_challenge_method')).toBe('S256')
    expect(location.searchParams.get('redirect_uri')).toBe(
      'https://dash.example.test/auth/callback',
    )
    expect(location.searchParams.get('nonce')).toMatch(/^[\w-]{30,}$/)
    const pending = JSON.parse(
      redis.keys.get(`bff:oidc:pending:${state}`) ?? '',
    )
    expect(pending).toMatchObject({
      verifier: 'verifier',
      returnTo: '/events?q=1',
      nonce: location.searchParams.get('nonce'),
    })
    expect(
      JSON.parse(
        [...(await begin('//evil.example.test')).redis.keys.values()][0],
      ).returnTo,
    ).toBe('/')
  })

  it('sets a signed, HttpOnly, Secure, SameSite cookie on the start response', async () => {
    const { started } = await begin('/')
    expect(started.setCookie.startsWith(`${BINDING_COOKIE}=`)).toBe(true)
    for (const attribute of [
      'Path=/',
      'HttpOnly',
      'Secure',
      'SameSite=Lax',
      'Max-Age=600',
    ])
      expect(started.setCookie).toContain(attribute)
  })

  it('completes once from the browser that started it: a session with the client role, the state spent', async () => {
    const { redis, state, cookie } = await begin('/sources')
    grant.mockResolvedValue({
      id_token: 'idt',
      refresh_token: 'rt',
      claims: () =>
        claims({
          resource_access: { 'apiary-dashboard-rewrite': { roles: ['admin'] } },
        }),
    })
    const callback = callbackWith(state, cookie)
    const done = await completeLogin(callback, redis)
    expect(done).toMatchObject({ kind: 'signed-in', returnTo: '/sources' })
    expect(grant.mock.calls[0][1].href).toBe(
      `https://dash.example.test/auth/callback?code=c&state=${state}`,
    )
    expect(grant.mock.calls[0][2]).toEqual({
      pkceCodeVerifier: 'verifier',
      expectedState: state,
      expectedNonce: expect.any(String),
    })
    expect(
      await store.current!.get(
        done.kind === 'signed-in' ? done.sid : undefined,
      ),
    ).toMatchObject({
      sub: 'kc-1',
      username: 'ada',
      role: 'admin',
      idToken: 'idt',
      refreshToken: 'rt',
    })
    expect(await completeLogin(callback, redis)).toEqual({ kind: 'expired' })
  })

  it('refuses a callback from another browser (no cookie, another sign-in cookie, or a forged one) without calling Keycloak', async () => {
    // Each case is its own sign-in: a refused callback spends its state.
    const redis = fakeRedis()
    const bare = await begin('/', redis)
    expect(await completeLogin(callbackWith(bare.state), redis)).toEqual({
      kind: 'mismatch',
    })
    const elsewhere = await begin('/', redis)
    const intended = await begin('/', redis)
    expect(
      await completeLogin(
        callbackWith(intended.state, elsewhere.cookie),
        redis,
      ),
    ).toEqual({ kind: 'mismatch' })
    const third = await begin('/', redis)
    const forged = `${BINDING_COOKIE}=${'a'.repeat(43)}.${'b'.repeat(43)}`
    expect(
      await completeLogin(callbackWith(third.state, forged), redis),
    ).toEqual({ kind: 'mismatch' })
    expect(grant).not.toHaveBeenCalled()
  })

  it('refuses a validly signed cookie that belongs to a different sign-in', async () => {
    const { redis, state } = await begin('/')
    const otherSigned = signBinding(
      'not-this-sign-in-value-0000000000000000000000',
      SECRET,
    )
    expect(
      await completeLogin(
        callbackWith(state, `${BINDING_COOKIE}=${otherSigned}`),
        redis,
      ),
    ).toEqual({ kind: 'mismatch' })
    expect(grant).not.toHaveBeenCalled()
  })

  const client = (...roles: string[]) => ({
    resource_access: { 'apiary-dashboard-rewrite': { roles } },
  })

  it.each([
    [['access'], 'viewer'],
    [['admin'], 'admin'],
    [['access', 'admin'], 'admin'],
  ])('signs a holder of %j in as %s', async (roles, role) => {
    const { redis, state, cookie } = await begin('/')
    grant.mockResolvedValue({ claims: () => claims(client(...roles)) })
    const done = await completeLogin(callbackWith(state, cookie), redis)
    expect(
      done.kind === 'signed-in'
        ? (await store.current!.get(done.sid))?.role
        : undefined,
    ).toBe(role)
  })

  it.each([
    ['no role claim', {}],
    ['no roles for this client', { resource_access: {} }],
    ['an empty list', client()],
    ['another role only', client('other')],
    [
      "another client's roles only",
      { resource_access: { other: { roles: ['admin', 'access'] } } },
    ],
    ['a realm role only', { realm_access: { roles: ['admin', 'access'] } }],
  ])(
    'makes no session for %s, and ends the provider session',
    async (_, extra) => {
      const { redis, state, cookie } = await begin('/')
      grant.mockResolvedValue({
        refresh_token: 'rt-none',
        claims: () => claims(extra),
      })
      const create = vi.spyOn(store.current!, 'create')
      const provider = vi.fn(async () => new Response(null, { status: 204 }))
      vi.stubGlobal('fetch', provider)
      expect(await completeLogin(callbackWith(state, cookie), redis)).toEqual({
        kind: 'no-access',
      })
      expect(create).not.toHaveBeenCalled()
      expect(provider).toHaveBeenCalledTimes(1)
      const [url, init] = provider.mock.calls[0] as unknown as [
        string,
        { method: string; body: URLSearchParams },
      ]
      expect(url).toBe('https://kc.example.test/end-session')
      expect(init.method).toBe('POST')
      expect(init.body.get('refresh_token')).toBe('rt-none')
      expect(init.body.get('client_id')).toBe('apiary-dashboard-rewrite')
      create.mockRestore()
      vi.unstubAllGlobals()
    },
  )

  it('still refuses when the provider session cannot be ended', async () => {
    const { redis, state, cookie } = await begin('/')
    grant.mockResolvedValue({
      refresh_token: 'rt-none',
      claims: () => claims({}),
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await completeLogin(callbackWith(state, cookie), redis)).toEqual({
      kind: 'no-access',
    })
    warn.mockRestore()
    vi.unstubAllGlobals()
  })

  it('refuses an unknown state without calling Keycloak, and surfaces a refused code', async () => {
    expect(
      await completeLogin(
        new Request('http://x/auth/callback?code=c&state=forged'),
        fakeRedis(),
      ),
    ).toEqual({ kind: 'expired' })
    expect(grant).not.toHaveBeenCalled()
    const { redis, state, cookie } = await begin('/')
    grant.mockRejectedValue(new Error('invalid_grant'))
    await expect(
      completeLogin(callbackWith(state, cookie), redis),
    ).rejects.toThrow('invalid_grant')
  })

  it('limits starts per address, and counts each address separately', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '3')
    const redis = fakeRedis()
    for (let i = 0; i < 3; i++) await begin('/', redis, '198.51.100.7')
    await expect(begin('/', redis, '198.51.100.7')).rejects.toMatchObject({
      reason: 'rate',
      retryAfter: 600,
    })
    await expect(begin('/', redis, '198.51.100.8')).resolves.toBeDefined()
  })

  it('counts a client by the address Cloudflare reports when a Cloudflare edge carried it', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '1')
    // Two edges of the trusted proxy range (a documentation range here), one client.
    vi.stubEnv('TRUSTED_EDGE_CIDRS', '192.0.2.0/24')
    const redis = fakeRedis()
    const cf = (edge: string) => ({
      headers: {
        'x-forwarded-for': `203.0.113.20, ${edge}`,
        'cf-connecting-ip': '203.0.113.20',
      },
    })
    await beginLogin(
      new Request('http://internal/auth/login', cf('192.0.2.10')),
      redis,
    )
    await expect(
      beginLogin(
        new Request('http://internal/auth/login', cf('192.0.2.11')),
        redis,
      ),
    ).rejects.toMatchObject({ reason: 'rate' })
  })

  it('ignores a CF-Connecting-IP that did not come through a Cloudflare edge (dash#458)', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '1')
    vi.stubEnv('TRUSTED_EDGE_CIDRS', '192.0.2.0/24')
    const redis = fakeRedis()
    // The origin reached directly: the proxy appended the real peer, and the
    // header names somebody else's address. That address must not be charged.
    const forged = (peer: string) => ({
      headers: { 'x-forwarded-for': peer, 'cf-connecting-ip': '203.0.113.99' },
    })
    await beginLogin(
      new Request('http://internal/auth/login', forged('198.51.100.1')),
      redis,
    )
    await expect(
      beginLogin(
        new Request('http://internal/auth/login', forged('198.51.100.1')),
        redis,
      ),
    ).rejects.toMatchObject({ reason: 'rate' })
    await expect(
      beginLogin(
        new Request('http://internal/auth/login', forged('198.51.100.2')),
        redis,
      ),
    ).resolves.toBeDefined()
    // The household behind 203.0.113.99 still signs in through the edge.
    const real = {
      headers: {
        'x-forwarded-for': '203.0.113.99, 192.0.2.10',
        'cf-connecting-ip': '203.0.113.99',
      },
    }
    await expect(
      beginLogin(new Request('http://internal/auth/login', real), redis),
    ).resolves.toBeDefined()
  })

  it('keeps a fixed window: retries into the limit do not extend it (dash#458)', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '2')
    const redis = fakeRedis()
    for (let i = 0; i < 2; i++) await begin('/', redis, '198.51.100.7')
    for (let i = 0; i < 5; i++)
      await expect(begin('/', redis, '198.51.100.7')).rejects.toMatchObject({
        reason: 'rate',
        retryAfter: 600,
      })
    // Only the first start set the window's expiry.
    expect(
      redis.expires.filter(([key]) => key === 'bff:oidc:rate:198.51.100.7'),
    ).toEqual([['bff:oidc:rate:198.51.100.7', 600]])
  })

  it('does not count addresses on OIDC_LOGIN_RATE_EXEMPT, and still caps pending sign-ins for them', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '1')
    vi.stubEnv('OIDC_LOGIN_RATE_EXEMPT', '198.51.100.0/28, 2001:db8::1')
    const redis = fakeRedis()
    for (let i = 0; i < 3; i++) await begin('/', redis, '198.51.100.7')
    for (let i = 0; i < 3; i++) await begin('/', redis, '2001:db8::1')
    await begin('/', redis, '198.51.100.20')
    await expect(begin('/', redis, '198.51.100.20')).rejects.toMatchObject({
      reason: 'rate',
    })
    vi.stubEnv('OIDC_PENDING_MAX', '7')
    await expect(begin('/', redis, '198.51.100.7')).rejects.toMatchObject({
      reason: 'pending-full',
    })
    vi.stubEnv('OIDC_LOGIN_RATE_EXEMPT', '')
  })

  it('names a refused client only by a hash of its address', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '1')
    const redis = fakeRedis()
    await begin('/', redis, '198.51.100.7')
    const refused = await begin('/', redis, '198.51.100.7').catch(
      (error: unknown) => error,
    )
    expect(refused).toBeInstanceOf(LoginRefused)
    expect((refused as InstanceType<typeof LoginRefused>).client).toMatch(
      /^[0-9a-f]{12}$/,
    )
    expect(JSON.stringify(refused)).not.toContain('198.51.100.7')
  })

  it('takes the address the proxy appended, not a client-prepended one', async () => {
    vi.stubEnv('OIDC_LOGIN_RATE_PER_IP', '1')
    const redis = fakeRedis()
    await begin('/', redis, '10.0.0.1, 198.51.100.9')
    await expect(
      begin('/', redis, '10.0.0.2, 198.51.100.9'),
    ).rejects.toBeInstanceOf(LoginRefused)
  })

  it('refuses starts once the pending sign-ins reach the cap', async () => {
    vi.stubEnv('OIDC_PENDING_MAX', '2')
    const redis = fakeRedis()
    await begin('/', redis, '192.0.2.1')
    await begin('/', redis, '192.0.2.2')
    await expect(begin('/', redis, '192.0.2.3')).rejects.toMatchObject({
      reason: 'pending-full',
      retryAfter: 60,
    })
  })

  it('refuses to start without a binding key, and does not start a sign-in', async () => {
    vi.stubEnv('OIDC_BINDING_SECRET', 'too-short')
    const redis = fakeRedis()
    await expect(begin('/', redis)).rejects.toMatchObject({
      reason: 'binding-key',
    })
    expect(redis.keys.size).toBe(0)
  })

  it('has no default client: an unset OIDC_CLIENT_ID is an error, not another client', () => {
    vi.stubEnv('OIDC_CLIENT_ID', '')
    expect(() => clientId()).toThrow('OIDC_CLIENT_ID is unset')
    vi.stubEnv('OIDC_CLIENT_ID', 'apiary-dashboard-rewrite')
    expect(clientId()).toBe('apiary-dashboard-rewrite')
  })

  it('ends the Keycloak session with the id token hint', async () => {
    const url = new URL(
      await logoutURL(new Request('http://x/auth/logout'), 'idt'),
    )
    expect(url.searchParams.get('id_token_hint')).toBe('idt')
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(
      'https://dash.example.test/auth/login?signed_out=1',
    )
  })

  describe('re-check (#599)', () => {
    const session = {
      sub: 'kc-1',
      username: 'ada',
      displayName: 'Ada',
      email: 'ada@example.test',
      role: 'admin' as const,
      createdAt: 1,
      idToken: 'idt',
      refreshToken: 'rt-1',
    }

    it('trades the refresh token and takes the current client role and the rotated tokens', async () => {
      refresh.mockResolvedValue({
        id_token: 'idt-2',
        refresh_token: 'rt-2',
        claims: () => claims(client('access')),
      })
      expect(await recheckSession(session)).toEqual({
        kind: 'ok',
        update: {
          username: 'ada',
          displayName: 'Ada',
          email: 'ada@example.test',
          role: 'viewer',
          idToken: 'idt-2',
          refreshToken: 'rt-2',
        },
      })
      expect(refresh).toHaveBeenCalledWith(
        expect.objectContaining({ issuer: 'kc' }),
        'rt-1',
      )
    })

    it('revokes on an OAuth error answer: disabled user, ended SSO session, expired token', async () => {
      refresh.mockRejectedValue(new ResponseBodyError('invalid_grant'))
      expect(await recheckSession(session)).toEqual({
        kind: 'revoked',
        reason: 'invalid_grant',
      })
    })

    it('revokes when the answer names another subject or carries no id token', async () => {
      refresh.mockResolvedValue({ claims: () => claims({ sub: 'kc-2' }) })
      expect(await recheckSession(session)).toMatchObject({ kind: 'revoked' })
      refresh.mockResolvedValue({ claims: () => undefined })
      expect(await recheckSession(session)).toMatchObject({ kind: 'revoked' })
    })

    it('revokes when the last dashboard role was taken away', async () => {
      refresh.mockResolvedValue({
        claims: () => claims({ resource_access: {} }),
      })
      expect(await recheckSession(session)).toEqual({
        kind: 'revoked',
        reason: 'no dashboard role',
      })
    })

    it('decides nothing when Keycloak does not answer', async () => {
      const error = new TypeError('fetch failed')
      refresh.mockRejectedValue(error)
      expect(await recheckSession(session)).toEqual({
        kind: 'unreachable',
        error,
      })
    })
  })
})
