// Binds a Keycloak sign-in to the browser that started it (login CSRF, #353).
// /auth/login sets a short-lived cookie holding a random value, signed with
// an HMAC over OIDC_BINDING_SECRET. The pending sign-in in Redis keeps the
// same value, so /auth/callback accepts the code only from the browser that
// asked for it. The secret is read from OIDC_BINDING_SECRET or
// OIDC_BINDING_SECRET_FILE. Server-only.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { DEV_HTTP_COOKIE_ENV } from './policy'
import { readSecret } from './secret'

/** The pending sign-in and its cookie live this long, no longer. */
export const BINDING_TTL_SECONDS = 600
/** The canonical cookie name carries `__Host-`: Secure, path `/`, no Domain. */
export const BINDING_COOKIE = '__Host-apiary_oidc_bind'
/** Development over plain HTTP (see session.ts): not Secure, plain name. */
export const DEV_BINDING_COOKIE = 'apiary_oidc_bind_dev'
export const MIN_BINDING_SECRET_LENGTH = 32

type Env = Record<string, string | undefined>

/** The signing key, or null when unset or too short to be trusted. */
export function bindingSecret(env: Env = process.env): string | null {
  const result = readSecret('OIDC_BINDING_SECRET', env)
  return result.kind === 'value' &&
    result.value.length >= MIN_BINDING_SECRET_LENGTH
    ? result.value
    : null
}

export const newBinding = (): string => randomBytes(32).toString('base64url')

const mac = (value: string, secret: string) =>
  createHmac('sha256', secret).update(value).digest('base64url')

export const signBinding = (value: string, secret: string): string =>
  `${value}.${mac(value, secret)}`

/** The bound value when the signature checks out, else null. */
export function verifyBinding(
  signed: string | undefined,
  secret: string,
): string | null {
  if (!signed || signed.length > 256) return null
  const dot = signed.lastIndexOf('.')
  if (dot <= 0) return null
  const value = signed.slice(0, dot)
  const given = Buffer.from(signed.slice(dot + 1))
  const wanted = Buffer.from(mac(value, secret))
  return given.length === wanted.length && timingSafeEqual(given, wanted)
    ? value
    : null
}

/** Equal values, compared in constant time. */
export function sameValue(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

const devHttp = () => process.env[DEV_HTTP_COOKIE_ENV] === '1'
const cookieName = () => (devHttp() ? DEV_BINDING_COOKIE : BINDING_COOKIE)
const attributes = (maxAge: number) =>
  `Path=/; HttpOnly; ${devHttp() ? '' : 'Secure; '}SameSite=Lax; Max-Age=${maxAge}`

export const bindingCookie = (signed: string): string =>
  `${cookieName()}=${signed}; ${attributes(BINDING_TTL_SECONDS)}`

export const clearBindingCookie = (): string =>
  `${cookieName()}=; ${attributes(0)}`

export function bindingFrom(request: Request): string | undefined {
  const wanted = cookieName()
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === wanted) return rest.join('=')
  }
  return undefined
}
