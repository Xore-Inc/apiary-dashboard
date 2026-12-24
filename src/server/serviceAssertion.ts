// The dashboard's own service identity (APIARY#4424; backend side: APIARY
// docs/BACKEND-TRUST-BOUNDARY.md, `service_identity.rs`, `trust::Caller::Dashboard`).
//
// A backend call with no operator behind it (the live event stream opened
// outside a request, a code holder's share-link open, the blocklist export
// the VPS pulls through this tier) used to reach the backend on the bearer
// token alone. It now carries `x-service-assertion` instead: a compact JWS,
// `{"alg":"EdDSA","typ":"JWT","kid":...}`, signed with an Ed25519 key of its
// own, never the user-assertion key (a boot refusal holds the two apart). It
// is minted per call, bound to one request by `htm`/`htu`/`htq`, addressed to the
// one backend instance it goes to (`aud`, see `backendAudience`), carries a
// one-time `jti`, and is sent ALONE: never with the bearer or an actor header,
// which the backend refuses as two credentials or as a service acting as a
// user. The backend holds only the public half, keyed by the kid.
//
// The allow-list below mirrors the backend's `Caller::Dashboard` routes. It
// is a convenience, not the boundary: a call outside it is not signed here
// (it keeps the bearer, which the backend logs and, under
// IDENTITY_MODE=strict, refuses), and the backend refuses anything outside
// its own copy whatever this file says.
//
// Key: `SERVICE_ASSERTION_PRIVATE_KEY` or `SERVICE_ASSERTION_PRIVATE_KEY_FILE`
// (PEM), with `SERVICE_ASSERTION_KID`, the key id it is registered under in
// the backend's SERVICE_IDENTITIES_FILE. Neither set signs nothing. Server-only.
import {
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign,
} from 'node:crypto'
import type { KeyObject } from 'node:crypto'
import { readSecret } from './secret'
import {
  ACTOR_ASSERTION_AUDIENCE,
  htqOf,
  htuOf,
  readActorKey,
} from './actorAssertion'
import type { Target } from './actorAssertion'

export const SERVICE_ASSERTION_HEADER = 'x-service-assertion'
export const SERVICE_ASSERTION_KEY_GATE_CODE = 'E-SERVICE-ASSERTION-KEY'
export const BACKEND_AUDIENCE_GATE_CODE = 'E-BACKEND-AUDIENCE'
/** The caller name the backend binds this identity's kid to. */
export const SERVICE_CALLER = 'dashboard'
/** The backend accepts at most 300 s; one is minted per call. */
export const SERVICE_ASSERTION_LIFETIME_SECS = 60

type Env = Record<string, string | undefined>
export type ServiceKey = { key: KeyObject; kid: string }
export type ServiceKeyResult =
  | { kind: 'unset' }
  | ({ kind: 'key' } & ServiceKey)
  | { kind: 'refuse'; message: string }

/** What this identity may call: the backend's `Caller::Dashboard` list. */
export const SERVICE_ROUTES: ReadonlyArray<{ method: string; path: RegExp }> = [
  { method: 'GET', path: /^\/api\/v1\/live$/ },
  { method: 'GET', path: /^\/api\/v1\/ip-block-export$/ },
  {
    method: 'POST',
    path: /^\/api\/v1\/workbench\/runs\/[^/]+\/shares\/[^/]+\/open$/,
  },
  // A code holder's open by token (apiary-dashboard#578): the backend checks
  // the token, so the path names no run.
  { method: 'POST', path: /^\/api\/v1\/workbench\/shares\/open$/ },
]

export const serviceRouteAllowed = (
  method: string,
  target: Target,
): boolean => {
  const htu = htuOf(target)
  return SERVICE_ROUTES.some(
    (route) => route.method === method && route.path.test(htu),
  )
}

const KID = /^[A-Za-z0-9._-]{1,64}$/
const refuse = (detail: string): ServiceKeyResult => ({
  kind: 'refuse',
  message: `[${SERVICE_ASSERTION_KEY_GATE_CODE}] refusing to start: ${detail}`,
})

/** The raw 32 public bytes of an Ed25519 key, to compare two keys. */
const publicBytes = (key: KeyObject): string =>
  createPublicKey(key)
    .export({ type: 'spki', format: 'der' })
    .subarray(-32)
    .toString('hex')

/** Parses the configured key and kid. Never echoes key material. */
export function readServiceKey(env: Env = process.env): ServiceKeyResult {
  const secret = readSecret(
    'SERVICE_ASSERTION_PRIVATE_KEY',
    env,
    SERVICE_ASSERTION_KEY_GATE_CODE,
  )
  const kid = env.SERVICE_ASSERTION_KID?.trim() ?? ''
  if (secret.kind === 'refuse') return secret
  if (secret.kind === 'unset')
    return kid
      ? refuse(
          'SERVICE_ASSERTION_KID is set without SERVICE_ASSERTION_PRIVATE_KEY (or _FILE); set both or neither.',
        )
      : { kind: 'unset' }
  if (!kid)
    return refuse(
      `${secret.source} is set without SERVICE_ASSERTION_KID, the key id the backend registered it under.`,
    )
  if (!KID.test(kid))
    return refuse('SERVICE_ASSERTION_KID must be 1..64 of [A-Za-z0-9._-].')
  const pem = secret.source.endsWith('_FILE')
    ? secret.value
    : secret.value.trim().replace(/\\n/g, '\n')
  let key: KeyObject
  try {
    key = createPrivateKey(pem)
  } catch {
    return refuse(
      `${secret.source} is not a parsable PEM private key. Issue one with APIARY scripts/service-identity/issue-service-identity.sh dashboard.`,
    )
  }
  if (key.asymmetricKeyType !== 'ed25519')
    return refuse(
      `${secret.source} is a ${key.asymmetricKeyType ?? 'unknown'} key; the backend verifies Ed25519 only.`,
    )
  // Each signer has its own key: the user-assertion key signing as a service
  // (or the other way round) would blur which of the two a request is.
  const actor = readActorKey(env)
  if (actor.kind === 'key' && publicBytes(actor.key) === publicBytes(key)) {
    return refuse(
      `${secret.source} is the same key as ACTOR_ASSERTION_PRIVATE_KEY; the service identity needs its own key.`,
    )
  }
  return { kind: 'key', key, kid }
}

const parsed = new Map<string, ServiceKey>()
function activeKey(env: Env): ServiceKey | undefined {
  const source = `${env.SERVICE_ASSERTION_PRIVATE_KEY_FILE ?? ''}\u0000${env.SERVICE_ASSERTION_PRIVATE_KEY ?? ''}\u0000${env.SERVICE_ASSERTION_KID ?? ''}\u0000${env.ACTOR_ASSERTION_PRIVATE_KEY_FILE ?? ''}\u0000${env.ACTOR_ASSERTION_PRIVATE_KEY ?? ''}`
  const hit = parsed.get(source)
  if (hit) return hit
  const result = readServiceKey(env)
  if (result.kind !== 'key') return undefined
  const value = { key: result.key, kid: result.kid }
  parsed.set(source, value)
  return value
}

/** Whether this process signs as a service at all. */
export const signsAsService = (env: Env = process.env): boolean =>
  activeKey(env) !== undefined

// ---- the audience: one per backend instance ---------------------------------

const AUDIENCE = /^[A-Za-z0-9._:-]{1,64}$/

/** The `aud` for a call to the regular (`mounted: false`) or the mounted
 * backend, APIARY#4424: an assertion for one instance is refused by the other,
 * so a captured one cannot be replayed across them. `BACKEND_AUDIENCE` and
 * `BACKEND_MOUNTED_AUDIENCE` name them; a mounted call that goes to
 * BACKEND_URL (no BACKEND_MOUNTED_URL) takes the regular one. Unset is the
 * generic `apiary-backend`, which a backend with its own audience logs and,
 * under IDENTITY_MODE=strict, refuses. */
export function backendAudience(
  mounted: boolean,
  env: Env = process.env,
): string {
  const separate = mounted && Boolean(env.BACKEND_MOUNTED_URL?.trim())
  const configured = (
    separate ? env.BACKEND_MOUNTED_AUDIENCE : env.BACKEND_AUDIENCE
  )?.trim()
  return configured || ACTOR_ASSERTION_AUDIENCE
}

/** A malformed audience, or the same audience for two different instances,
 * refuses to boot: the second would reopen the replay the audiences close. */
export function backendAudiencePolicy(
  env: Env = process.env,
): { kind: 'per-instance' | 'generic' } | { kind: 'refuse'; message: string } {
  const lead = `[${BACKEND_AUDIENCE_GATE_CODE}] refusing to start: `
  const regular = env.BACKEND_AUDIENCE?.trim() ?? ''
  const mounted = env.BACKEND_MOUNTED_AUDIENCE?.trim() ?? ''
  for (const [name, value] of [
    ['BACKEND_AUDIENCE', regular],
    ['BACKEND_MOUNTED_AUDIENCE', mounted],
  ] as const) {
    if (
      value &&
      (!AUDIENCE.test(value) || value === ACTOR_ASSERTION_AUDIENCE)
    ) {
      return {
        kind: 'refuse',
        message: `${lead}${name} must be 1..64 of [A-Za-z0-9._:-] and not the generic ${ACTOR_ASSERTION_AUDIENCE}.`,
      }
    }
  }
  const twoInstances =
    Boolean(env.BACKEND_MOUNTED_URL?.trim()) &&
    env.BACKEND_MOUNTED_URL?.trim() !== env.BACKEND_URL?.trim()
  if (twoInstances && regular && regular === mounted) {
    return {
      kind: 'refuse',
      message: `${lead}BACKEND_AUDIENCE equals BACKEND_MOUNTED_AUDIENCE for two different backend URLs; each instance needs its own audience.`,
    }
  }
  if (twoInstances && Boolean(regular) !== Boolean(mounted)) {
    return {
      kind: 'refuse',
      message: `${lead}only one of BACKEND_AUDIENCE and BACKEND_MOUNTED_AUDIENCE is set for two different backend URLs; set both (the other instance would get the generic audience, which a strict backend refuses).`,
    }
  }
  return { kind: regular || mounted ? 'per-instance' : 'generic' }
}

// ---- minting ------------------------------------------------------------------

const b64 = (value: string | Buffer): string =>
  Buffer.from(value).toString('base64url')

/** The service assertion for `method target` at `aud`, or undefined when no key
 * is configured or the call is not on this identity's allow-list. */
export function mintServiceAssertion(
  method: string,
  target: Target,
  aud: string,
  nowMs: number = Date.now(),
  env: Env = process.env,
): string | undefined {
  const active = activeKey(env)
  if (!active || !serviceRouteAllowed(method, target)) return undefined
  const iat = Math.floor(nowMs / 1000)
  const header = b64(
    JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: active.kid }),
  )
  // Exactly the claims the backend accepts (`deny_unknown_fields`): no role,
  // no username, nothing that could be read as an operator.
  const claims = {
    iss: SERVICE_CALLER,
    sub: `service:${SERVICE_CALLER}`,
    aud,
    iat,
    nbf: iat,
    exp: iat + SERVICE_ASSERTION_LIFETIME_SECS,
    jti: randomBytes(16).toString('base64url'),
    htm: method,
    htu: htuOf(target),
    htq: htqOf(target),
  }
  const input = `${header}.${b64(JSON.stringify(claims))}`
  return `${input}.${b64(sign(null, Buffer.from(input), active.key))}`
}
