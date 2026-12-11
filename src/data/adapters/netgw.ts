/**
 * The network gateway's record of a run (`netgw`, APIARY #4102 phase 3), from
 * the sandbox-analysis-v1 and cape-analysis-v1 documents alike. The document
 * arrives as parsed JSON, so each field is read defensively: a missing or
 * mistyped field becomes an empty value, never a throw, and the report says
 * what it lacks.
 */
import type { MitmBody, MitmFlow, NetGw } from '#/data/types'

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : ''
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const counts = (value: unknown): Record<string, number> =>
  Object.fromEntries(
    Object.entries(record(value)).flatMap(([k, v]) =>
      num(v) === null ? [] : [[k, num(v) as number]],
    ),
  )

function headers(value: unknown): Array<{ name: string; value: string }> {
  if (!Array.isArray(value)) return []
  return value.flatMap((pair) =>
    Array.isArray(pair) && pair.length >= 1
      ? [{ name: text(pair[0]), value: text(pair[1]) }]
      : [],
  )
}

function body(value: unknown): MitmBody | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return null
  const b = record(value)
  return {
    size: num(b.size) ?? 0,
    decodedSize: num(b.decoded_size) ?? num(b.size) ?? 0,
    sha256: text(b.sha256),
    previewB64: text(b.preview_b64),
    truncated: b.truncated === true,
  }
}

export function mitmFlowOf(value: unknown): MitmFlow {
  const f = record(value)
  return {
    kind: text(f.kind) || 'http',
    tsStart: num(f.ts_start),
    tsEnd: num(f.ts_end),
    client: text(f.client),
    serverAddr: text(f.server_addr),
    sni: text(f.sni),
    tlsVersion: text(f.tls_version),
    cipher: text(f.cipher),
    httpVersion: text(f.http_version),
    method: text(f.method),
    scheme: text(f.scheme),
    host: text(f.host),
    port: num(f.port),
    path: text(f.path),
    url: text(f.url),
    status: num(f.status),
    reason: text(f.reason),
    contentType: text(f.content_type),
    requestHeaders: headers(f.request_headers),
    responseHeaders: headers(f.response_headers),
    requestBody: body(f.request_body),
    responseBody: body(f.response_body),
    error: text(f.error),
  }
}

/** The page's `NetGw` for a document's `netgw` object; undefined when the document has none (a run from before phase 3). */
export function netGwOf(value: unknown): NetGw | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return undefined
  const n = record(value)
  const egress = record(n.egress)
  const guard = record(n.guard)
  const mitm =
    typeof n.mitm === 'object' && n.mitm !== null && !Array.isArray(n.mitm)
      ? record(n.mitm)
      : null
  const keys =
    mitm && typeof mitm.ssl_keys === 'object' && mitm.ssl_keys !== null
      ? record(mitm.ssl_keys)
      : null
  const flows =
    mitm && Array.isArray(mitm.flows) ? mitm.flows.map(mitmFlowOf) : []
  return {
    mode: text(n.mode) || 'isolated',
    tlsIntercept: n.tls_intercept === true,
    torExitCountry: text(n.tor_exit_country) || 'any',
    egress: { verdict: text(egress.verdict), summary: record(egress.summary) },
    guard: {
      gatewayDrops: counts(guard.gateway_drops),
      hostGuardDrops: counts(guard.host_guard_drops),
    },
    mitm: mitm
      ? {
          flowCount: num(mitm.flow_count) ?? flows.length,
          flows,
          sslKeys:
            keys && text(keys.file)
              ? { file: text(keys.file), bytes: num(keys.bytes) ?? 0 }
              : null,
        }
      : null,
  }
}
