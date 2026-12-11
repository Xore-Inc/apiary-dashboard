// The VPS export pull's own signed service identity (APIARY#4432, after
// APIARY#4422/#4424 and Xore's anti-forgery criteria on #4422).
//
// The VPS job that pulls the manual blocklist used to send the dashboard's
// EXPORT_TOKEN, an unsigned shared bearer. It now signs every pull with an
// Ed25519 key of its own (root 0600 on the VPS, never anywhere else) and sends
// `x-export-assertion`: a compact JWS, `{"alg":"EdDSA","typ":"JWT","kid":...}`,
// with exactly these claims: `iss` (the caller), `sub=service:<caller>`,
// `aud=apiary-dashboard:export`, `iat`, `nbf`, `exp` (lifetime at most 300 s),
// a one-time `jti`, and `htm`/`htu` binding it to one request.
//
// This tier holds only public keys: `EXPORT_IDENTITIES_FILE`, lines of
// `kid caller public-key` (base64 SPKI DER), read-only in the secrets mount.
// What a caller may reach is `EXPORT_CALLERS` below, in code: the registry
// only binds a kid to a caller that exists here, so configuration can issue or
// revoke an identity, never widen one. `EXPORT_IDENTITY_DENYLIST_FILE` lists
// kids and key fingerprints (`ed25519:` + 22 base64url characters of SHA-256
// over the raw key, the backend's format); a listed key verifies nothing. Both
// files are re-read within two seconds of a change, so revocation needs no
// redeploy. A registry that stops parsing empties (every identity refused); a
// denylist that stops parsing keeps its last good copy.
//
// Order of checks: alg, kid registered and not denylisted, the signature
// against that kid's key only, the exact claim set, iss/sub against the kid's
// caller, aud, time, the request binding, the allow-list, and replay. Each
// refusal has a fixed reason; no token, claim or header value is ever logged
// or echoed. The replay cache is per process: the dashboard runs as one
// container. Server-only.
import { createHash, createPublicKey, verify } from 'node:crypto'
import type { KeyObject } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { readActorKey } from './actorAssertion'
import { readServiceKey } from './serviceAssertion'
import { readSecret } from './secret'

export const EXPORT_ASSERTION_HEADER = 'x-export-assertion'
export const EXPORT_AUDIENCE = 'apiary-dashboard:export'
export const EXPORT_IDENTITY_GATE_CODE = 'E-EXPORT-IDENTITY'
export const MAX_LIFETIME_SECS = 300
export const SKEW_SECS = 30
const MAX_TOKEN_CHARS = 4096
const REPLAY_MAX = 10_000
const RELOAD_MS = 2_000

/** What each caller may reach: method and exact path. The registry cannot add
 * to this. */
export const EXPORT_CALLERS: Readonly<
  Record<string, ReadonlyArray<{ method: string; path: string }>>
> = {
  'vps-export': [
    { method: 'GET', path: '/export/portbridge-manual-blackhole.txt' },
  ],
}

export type ExportIdentityMode = 'observe' | 'enforce'
type Env = Record<string, string | undefined>

/** `EXPORT_IDENTITY_MODE`: `observe` (default) still lets the bearer through
 * and logs it; `enforce` refuses it. Anything else is a boot refusal
 * (`exportIdentityPolicy`), and reads as `enforce` here, the closed side. */
export function exportIdentityMode(env: Env = process.env): ExportIdentityMode {
  const value = env.EXPORT_IDENTITY_MODE?.trim().toLowerCase() ?? ''
  return value === '' || value === 'observe' ? 'observe' : 'enforce'
}

export type RegisteredKey = {
  kid: string
  caller: string
  key: KeyObject
  fingerprint: string
}
export type Registry = ReadonlyMap<string, RegisteredKey>
export type Denylist = ReadonlySet<string>

const KID = /^[A-Za-z0-9._-]{1,64}$/
const FINGERPRINT = /^ed25519:[A-Za-z0-9_-]{22}$/
const B64URL = /^[A-Za-z0-9_-]+$/
const JTI = /^[A-Za-z0-9_-]{16,128}$/
const COMPACT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

/** Whether `caller` is one of this tier's callers (own keys only: no
 * prototype name such as `constructor` is a caller). */
const isCaller = (caller: string): boolean =>
  Object.hasOwn(EXPORT_CALLERS, caller)

/** Reads a configured file, uncached (the operator edits it at runtime),
 * through the one file reader secret.ts already has. Only an absolute path is
 * accepted; an empty file is valid. Throws when it cannot be read. */
const readConfig = (path: string): string => {
  if (!isAbsolute(path) || path.includes('\u0000'))
    throw new Error('path must be absolute')
  const result = readSecret(
    'EXPORT_IDENTITY_CONFIG',
    { EXPORT_IDENTITY_CONFIG_FILE: path },
    undefined,
    { fresh: true, allowEmpty: true },
  )
  if (result.kind === 'refuse') throw new Error('cannot be read')
  return result.kind === 'value' ? result.value : ''
}

/** Cheap shape check, before any file is read: a compact JWS within the size
 * cap. */
export const looksCompact = (token: string): boolean =>
  token.length > 0 && token.length <= MAX_TOKEN_CHARS && COMPACT.test(token)

const rawPublic = (key: KeyObject): Buffer =>
  (key.type === 'public' ? key : createPublicKey(key))
    .export({ type: 'spki', format: 'der' })
    .subarray(-32)

/** The backend's fingerprint of an Ed25519 public key. */
export const fingerprintOf = (key: KeyObject): string =>
  `ed25519:${createHash('sha256').update(rawPublic(key)).digest('base64url').slice(0, 22)}`

/** Public bytes of this tier's own signing keys: a registry line naming one of
 * them verifies nothing (each signer has its own key). */
function ownKeys(env: Env): Set<string> {
  const own = new Set<string>()
  const actor = readActorKey(env)
  if (actor.kind === 'key') own.add(rawPublic(actor.key).toString('hex'))
  const service = readServiceKey(env)
  if (service.kind === 'key') own.add(rawPublic(service.key).toString('hex'))
  return own
}

/** Parses a registry. Throws on any malformed line, an unknown caller, a key
 * that is not Ed25519, a duplicate kid or a key registered twice (a kid
 * revocation must revoke the key): the caller then holds an empty registry.
 * A line whose key is one of this tier's own is skipped. */
export function parseRegistry(
  text: string,
  own: ReadonlySet<string> = new Set(),
): Map<string, RegisteredKey> {
  const registry = new Map<string, RegisteredKey>()
  const keys = new Set<string>()
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const fields = line.split(/\s+/)
    const [kid, caller, publicKey] = fields
    if (fields.length !== 3 || !KID.test(kid) || !isCaller(caller))
      throw new Error(
        `registry line ${index + 1} is not "kid caller public-key" for a known caller`,
      )
    if (registry.has(kid))
      throw new Error(`registry line ${index + 1} repeats a kid`)
    let key: KeyObject
    try {
      key = createPublicKey({
        key: Buffer.from(publicKey, 'base64'),
        format: 'der',
        type: 'spki',
      })
    } catch {
      throw new Error(`registry line ${index + 1} has no parsable public key`)
    }
    if (key.asymmetricKeyType !== 'ed25519')
      throw new Error(`registry line ${index + 1} is not an Ed25519 key`)
    const raw32 = rawPublic(key).toString('hex')
    if (keys.has(raw32))
      throw new Error(
        `registry line ${index + 1} registers a key a second time`,
      )
    keys.add(raw32)
    if (own.has(raw32)) continue
    registry.set(kid, { kid, caller, key, fingerprint: fingerprintOf(key) })
  }
  return registry
}

/** Parses a denylist: kids and fingerprints, one per line. Throws on anything
 * else, so the caller keeps its last good copy. */
export function parseDenylist(text: string): Set<string> {
  const entries = new Set<string>()
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (!KID.test(line) && !FINGERPRINT.test(line))
      throw new Error(
        `denylist line ${index + 1} is neither a kid nor an ed25519: fingerprint`,
      )
    entries.add(line)
  }
  return entries
}

/** Accepts a jti once until its expiry plus skew; full of live entries, it
 * refuses (fails closed). */
export class ReplayCache {
  private readonly seen = new Map<string, number>()
  constructor(private readonly max = REPLAY_MAX) {}

  /** 'fresh' the first time, 'replay' after, 'full' when no room is left. */
  claim(
    key: string,
    expiresAt: number,
    now: number,
  ): 'fresh' | 'replay' | 'full' {
    const until = this.seen.get(key)
    if (until !== undefined && until >= now) return 'replay'
    if (this.seen.size >= this.max) {
      for (const [k, t] of this.seen) if (t < now) this.seen.delete(k)
      if (this.seen.size >= this.max) return 'full'
    }
    this.seen.set(key, expiresAt + SKEW_SECS)
    return 'fresh'
  }
}

export type Verdict =
  | { ok: true; caller: string; kid: string }
  | { ok: false; reason: string; kid?: string }
export type VerifyStore = {
  registry: Registry
  denylist: Denylist
  replay: ReplayCache
}

const decodeJson = (part: string): Record<string, unknown> | undefined => {
  try {
    const value = JSON.parse(
      Buffer.from(part, 'base64url').toString('utf8'),
    ) as unknown
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

const CLAIMS = [
  'aud',
  'exp',
  'htm',
  'htu',
  'iat',
  'iss',
  'jti',
  'nbf',
  'sub',
] as const
const isInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value)

/** Verifies one export assertion for one request. Pure apart from the replay
 * cache it claims the jti in. */
export function verifyExportAssertion(
  token: string,
  method: string,
  path: string,
  now: number,
  store: VerifyStore,
): Verdict {
  const no = (reason: string, kid?: string): Verdict => ({
    ok: false,
    reason,
    ...(kid ? { kid } : {}),
  })
  if (!looksCompact(token)) return no('not a compact JWS')
  const parts = token.split('.')
  if (parts.length !== 3 || !parts.every((part) => B64URL.test(part)))
    return no('not a compact JWS')
  const [headPart, claimsPart, sigPart] = parts
  const head = decodeJson(headPart)
  if (!head) return no('header is not JSON')
  if (head.alg !== 'EdDSA') return no('alg is not EdDSA')
  if (
    Object.keys(head).some(
      (key) => key !== 'alg' && key !== 'typ' && key !== 'kid',
    )
  )
    return no('header carries fields other than alg, typ and kid')
  if (head.typ !== undefined && head.typ !== 'JWT') return no('typ is not JWT')
  if (typeof head.kid !== 'string' || !KID.test(head.kid))
    return no('no valid kid')
  const entry = store.registry.get(head.kid)
  if (!entry) return no('kid is not registered')
  const kid = entry.kid
  if (store.denylist.has(kid) || store.denylist.has(entry.fingerprint))
    return no('kid or key is denylisted', kid)
  const signature = Buffer.from(sigPart, 'base64url')
  // Canonical base64url only: an 86-character segment has 4 spare bits, and
  // 16 spellings of one signature must not all pass.
  if (signature.length !== 64 || signature.toString('base64url') !== sigPart)
    return no('signature does not verify', kid)
  let valid = false
  try {
    valid = verify(
      null,
      Buffer.from(`${headPart}.${claimsPart}`),
      entry.key,
      signature,
    )
  } catch {
    valid = false
  }
  if (!valid) return no('signature does not verify', kid)
  const claims = decodeJson(claimsPart)
  if (!claims) return no('claims are not JSON', kid)
  const keys = Object.keys(claims).sort()
  if (keys.length !== CLAIMS.length || keys.some((key, i) => key !== CLAIMS[i]))
    return no(
      'claim set is not exactly iss, sub, aud, iat, nbf, exp, jti, htm, htu',
      kid,
    )
  const { iss, sub, aud, iat, nbf, exp, jti, htm, htu } = claims
  if (iss !== entry.caller || sub !== `service:${entry.caller}`)
    return no('iss/sub do not name the caller of this kid', kid)
  if (aud !== EXPORT_AUDIENCE) return no('aud is not the export audience', kid)
  if (!isInt(iat) || !isInt(nbf) || !isInt(exp))
    return no('iat, nbf and exp must be integers', kid)
  if (exp <= iat || exp - iat > MAX_LIFETIME_SECS)
    return no('lifetime is not 1..300 s', kid)
  if (nbf < iat || nbf > exp) return no('nbf is outside iat..exp', kid)
  if (iat > now + SKEW_SECS || nbf > now + SKEW_SECS)
    return no('not valid yet', kid)
  if (exp + SKEW_SECS < now) return no('expired', kid)
  if (typeof jti !== 'string' || !JTI.test(jti)) return no('no valid jti', kid)
  if (htm !== method || htu !== path)
    return no('htm/htu do not match this request', kid)
  const routes = isCaller(entry.caller) ? EXPORT_CALLERS[entry.caller] : []
  if (!routes.some((route) => route.method === method && route.path === path))
    return no('route is outside the caller allow-list', kid)
  const claimed = store.replay.claim(`${kid}\u0000${jti}`, exp, now)
  if (claimed === 'replay') return no('jti replayed', kid)
  if (claimed === 'full') return no('replay cache full', kid)
  return { ok: true, caller: entry.caller, kid }
}

// ---- the live store: files re-read within RELOAD_MS of a change ------------

/** One watched file: the text last read, the value parsed from the last text
 * that parsed (`good`), and whether there is one. */
type FileState<T> = {
  path: string
  text: string | undefined
  value: T
  good: boolean
  checkedAt: number
}
let registryState: FileState<Registry> | undefined
let denylistState: FileState<Denylist> | undefined
const replay = new ReplayCache()

/** Told once per change of a file's content that it cannot be read or parsed
 * (never the content); the route logs it as `export_identity_config_invalid`.
 * Injected so this module, which the boot policy loads, pulls in no logger. */
export type ConfigInvalid = (variable: string, problem: string) => void

function refreshed<T>(
  state: FileState<T> | undefined,
  variable: string,
  path: string,
  empty: T,
  parse: (text: string) => T,
  keepOnError: boolean,
  now: number,
  configInvalid: ConfigInvalid,
): FileState<T> {
  if (state && state.path === path && now - state.checkedAt < RELOAD_MS)
    return state
  const next: FileState<T> =
    state && state.path === path
      ? { ...state, checkedAt: now }
      : { path, text: undefined, value: empty, good: false, checkedAt: now }
  if (!path) return { ...next, text: undefined, value: empty, good: true }
  let text: string
  try {
    text = readConfig(path)
  } catch {
    if (next.text !== '\u0000unreadable')
      configInvalid(variable, 'cannot be read')
    const failed = { ...next, text: '\u0000unreadable' }
    return keepOnError ? failed : { ...failed, value: empty, good: false }
  }
  if (text === next.text) return next
  try {
    return { ...next, text, value: parse(text), good: true }
  } catch {
    configInvalid(variable, 'does not parse')
    return keepOnError
      ? { ...next, text }
      : { ...next, text, value: empty, good: false }
  }
}

/** The registry, denylist and replay cache this process verifies with. A
 * denylist that has never parsed (no last good copy) refuses every signed
 * pull: a revocation must never be lost to a typo. */
export function liveStore(
  env: Env = process.env,
  nowMs = Date.now(),
  configInvalid: ConfigInvalid = () => undefined,
): VerifyStore {
  registryState = refreshed<Registry>(
    registryState,
    'EXPORT_IDENTITIES_FILE',
    env.EXPORT_IDENTITIES_FILE?.trim() ?? '',
    new Map(),
    (text) => parseRegistry(text, ownKeys(env)),
    false,
    nowMs,
    configInvalid,
  )
  denylistState = refreshed<Denylist>(
    denylistState,
    'EXPORT_IDENTITY_DENYLIST_FILE',
    env.EXPORT_IDENTITY_DENYLIST_FILE?.trim() ?? '',
    new Set(),
    parseDenylist,
    true,
    nowMs,
    configInvalid,
  )
  const registry = denylistState.good
    ? registryState.value
    : new Map<string, RegisteredKey>()
  return { registry, denylist: denylistState.value, replay }
}

/** Forget the cached files (tests). */
export const resetExportIdentityState = () => {
  registryState = undefined
  denylistState = undefined
}

/** Boot check: the mode is one of the two, and a configured file exists and
 * parses. Never echoes file content. */
export function exportIdentityPolicy(
  env: Env = process.env,
):
  | { kind: 'ok'; mode: ExportIdentityMode; identities: number }
  | { kind: 'refuse'; message: string } {
  const refuse = (detail: string) => ({
    kind: 'refuse' as const,
    message: `[${EXPORT_IDENTITY_GATE_CODE}] refusing to start: ${detail}`,
  })
  const raw = env.EXPORT_IDENTITY_MODE?.trim().toLowerCase() ?? ''
  if (raw !== '' && raw !== 'observe' && raw !== 'enforce')
    return refuse('EXPORT_IDENTITY_MODE must be observe or enforce.')
  if (raw === 'enforce') {
    // Enforce retires the bearer: one still configured is a half-done
    // rollout, and no registry leaves the VPS pull nothing that verifies.
    if (env.EXPORT_TOKEN?.trim() || env.EXPORT_TOKEN_FILE?.trim())
      return refuse(
        'EXPORT_IDENTITY_MODE=enforce refuses the export bearer, so EXPORT_TOKEN (or EXPORT_TOKEN_FILE) must be unset.',
      )
    if (!env.EXPORT_IDENTITIES_FILE?.trim())
      return refuse(
        'EXPORT_IDENTITY_MODE=enforce needs EXPORT_IDENTITIES_FILE, or no machine pull of the export can verify.',
      )
  }
  let identities = 0
  for (const [name, parse] of [
    [
      'EXPORT_IDENTITIES_FILE',
      (text: string) => (identities = parseRegistry(text, ownKeys(env)).size),
    ],
    ['EXPORT_IDENTITY_DENYLIST_FILE', parseDenylist],
  ] as const) {
    const path = env[name]?.trim()
    if (!path) continue
    let text: string
    try {
      text = readConfig(path)
    } catch {
      return refuse(
        `${name} (${path}) cannot be read (it must be an absolute path to a readable file).`,
      )
    }
    try {
      parse(text)
    } catch (error) {
      return refuse(
        `${name} (${path}): ${error instanceof Error ? error.message : 'does not parse'}.`,
      )
    }
  }
  return { kind: 'ok', mode: exportIdentityMode(env), identities }
}
