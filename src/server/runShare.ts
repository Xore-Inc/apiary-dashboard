/**
 * Signed, expiring, read-only share links for one run's report (APIARY #4102).
 *
 * A link is `<payload>.<signature>`: the payload is the JSON claims {run,
 * share, exp} in base64url, the signature is HMAC-SHA256 over the payload text
 * with the server secret. The token proves this BFF issued it and that its
 * expiry has not been changed. It grants nothing by itself: the backend keeps the
 * share record, and a revoked or expired record makes the view answer 404, so a
 * revocation takes effect on the next view.
 *
 * The BFF is the only signer. The secret comes from SHARE_LINK_SECRET or from the
 * file named by SHARE_LINK_SECRET_FILE (mode 0600, never committed).
 */
import { createHmac, timingSafeEqual } from 'node:crypto'

export interface ShareClaims {
  v: 1
  run: string
  share: string
  /** Unix seconds. The backend's record expiry, never later. */
  exp: number
}

export type VerifyFailure = 'malformed' | 'signature' | 'expired'
export type VerifyResult = { ok: true; claims: ShareClaims } | { ok: false; reason: VerifyFailure }

/** A minimum the secret must meet before links are signed with it. */
export const MIN_SECRET_LENGTH = 32

const b64 = (bytes: Buffer) => bytes.toString('base64url')

function mac(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest()
}

export function signShareToken(claims: Omit<ShareClaims, 'v'>, secret: string): string {
  if (secret.length < MIN_SECRET_LENGTH) throw new Error('share link secret is too short')
  const payload = b64(Buffer.from(JSON.stringify({ v: 1, ...claims })))
  return `${payload}.${b64(mac(payload, secret))}`
}

const isClaims = (value: unknown): value is ShareClaims => {
  if (typeof value !== 'object' || value === null) return false
  const c = value as Record<string, unknown>
  return c.v === 1 && typeof c.run === 'string' && c.run.length > 0 && typeof c.share === 'string' && c.share.length > 0 && typeof c.exp === 'number' && Number.isInteger(c.exp)
}

/** Checks the signature first, then the expiry. Any change to the payload breaks the signature. */
export function verifyShareToken(token: string, secret: string, nowSeconds: number): VerifyResult {
  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: 'malformed' }
  const [payload, signature] = parts
  const expected = mac(payload, secret)
  const given = Buffer.from(signature, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: 'signature' }
  let claims: unknown
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  if (!isClaims(claims)) return { ok: false, reason: 'malformed' }
  if (claims.exp <= nowSeconds) return { ok: false, reason: 'expired' }
  return { ok: true, claims }
}

/** The secret from the environment, or the 0600 file it points at. Throws when neither is usable. */
export function readShareSecret(env: Record<string, string | undefined>, readFile: (path: string) => string): string {
  const direct = env.SHARE_LINK_SECRET?.trim()
  const file = env.SHARE_LINK_SECRET_FILE?.trim()
  const secret = direct || (file ? readFile(file).trim() : '')
  if (secret.length < MIN_SECRET_LENGTH) throw new Error('share links are not configured on this host')
  return secret
}

export type SharedRefusal = VerifyFailure | 'unavailable'
export type SharedOutcome = { kind: 'ok'; view: unknown } | { kind: 'refused'; reason: SharedRefusal }

export interface SharedDeps {
  secret: string
  nowSeconds: number
  /** The backend's redacted view, or null when the share is revoked, past its record expiry, or unknown (the backend answers 404 for all three). */
  fetchView: (run: string, share: string) => Promise<unknown | null>
  /** Called once per attempt. Never receives the token itself. */
  log: (event: { outcome: 'ok' | SharedRefusal; run?: string; share?: string }) => void
}

/** Resolves a link to the report it may show, or says why not. */
export async function resolveSharedRun(token: string, deps: SharedDeps): Promise<SharedOutcome> {
  const verified = verifyShareToken(token, deps.secret, deps.nowSeconds)
  if (!verified.ok) {
    deps.log({ outcome: verified.reason })
    return { kind: 'refused', reason: verified.reason }
  }
  const { run, share } = verified.claims
  const view = await deps.fetchView(run, share)
  if (view === null) {
    deps.log({ outcome: 'unavailable', run, share })
    return { kind: 'refused', reason: 'unavailable' }
  }
  deps.log({ outcome: 'ok', run, share })
  return { kind: 'ok', view }
}
