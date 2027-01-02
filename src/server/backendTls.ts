// Mutual TLS to the backend (APIARY#3577, dash#243). A dashboard on another
// host reaches the backend's TLS listeners, which require a client
// certificate from APIARY's private CA. Three files under the secrets mount:
//
//   BACKEND_CA_FILE           the CA the backend's server certificate must
//                             chain to. Set, it is the only trust: the system
//                             store is not consulted (pinned to our CA).
//   BACKEND_CLIENT_CERT_FILE  this deploy's client certificate (PEM)
//   BACKEND_CLIENT_KEY_FILE   its private key (PEM)
//
// Each also takes the inline form without `_FILE` (secret.ts: one of the
// two, never both).
//
// All unset: no TLS options, the co-located plain-http (or public-CA https)
// behaviour. The certificate and key come as a pair. Verification is never
// turned off: there is no option for it here, and a wrong host name, an
// expired certificate or an unknown chain fails the call (the backend call
// answers `unavailable`, /readyz reports the backend unreachable).
//
// Files are read once (a renewal swaps them and restarts the container).
// Messages name variables and paths, never file contents. Server-only.
import { readSecret } from './secret'

type Env = Record<string, string | undefined>

export const BACKEND_TLS_GATE_CODE = 'E-BACKEND-TLS'

/** What Bun's fetch takes as its `tls` option. */
export type BackendTlsOptions = { ca?: string; cert?: string; key?: string }

export type BackendTlsResult =
  | { kind: 'off' }
  | { kind: 'tls'; options: BackendTlsOptions }
  | { kind: 'refuse'; message: string }

/** The `<NAME>_FILE` (or inline `<NAME>`) inputs, read through readSecret. */
const NAMES = {
  ca: 'BACKEND_CA',
  cert: 'BACKEND_CLIENT_CERT',
  key: 'BACKEND_CLIENT_KEY',
} as const
const VARS = [
  'BACKEND_CA',
  'BACKEND_CA_FILE',
  'BACKEND_CLIENT_CERT',
  'BACKEND_CLIENT_CERT_FILE',
  'BACKEND_CLIENT_KEY',
  'BACKEND_CLIENT_KEY_FILE',
] as const

const cache = new Map<string, BackendTlsResult>()

const isSet = (env: Env, name: string): boolean =>
  Boolean(env[name]?.trim() || env[`${name}_FILE`]?.trim())

/** Reads and checks the three inputs. Not cached: the boot policy and tests
 * see the current state. */
export function loadBackendTls(env: Env = process.env): BackendTlsResult {
  const refuse = (detail: string): BackendTlsResult => ({
    kind: 'refuse',
    message: `[${BACKEND_TLS_GATE_CODE}] ${detail}`,
  })
  const hasCa = isSet(env, NAMES.ca)
  const hasCert = isSet(env, NAMES.cert)
  const hasKey = isSet(env, NAMES.key)
  if (!hasCa && !hasCert && !hasKey) return { kind: 'off' }
  if (hasCert !== hasKey)
    return refuse(
      `${NAMES.cert}_FILE and ${NAMES.key}_FILE come as a pair; set both or neither.`,
    )
  // A client certificate or a pinned CA only means anything over TLS; with
  // a plain http backend URL it would silently be ignored.
  for (const name of ['BACKEND_URL', 'BACKEND_MOUNTED_URL']) {
    const url = env[name]?.trim()
    if (url && !url.toLowerCase().startsWith('https://'))
      return refuse(
        `${name} is not https, but backend TLS files are set (${Object.values(
          NAMES,
        )
          .map((n) => `${n}_FILE`)
          .join(', ')}). Use the backend's https TLS listener, or unset them.`,
      )
  }
  const read = (
    name: string,
    marker: string,
  ): { pem?: string; refusal?: BackendTlsResult } => {
    const result = readSecret(name, env)
    if (result.kind === 'refuse') return { refusal: refuse(result.message) }
    if (result.kind === 'unset') return {}
    if (!new RegExp(`-----BEGIN [A-Z ]*${marker}-----`).test(result.value))
      return {
        refusal: refuse(
          `${result.source} holds no PEM ${marker.toLowerCase()}.`,
        ),
      }
    return { pem: result.value }
  }
  const ca = read(NAMES.ca, 'CERTIFICATE')
  const cert = read(NAMES.cert, 'CERTIFICATE')
  const key = read(NAMES.key, 'PRIVATE KEY')
  const refusal = ca.refusal ?? cert.refusal ?? key.refusal
  if (refusal) return refusal
  return {
    kind: 'tls',
    options: {
      ...(ca.pem ? { ca: ca.pem } : {}),
      ...(cert.pem && key.pem ? { cert: cert.pem, key: key.pem } : {}),
    },
  }
}

/** The `tls` part of every backend fetch's init: `{}` when off. Throws the
 * refusal (the boot policy has already refused this case at start). */
export function backendFetchTls(env: Env = process.env): {
  tls?: BackendTlsOptions
} {
  const key = [...VARS, 'BACKEND_URL', 'BACKEND_MOUNTED_URL']
    .map((name) => `${name}=${env[name] ?? ''}`)
    .join('\n')
  let result = cache.get(key)
  if (!result) {
    result = loadBackendTls(env)
    if (result.kind !== 'refuse') cache.set(key, result)
  }
  if (result.kind === 'refuse') throw new Error(result.message)
  return result.kind === 'tls' ? { tls: result.options } : {}
}

/** Every call to the backend goes through here: a redirect is an error, whatever
 * the caller's init says, and the TLS material goes along. Nothing else calls
 * the backend (eslint.config.js and backendFetch.test.ts hold that). */
export function backendFetch(
  url: string,
  init: RequestInit & { duplex?: 'half' },
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  return fetchImpl(url, {
    ...backendFetchTls(),
    ...init,
    redirect: 'error',
  })
}

/** Names and states only, for the boot log line. */
export function describeBackendTls(env: Env = process.env): string {
  const result = loadBackendTls(env)
  if (result.kind !== 'tls') return `backend_tls=${result.kind}`
  return `backend_tls=on ca=${result.options.ca ? 'pinned' : 'system'} client_cert=${result.options.cert ? 'set' : 'unset'}`
}
