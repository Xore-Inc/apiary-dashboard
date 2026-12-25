// Boot policies: the environment must not open the dashboard by accident.
// Both are checked before the server listens (server.ts) and when the
// server code first loads (dev), so a misconfigured process dies instead of
// serving one open request. The canonical codes and override, unchanged.
import { readActorKey } from './actorAssertion'
import { backendAudiencePolicy, readServiceKey } from './serviceAssertion'
import { backendUrlRefusal } from './backendUrl'
import { loadBackendTls } from './backendTls'
import { readSecret } from './secret'
import { exportIdentityPolicy } from './exportIdentity'

/** `SERVICE_TOKEN` unset and this exactly "1" is the only way an instance
 * without the shared secret may boot. */
export const DEV_UNAUTH_OVERRIDE_ENV = 'APIARY_ALLOW_UNAUTH_DEV'
export const SERVICE_TOKEN_GATE_CODE = 'E-SERVICE-TOKEN'
export const OIDC_DISABLED_GATE_CODE = 'E-OIDC-DISABLED'
export const EXPORT_TOKEN_GATE_CODE = 'E-EXPORT-TOKEN'
export const DEV_HTTP_COOKIE_GATE_CODE = 'E-DEV-HTTP-COOKIE'
export const OIDC_ISSUER_GATE_CODE = 'E-OIDC-ISSUER'
export const SESSION_STORE_GATE_CODE = 'E-SESSION-STORE'
export const BACKEND_URL_GATE_CODE = 'E-BACKEND-URL'
/** "1": the session cookie works over plain HTTP (a dev server reached by
 * its LAN address). Never on a deployed instance. */
export const DEV_HTTP_COOKIE_ENV = 'APIARY_DEV_HTTP_COOKIE'

type Env = Record<string, string | undefined>
type Policy<T extends string> =
  | { kind: T }
  | { kind: 'refuse'; message: string }

/** The backend this dashboard reads and writes through: there is no other
 * source of data, so a process without one refuses to start. Both URLs carry
 * the service token, so each must be https, or plain http to a host on a
 * private network (`backendUrlRefusal`). */
export function backendUrlPolicy(env: Env = process.env): Policy<'backend'> {
  const value = env.BACKEND_URL?.trim()
  if (!value) {
    return {
      kind: 'refuse',
      message: `[${BACKEND_URL_GATE_CODE}] refusing to start: BACKEND_URL is unset, so this dashboard has no backend to read from; there is no built-in data. Set BACKEND_URL to the base URL of the APIARY backend-service (see .env.example).`,
    }
  }
  const mounted = env.BACKEND_MOUNTED_URL?.trim()
  for (const [name, url] of [
    ['BACKEND_URL', value],
    ['BACKEND_MOUNTED_URL', mounted],
  ] as const) {
    const refusal = url ? backendUrlRefusal(name, url) : undefined
    if (refusal) {
      return {
        kind: 'refuse',
        message: `[${BACKEND_URL_GATE_CODE}] refusing to start: ${refusal}. Set it to the base URL of the APIARY backend-service (see .env.example).`,
      }
    }
  }
  return { kind: 'backend' }
}

/** APIARY#3577: the backend's private CA and this deploy's client
 * certificate, when set, must be readable PEM, a complete pair, and used
 * with https backend URLs only (backendTls.ts). */
export function backendTlsPolicy(
  env: Env = process.env,
): Policy<'off' | 'tls'> {
  const result = loadBackendTls(env)
  if (result.kind === 'refuse')
    return {
      kind: 'refuse',
      message: result.message.replace('] ', '] refusing to start: '),
    }
  return { kind: result.kind }
}

export function serviceTokenPolicy(
  env: Env = process.env,
): Policy<'token' | 'dev-override'> {
  const token = readSecret('SERVICE_TOKEN', env, SERVICE_TOKEN_GATE_CODE)
  if (token.kind === 'refuse') return token
  if (token.kind === 'value') return { kind: 'token' }
  if (env[DEV_UNAUTH_OVERRIDE_ENV] === '1') return { kind: 'dev-override' }
  return {
    kind: 'refuse',
    message: `[${SERVICE_TOKEN_GATE_CODE}] refusing to start: SERVICE_TOKEN (or SERVICE_TOKEN_FILE) is unset or empty, which would leave the backend tier open to unauthenticated requests. Set SERVICE_TOKEN, or SERVICE_TOKEN_FILE to a file holding it, to the secret the backend also carries, or for local development only set ${DEV_UNAUTH_OVERRIDE_ENV}=1 explicitly.`,
  }
}

/** `EXPORT_TOKEN` opens the blocklist export only. Unset leaves machine
 * access to it off; equal to `SERVICE_TOKEN` it would be the backend-wide
 * secret under another name, so that refuses to boot. */
export function exportTokenPolicy(
  env: Env = process.env,
): Policy<'export-token' | 'disabled'> {
  const exportToken = readSecret('EXPORT_TOKEN', env, EXPORT_TOKEN_GATE_CODE)
  if (exportToken.kind === 'refuse') return exportToken
  if (exportToken.kind === 'unset') return { kind: 'disabled' }
  const serviceToken = readSecret('SERVICE_TOKEN', env)
  if (
    serviceToken.kind === 'value' &&
    exportToken.value === serviceToken.value
  ) {
    return {
      kind: 'refuse',
      message: `[${EXPORT_TOKEN_GATE_CODE}] refusing to start: EXPORT_TOKEN equals SERVICE_TOKEN, so the export-only credential would also be the backend-wide secret. Generate a separate value for EXPORT_TOKEN (or EXPORT_TOKEN_FILE), or unset it to turn machine access to the export off.`,
    }
  }
  return { kind: 'export-token' }
}

/** OIDC_DISABLED=1 lets every request in as a fixture admin: only in
 * development, said out loud. */
export function oidcDisabledPolicy(
  env: Env = process.env,
): Policy<'enforced' | 'dev-override'> {
  if (env.OIDC_DISABLED !== '1') return { kind: 'enforced' }
  if (env.NODE_ENV === 'development' || env[DEV_UNAUTH_OVERRIDE_ENV] === '1')
    return { kind: 'dev-override' }
  return {
    kind: 'refuse',
    message: `[${OIDC_DISABLED_GATE_CODE}] refusing to start: OIDC_DISABLED=1 is set outside development (NODE_ENV=${env.NODE_ENV ?? 'unset'}), which would let every request in as a fixture admin with no session. Unset OIDC_DISABLED, or set NODE_ENV=development or ${DEV_UNAUTH_OVERRIDE_ENV}=1 to confirm this is a local instance.`,
  }
}

/** A session cookie without Secure travels in clear text: only for a local
 * development instance, said out loud. */
export function devHttpCookiePolicy(
  env: Env = process.env,
): Policy<'secure' | 'dev-override'> {
  if (env[DEV_HTTP_COOKIE_ENV] !== '1') return { kind: 'secure' }
  if (env.NODE_ENV === 'development' || env[DEV_UNAUTH_OVERRIDE_ENV] === '1')
    return { kind: 'dev-override' }
  return {
    kind: 'refuse',
    message: `[${DEV_HTTP_COOKIE_GATE_CODE}] refusing to start: ${DEV_HTTP_COOKIE_ENV}=1 is set outside development (NODE_ENV=${env.NODE_ENV ?? 'unset'}), which would send session cookies in clear text. Unset it, or set NODE_ENV=development or ${DEV_UNAUTH_OVERRIDE_ENV}=1 to confirm this is a local instance.`,
  }
}

/** Who signs people in: Keycloak when OIDC_ISSUER_URL is set. Without it
 * only OIDC_DISABLED=1 (development only, see oidcDisabledPolicy) may run,
 * where nobody signs in and every request is the development operator. */
export function identityProviderPolicy(
  env: Env = process.env,
): Policy<'oidc' | 'disabled'> {
  if (env.OIDC_ISSUER_URL) return { kind: 'oidc' }
  if (env.OIDC_DISABLED === '1') return { kind: 'disabled' }
  return {
    kind: 'refuse',
    message: `[${OIDC_ISSUER_GATE_CODE}] refusing to start: OIDC_ISSUER_URL is unset (NODE_ENV=${env.NODE_ENV ?? 'unset'}), so nobody could sign in. Set OIDC_ISSUER_URL to the Keycloak realm, or, on a local development instance only, OIDC_DISABLED=1 (with NODE_ENV=development or ${DEV_UNAUTH_OVERRIDE_ENV}=1), where every request is the development operator.`,
  }
}

/** The session store's password: unset is a store without one; both forms set,
 * a file that cannot be read or is empty, or a second password in the URL
 * refuses to boot. */
export function sessionStorePolicy(
  env: Env = process.env,
): Policy<'password' | 'open'> {
  const password = readSecret(
    'OIDC_SESSION_REDIS_PASSWORD',
    env,
    SESSION_STORE_GATE_CODE,
  )
  if (password.kind === 'refuse') return password
  if (password.kind === 'unset') return { kind: 'open' }
  if (/^[^/]*\/\/[^/]*@/.test(env.OIDC_SESSION_REDIS_URL ?? ''))
    return {
      kind: 'refuse',
      message: `[${SESSION_STORE_GATE_CODE}] refusing to start: OIDC_SESSION_REDIS_URL carries credentials and ${password.source} is set. Keep only one of them.`,
    }
  return { kind: 'password' }
}

/** The key the BFF signs actor assertions with (#249): unset signs nothing
 * (the backend in `off`/`log` mode is fine with that); both forms set, or a
 * key that is not a parsable Ed25519 private key, refuses to boot. */
export function actorAssertionPolicy(
  env: Env = process.env,
): Policy<'sign' | 'unsigned'> {
  const result = readActorKey(env)
  if (result.kind === 'refuse') return result
  return { kind: result.kind === 'key' ? 'sign' : 'unsigned' }
}

/** The dashboard's own service identity (APIARY#4424): unset signs nothing
 * (its calls keep the bearer, which a strict backend refuses); a key without
 * its kid, a malformed key, or the user-assertion key reused refuses to boot. */
export function serviceAssertionPolicy(
  env: Env = process.env,
): Policy<'sign' | 'unsigned'> {
  const result = readServiceKey(env)
  if (result.kind === 'refuse') return result
  return { kind: result.kind === 'key' ? 'sign' : 'unsigned' }
}

/** Throws the first refusal; silent when the environment is sound. */
export function assertBootPolicies(env: Env = process.env): void {
  for (const policy of [
    backendUrlPolicy(env),
    backendTlsPolicy(env),
    serviceTokenPolicy(env),
    exportTokenPolicy(env),
    oidcDisabledPolicy(env),
    devHttpCookiePolicy(env),
    identityProviderPolicy(env),
    sessionStorePolicy(env),
    actorAssertionPolicy(env),
    serviceAssertionPolicy(env),
    backendAudiencePolicy(env),
    exportIdentityPolicy(env),
  ]) {
    if (policy.kind === 'refuse') throw new Error(policy.message)
  }
}

export const oidcDisabled = (env: Env = process.env) =>
  env.OIDC_DISABLED === '1'

/** Keycloak signs people in: decided per call too, so a process that
 * skipped the boot check still fails closed (no OIDC, no sign-in). */
export const oidcConfigured = (env: Env = process.env) =>
  identityProviderPolicy(env).kind === 'oidc'
