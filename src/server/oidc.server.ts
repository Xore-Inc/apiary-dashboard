// Keycloak sign-in: the authorization-code flow with PKCE. The state, the
// verifier and the nonce wait in Redis, one-time, for the callback, and the
// browser that starts the flow carries a signed cookie (loginBinding.ts) the
// callback must present: a code is only exchanged for the browser that asked
// for it (login CSRF, #353). The callback trades the code for tokens and
// creates the session. Roles are the dashboard client's own
// (resource_access.<client>.roles), as in the canonical realm, and one of
// them is required: an account with neither gets no session. Selected by
// OIDC_ISSUER_URL (policy.ts); server-only.
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import * as oidc from 'openid-client'
import { safeReturnTo } from '#/lib/returnTo'
import { warnThrottled } from './faults'
import {
  bindingCookie,
  bindingFrom,
  bindingSecret,
  newBinding,
  sameValue,
  signBinding,
  verifyBinding,
  BINDING_TTL_SECONDS,
} from './loginBinding'
import {
  clientIp,
  clientKey,
  loginLimits,
  releasePending,
  reservePending,
} from './loginLimits'
import type { LimitStore, Reservation } from './loginLimits'
import { oidcDisabled } from './policy'
import { redis, sessions } from './session'
import type { RedisLike, Role, Session } from './session'
import type { RecheckResult } from './sessionRecheck'

export { oidcDisabled }

const PENDING_PREFIX = 'bff:oidc:pending:'
const PENDING_TTL_SECONDS = BINDING_TTL_SECONDS

/** The client this dashboard signs in as. No default: a missing or deleted
 * client name fails the sign-in rather than quietly using another client
 * (#333). */
export function clientId(): string {
  const id = process.env.OIDC_CLIENT_ID?.trim()
  if (!id)
    throw new Error(
      'OIDC_CLIENT_ID is unset: set the dashboard client id registered in Keycloak',
    )
  return id
}

async function clientSecret(): Promise<string> {
  const file = process.env.OIDC_CLIENT_SECRET_FILE
  return file
    ? (await readFile(file, 'utf8')).trim()
    : (process.env.OIDC_CLIENT_SECRET ?? '')
}

let configPromise: Promise<oidc.Configuration> | null = null

/** Discovery, once per process. A failure is not cached: Keycloak briefly
 * down at startup must not poison every later sign-in (canonical). */
export function oidcConfig(): Promise<oidc.Configuration> {
  configPromise ??= (async () =>
    oidc.discovery(
      new URL(process.env.OIDC_ISSUER_URL ?? ''),
      clientId(),
      await clientSecret(),
      undefined,
      // Exactly "1": a plain-HTTP issuer, for a local Keycloak only.
      process.env.OIDC_ALLOW_INSECURE === '1'
        ? { execute: [oidc.allowInsecureRequests] }
        : {},
    ))().catch((error: unknown) => {
    configPromise = null
    throw error
  })
  return configPromise
}

/** The origin Keycloak redirects back to: the registered public one when a
 * proxy in front changes the Host, else the request's own. */
export const externalURL = (request: Request) =>
  (process.env.EXTERNAL_URL ?? new URL(request.url).origin).replace(/\/$/, '')

const callbackURL = (request: Request) =>
  `${externalURL(request)}/auth/callback`

/** A sign-in start the limits or the binding key refused. */
export class LoginRefused extends Error {
  constructor(
    readonly reason: 'rate' | 'pending-full' | 'binding-key',
    readonly retryAfter: number = 60,
    /** The refused address as a log-safe key (loginLimits.clientKey), never the address. */
    readonly client: string = '',
  ) {
    super(
      reason === 'binding-key'
        ? 'OIDC_BINDING_SECRET is unset or shorter than 32 characters'
        : `sign-in start refused: ${reason}`,
    )
  }
}

export type LoginStart = { location: string; setCookie: string }

/** Starts a sign-in: where to send the browser, and the binding cookie to set
 * on that same response. */
export async function beginLogin(
  request: Request,
  store: RedisLike & LimitStore = redis(),
): Promise<LoginStart> {
  const secret = bindingSecret()
  if (!secret) throw new LoginRefused('binding-key')
  const verifier = oidc.randomPKCECodeVerifier()
  const state = randomBytes(24).toString('base64url')
  const nonce = randomBytes(24).toString('base64url')
  const bind = newBinding()
  const returnTo = safeReturnTo(
    new URL(request.url).searchParams.get('return_to'),
  )
  // Counted before any Keycloak call: a flood must not turn into discovery traffic.
  const ip = clientIp(request)
  const reserved: Reservation = await reservePending(
    store,
    ip,
    state,
    PENDING_TTL_SECONDS,
    loginLimits(),
  )
  if (!reserved.ok)
    throw new LoginRefused(reserved.reason, reserved.retryAfter, clientKey(ip))
  await store.set(
    PENDING_PREFIX + state,
    JSON.stringify({ verifier, returnTo, nonce, bind }),
    'EX',
    PENDING_TTL_SECONDS,
  )
  const config = await oidcConfig()
  const location = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callbackURL(request),
    scope: 'openid profile email roles',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
    nonce,
  }).href
  return { location, setCookie: bindingCookie(signBinding(bind, secret)) }
}

/** What a callback resolved to: signed in, or refused. `expired` covers an
 * unknown, used or timed-out state; `mismatch` a state whose browser is not
 * the one that started it; `no-access` an account without a dashboard role. */
export type LoginOutcome =
  | { kind: 'signed-in'; sid: string; returnTo: string }
  | { kind: 'expired' }
  | { kind: 'mismatch' }
  | { kind: 'no-access' }

/** The callback's browser holds the cookie that the pending sign-in recorded. */
function bindingMatches(
  request: Request,
  expected: string | undefined,
): boolean {
  const secret = bindingSecret()
  if (!secret || !expected) return false
  const presented = verifyBinding(bindingFrom(request), secret)
  return presented !== null && sameValue(presented, expected)
}

/** The dashboard role a token grants, from the dashboard client's own roles
 * (resource_access.<client>.roles): `admin` is an administrator, `access` a
 * viewer, and anything else is nobody here. */
function roleFrom(claims: oidc.IDToken): Role | null {
  const access = claims.resource_access as
    | Record<string, { roles?: string[] } | undefined>
    | undefined
  const roles = access?.[clientId()]?.roles
  if (!Array.isArray(roles)) return null
  if (roles.includes('admin')) return 'admin'
  return roles.includes('access') ? 'viewer' : null
}

/** The user as Keycloak's id token describes them; null without a dashboard
 * role. */
function identityFrom(
  claims: oidc.IDToken,
): Pick<Session, 'username' | 'displayName' | 'email' | 'role'> | null {
  const role = roleFrom(claims)
  if (!role) return null
  const username = String(claims.preferred_username ?? claims.sub)
  return {
    username,
    displayName: String(claims.name ?? username),
    email: String(claims.email ?? ''),
    role,
  }
}

/** Ends the single sign-on session behind a refresh token at Keycloak, so a
 * refused account does not stay signed in there. Best effort: the refusal
 * stands either way, and the page it leads to offers sign-out as well. */
async function endProviderSession(refreshToken: string | undefined) {
  if (!refreshToken) return
  try {
    const endpoint = (await oidcConfig()).serverMetadata().end_session_endpoint
    if (!endpoint) throw new Error('no end-session endpoint')
    const response = await fetch(endpoint, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId(),
        client_secret: await clientSecret(),
        refresh_token: refreshToken,
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    })
    if (response.status >= 400)
      throw new Error(`end-session answered ${response.status}`)
  } catch (error) {
    warnThrottled('[auth] could not end a refused sign-in:', error)
  }
}

/** Finishes a sign-in. The state is spent before anything else is checked, so
 * a refused callback cannot be replayed. Throws when Keycloak refuses the code
 * or Redis does not answer. */
export async function completeLogin(
  request: Request,
  store: RedisLike & LimitStore = redis(),
): Promise<LoginOutcome> {
  const url = new URL(request.url)
  const state = url.searchParams.get('state') ?? ''
  const raw = state && (await store.getdel(PENDING_PREFIX + state))
  if (!raw) return { kind: 'expired' }
  await releasePending(store, state)
  const pending = JSON.parse(raw) as {
    verifier: string
    returnTo: string
    nonce?: string
    bind?: string
  }
  if (!bindingMatches(request, pending.bind)) return { kind: 'mismatch' }
  // Rebuilt on the registered origin: a proxy hop may have changed it.
  const callback = new URL(callbackURL(request))
  url.searchParams.forEach((value, key) =>
    callback.searchParams.set(key, value),
  )
  const tokens = await oidc.authorizationCodeGrant(
    await oidcConfig(),
    callback,
    {
      pkceCodeVerifier: pending.verifier,
      expectedState: state,
      expectedNonce: pending.nonce,
    },
  )
  const claims = tokens.claims()
  if (!claims?.sub) throw new Error('the identity provider returned no subject')
  const identity = identityFrom(claims)
  if (!identity) {
    await endProviderSession(tokens.refresh_token)
    return { kind: 'no-access' }
  }
  const session: Omit<Session, 'createdAt'> = {
    sub: claims.sub,
    ...identity,
    idToken: tokens.id_token,
    refreshToken: tokens.refresh_token,
  }
  return {
    kind: 'signed-in',
    sid: await sessions.create(session),
    returnTo: pending.returnTo,
  }
}

/** Keycloak's end-session URL, so signing out ends the SSO session too. */
export async function logoutURL(
  request: Request,
  idToken: string | undefined,
): Promise<string> {
  return oidc.buildEndSessionUrl(await oidcConfig(), {
    post_logout_redirect_uri: `${externalURL(request)}/auth/login?signed_out=1`,
    ...(idToken ? { id_token_hint: idToken } : {}),
  }).href
}

/** Keycloak's current word on a session (sessionRecheck.ts, #599): a
 * refresh-token grant. Keycloak refuses it for a disabled user, an ended SSO
 * session or an expired refresh token; otherwise its new id token carries
 * the user's current role, and a token without a dashboard role revokes too.
 * An OAuth error answer revokes; anything else (network, timeout, a 5xx page)
 * decides nothing. */
export async function recheckSession(session: Session): Promise<RecheckResult> {
  if (!session.refreshToken)
    return { kind: 'revoked', reason: 'no refresh token' }
  let tokens: Awaited<ReturnType<typeof oidc.refreshTokenGrant>>
  try {
    tokens = await oidc.refreshTokenGrant(
      await oidcConfig(),
      session.refreshToken,
    )
  } catch (error) {
    if (error instanceof oidc.ResponseBodyError)
      return { kind: 'revoked', reason: error.error }
    return { kind: 'unreachable', error }
  }
  const claims = tokens.claims()
  if (!claims) return { kind: 'revoked', reason: 'no id token in the refresh' }
  if (claims.sub !== session.sub)
    return { kind: 'revoked', reason: 'the subject changed' }
  const identity = identityFrom(claims)
  if (!identity) return { kind: 'revoked', reason: 'no dashboard role' }
  return {
    kind: 'ok',
    update: {
      ...identity,
      idToken: tokens.id_token ?? session.idToken,
      refreshToken: tokens.refresh_token ?? session.refreshToken,
    },
  }
}
