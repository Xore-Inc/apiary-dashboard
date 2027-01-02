// The run report's network view (APIARY #4102, phase 2, slice 2): HTTP requests,
// connections, DNS requests and network threats, from CAPE's report or from the
// Linux sandbox's stored run. Pure: no I/O. A field a sandbox does not record is
// an empty value and a note, never an invented one.

import type {
  IdsRecord,
  MitmBody,
  MitmFlow,
  NetGw,
  SandboxRun,
} from '#/data/types'
import { eveView } from '#/lib/eveRecord'
import type { EveRecord } from '#/lib/eveRecord'
import { apiHref } from '#/lib/apiHref'
import { networkModeLabel } from '#/lib/networkModes'

export type HttpRow = {
  id: string
  offset: string
  version: string
  method: string
  host: string
  uri: string
  port: number | null
  userAgent: string
  count: number
  /** The request as the sandbox recorded it, every line. Empty on an intercepted row, which keeps its headers apart. */
  raw: string
  /** Where the row comes from: the sandbox's own parsing, or the gateway's intercepting proxy (#4102 phase 3). */
  source: 'sandbox' | 'mitm'
  /** The response status, when the row has one. */
  status: number | null
  /** The response body's size in bytes (decoded), when known. */
  responseSize: number | null
  contentType: string
  /** Set on a row that is not an HTTP exchange, such as a refused TLS handshake. */
  flag: string
  error: string
  /** The intercepted flow behind the row: every header, both bodies, the TLS details. */
  mitm: MitmFlow | null
}

export type ConnectionRow = {
  id: string
  offset: string
  proto: string
  src: string
  sport: number | null
  dst: string
  dport: number | null
  result: string
}

export type DnsRow = {
  id: string
  offset: string
  query: string
  type: string
  answers: string
  /** Where the answers came from, in the backend's words (APIARY#4734). */
  origin?: string
}

export type ThreatRow = {
  id: string
  signature: string
  /** On CAPE's scale (3 and up malicious, 2 suspicious), which the findings matrix sorts by. */
  severity: number
  description: string
  categories: string
  /** APIARY#4369: a Suricata alert from the run's own IDS pass, or one of CAPE's network signatures. */
  source?: 'cape' | 'suricata'
  /** Suricata rows: offset from the run's start, the flow, the rule id, and the whole EVE record. */
  offset?: string
  flow?: string
  sid?: number | null
  level?: string
  raw?: EveRecord | null
}

export interface NetworkView {
  http: HttpRow[]
  connections: ConnectionRow[]
  dns: DnsRow[]
  threats: ThreatRow[]
  /** Why a tab is short or empty, per tab. */
  notes: {
    http: string[]
    connections: string[]
    dns: string[]
    threats: string[]
  }
  /** The PCAP downloads this run has, as links. */
  pcaps: Array<{ label: string; href: string }>
  /** Why there are no PCAP downloads, when there are none. */
  pcapNote: string
  /** The TLS session-keys download, or why there is none (#4102 phase 3). */
  sslKeys: { href: string; label: string } | { href: null; reason: string }
  /** One line on the network mode and, for internet modes, the egress verdict. Empty before phase 3. */
  gateway: string
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : ''
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : null

/** `+4.66 s` from the start of the run, or `—` when the time is unknown. */
export function offsetLabel(seconds: number | null): string {
  return seconds === null || !Number.isFinite(seconds)
    ? '—'
    : `+${seconds.toFixed(2)} s`
}

/** The request's header lines, in order, from a raw HTTP request. The first line is
 * the request line and is returned as `requestLine`. */
export function parseRequest(raw: string): {
  requestLine: string
  headers: Array<{ name: string; value: string }>
} {
  const lines = raw.split(/\r?\n/)
  const requestLine = lines[0] ?? ''
  const headers: Array<{ name: string; value: string }> = []
  for (const line of lines.slice(1)) {
    if (line === '') break
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    headers.push({
      name: line.slice(0, colon).trim(),
      value: line.slice(colon + 1).trim(),
    })
  }
  return { requestLine, headers }
}

/** The request's full URL. CAPE records `uri` as the full URL on some requests and as the path on others. */
export function urlOf(row: { host: string; uri: string }): string {
  if (/^https?:\/\//i.test(row.uri)) return row.uri
  return `${row.host}${row.uri}`
}

/** The filter: a row matches when any of its fields contains the text, case-insensitively.
 * An empty filter keeps every row. */
export function matchesFilter(
  fields: Array<string | number | null | undefined>,
  filter: string,
): boolean {
  const needle = filter.trim().toLowerCase()
  if (!needle) return true
  return fields.some((field) =>
    String(field ?? '')
      .toLowerCase()
      .includes(needle),
  )
}

/** The modes whose traffic leaves for the real internet, so an egress verdict applies. */
const INTERNET_MODES = new Set(['mitm', 'tor', 'guarded', 'proxy'])

/** The note line above the network tabs: the mode, the TLS state and, for internet modes, the egress verdict. */
export function gatewayNote(netgw: NetGw | undefined): string {
  if (!netgw) return ''
  const parts = [`Network mode: ${networkModeLabel(netgw.mode)}`]
  if (netgw.tlsIntercept) parts.push('HTTPS decrypted')
  if (netgw.mode === 'tor')
    parts.push(
      `Tor exit: ${netgw.torExitCountry && netgw.torExitCountry !== 'any' ? netgw.torExitCountry.toUpperCase() : 'any country'}`,
    )
  if (INTERNET_MODES.has(netgw.mode) && netgw.egress.verdict)
    parts.push(`Egress verdict: ${netgw.egress.verdict}`)
  return `${parts.join('. ')}.`
}

/** The SSL keys control: a link to `<name>.sslkeys.log` when the run kept keys, else the reason it has none.
 * `key` is the job id for the Linux sandbox and the sample's SHA-256 for CAPE; both use the PCAP route. */
export function sslKeysLink(
  netgw: NetGw | undefined,
  key: string,
): NetworkView['sslKeys'] {
  const keys = netgw?.mitm?.sslKeys
  if (keys)
    return {
      href: apiHref(
        `/api/artifact/sandbox/${encodeURIComponent(key)}/${encodeURIComponent(keys.file)}`,
      ),
      label: 'SSL keys',
    }
  if (!netgw) return { href: null, reason: 'TLS keys come from MITM mode.' }
  if (netgw.tlsIntercept)
    return {
      href: null,
      reason:
        'TLS interception was on, but this run recorded no TLS session keys.',
    }
  return {
    href: null,
    reason: `This run did not intercept TLS (network mode: ${networkModeLabel(netgw.mode)}).`,
  }
}

/** The path of a request without its query or fragment, for matching the same request across two sources. */
function pathOnly(uriOrPath: string): string {
  let path = uriOrPath.replace(/^https?:\/\/[^/]*/i, '')
  path = path.split('#')[0].split('?')[0]
  return path === '' ? '/' : path
}

const hostOnly = (host: string): string =>
  host.toLowerCase().replace(/:\d+$/, '')
const requestKey = (method: string, host: string, path: string): string =>
  `${method.toUpperCase()} ${hostOnly(host)} ${pathOnly(path)}`

/** One row per intercepted flow. An HTTP exchange is a normal row; a refused TLS handshake is flagged. */
export function mitmRows(
  netgw: NetGw | undefined,
  startedEpoch: number | null,
): HttpRow[] {
  const flows = netgw?.mitm?.flows ?? []
  return flows.map((flow, i): HttpRow => {
    const refused = flow.kind !== 'http'
    const host = flow.host || flow.sni || flow.serverAddr
    const offset =
      flow.tsStart !== null && startedEpoch !== null
        ? flow.tsStart - startedEpoch
        : null
    return {
      id: `mitm-${i}`,
      offset: offsetLabel(offset),
      version: flow.httpVersion || '—',
      method: refused ? '' : flow.method,
      host,
      uri: refused
        ? ''
        : flow.url ||
          (flow.scheme
            ? `${flow.scheme}://${flow.host}${flow.path}`
            : `${flow.host}${flow.path}`),
      port: flow.port,
      userAgent:
        flow.requestHeaders.find((h) => h.name.toLowerCase() === 'user-agent')
          ?.value ?? '',
      count: 1,
      raw: '',
      source: 'mitm',
      status: refused ? null : flow.status,
      responseSize: flow.responseBody ? flow.responseBody.decodedSize : null,
      contentType: flow.contentType,
      flag: refused ? 'TLS handshake refused' : '',
      error: flow.error,
      mitm: flow,
    }
  })
}

/** The HTTP rows to show: the intercepted flows first, then the sandbox's own rows that do not repeat one of them
 * (the same method, host and path). With no intercepted flow the sandbox's rows are shown as they are. */
export function mergeHttpRows(
  intercepted: HttpRow[],
  parsed: HttpRow[],
): HttpRow[] {
  if (intercepted.length === 0) return parsed
  const seen = new Set(
    intercepted
      .filter((r) => !r.flag)
      .map((r) => requestKey(r.method, r.host, r.uri)),
  )
  return [
    ...intercepted,
    ...parsed.filter((r) => !seen.has(requestKey(r.method, r.host, r.uri))),
  ]
}

/** A body preview for the details drawer: UTF-8 text when it decodes, else a hex dump with the size. */
export type BodyPreview =
  | { kind: 'empty' }
  | { kind: 'text'; text: string; size: number; truncated: boolean }
  | { kind: 'hex'; hex: string; size: number; truncated: boolean }

export function bodyPreview(body: MitmBody | null): BodyPreview {
  if (!body || body.size === 0) return { kind: 'empty' }
  let bytes: Uint8Array
  try {
    const binary = atob(body.previewB64)
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch {
    return {
      kind: 'hex',
      hex: '',
      size: body.decodedSize || body.size,
      truncated: true,
    }
  }
  const size = body.decodedSize || body.size
  const truncated = body.truncated || bytes.length < size
  const decoder = new TextDecoder('utf-8', { fatal: true })
  // A preview cut in the middle of a character still reads as text: allow it to lose up to three trailing bytes.
  for (
    let trim = 0;
    trim <= (truncated ? 3 : 0) && trim <= bytes.length;
    trim++
  ) {
    try {
      const textValue = decoder.decode(bytes.subarray(0, bytes.length - trim))
      if (!textValue.includes('\u0000'))
        return { kind: 'text', text: textValue, size, truncated }
      break
    } catch {
      /* try one byte shorter */
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    ' ',
  )
  return { kind: 'hex', hex, size, truncated }
}

const NETWORK_SIGNATURE = /network|c2|command|dropper|download/i

/** CAPE's network section (`report.network`), with each time relative to the run's start. */
export function capeNetwork(
  report: Record<string, unknown>,
  startedEpoch: number | null,
  sha: string,
  netgw?: NetGw,
  ids?: IdsRecord,
  dnsRows?: unknown,
): NetworkView {
  const network = record(report.network)
  const offset = (epoch: unknown) => {
    const value = num(epoch)
    return value === null || startedEpoch === null ? null : value - startedEpoch
  }
  const parsedHttp = list(network.http).map((entry, i): HttpRow => {
    const e = record(entry)
    return {
      id: `http-${i}`,
      offset: offsetLabel(offset(e.first_seen)),
      version: text(e.version) ? `HTTP/${text(e.version)}` : '—',
      method: text(e.method),
      host: text(e.host),
      uri: text(e.uri) || text(e.path),
      port: num(e.port),
      userAgent: text(e['user-agent']),
      count: num(e.count) ?? 1,
      raw: text(e.data),
      source: 'sandbox',
      status: null,
      responseSize: null,
      contentType: '',
      flag: '',
      error: '',
      mitm: null,
    }
  })
  const intercepted = mitmRows(netgw, startedEpoch)
  const http = mergeHttpRows(intercepted, parsedHttp)
  const flows = (key: 'tcp' | 'udp') =>
    list(network[key]).map((entry, i): ConnectionRow => {
      const e = record(entry)
      return {
        id: `${key}-${i}`,
        offset: offsetLabel(num(e.time)),
        proto: key.toUpperCase(),
        src: text(e.src),
        sport: num(e.sport),
        dst: text(e.dst),
        dport: num(e.dport),
        result: '—',
      }
    })
  const connections = [...flows('tcp'), ...flows('udp')]
  // The backend writes these rows out, with where each answer came from.
  const dns = list(dnsRows).map((entry): DnsRow => {
    const row = record(entry)
    return {
      id: text(row.id),
      offset: text(row.offset),
      query: text(row.query),
      type: text(row.type),
      answers: text(row.answers),
      origin: text(row.origin_label),
    }
  })
  const signatures = list(report.signatures).map((s) => record(s))
  const threatRows: ThreatRow[] = signatures
    .filter((s) => {
      const categories = list(s.categories)
        .map((c) => text(c))
        .join(' ')
      return (
        NETWORK_SIGNATURE.test(categories) ||
        NETWORK_SIGNATURE.test(text(s.name))
      )
    })
    .map((s, i) => ({
      id: `threat-${i}`,
      signature: text(s.name),
      severity: num(s.severity) ?? 0,
      description: text(s.description),
      categories:
        list(s.categories)
          .map((c) => text(c))
          .join(', ') || '—',
      source: 'cape' as const,
    }))
  const idsRows = idsThreats(ids, startedEpoch)
  return {
    http,
    connections,
    dns,
    threats: [...idsRows, ...threatRows],
    notes: {
      http:
        http.length === 0
          ? ['No HTTP requests were recorded for this run.']
          : intercepted.length > 0
            ? [
                `The first ${intercepted.length} row(s) are what the gateway's intercepting proxy saw. CAPE's own rows that repeat one of them are left out.`,
              ]
            : [],
      connections: [
        "The flows are CAPE's TCP and UDP records. CAPE does not tie a flow to a process, so there is no PID or process column.",
      ],
      dns:
        dns.length === 0 ? ['No DNS requests were recorded for this run.'] : [],
      threats: [
        ...(ids
          ? idsNotes(ids)
          : [
              'No Suricata pass for this task (it is from before the sandbox runs had one).',
            ]),
        ...(threatRows.length
          ? [
              "The rows marked CAPE are CAPE's own network signatures, which name no flow.",
            ]
          : []),
      ],
    },
    pcaps: [],
    pcapNote: `CAPE's capture for ${sha.slice(0, 12)} stays on the sample host; it is not exported to the dashboard yet.`,
    sslKeys: sslKeysLink(netgw, sha),
    gateway: gatewayNote(netgw),
  }
}

/** Suricata's 1 (high) to 4 (informational), on the CAPE scale the findings matrix sorts by. */
const CAPE_SCALE: Record<number, number> = { 1: 3, 2: 2, 3: 1, 4: 0 }

/** An EVE timestamp ("2026-12-06T04:06:09.123456+0000") as epoch seconds, or null. */
export function eveEpoch(value: string): number | null {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?([+-]\d\d):?(\d\d)$/.exec(
    value,
  )
  if (!m) return null
  const ms = Date.parse(`${m[1]}${m[2] ? m[2].slice(0, 4) : ''}${m[3]}:${m[4]}`)
  return Number.isNaN(ms) ? null : ms / 1000
}

/** APIARY#4369: the run's Suricata alerts as threat rows, each with its full record. */
export function idsThreats(
  ids: IdsRecord | undefined,
  startedEpoch: number | null,
): ThreatRow[] {
  if (!ids) return []
  return ids.alerts.map((raw, i) => {
    const v = eveView(raw)
    const at = eveEpoch(v.time)
    return {
      id: `ids-${i}`,
      signature: v.signature || '(no signature)',
      severity: CAPE_SCALE[v.severity] ?? 1,
      description:
        [v.category, v.appProto && `app ${v.appProto}`]
          .filter(Boolean)
          .join(' · ') || '—',
      categories: v.category || '—',
      source: 'suricata' as const,
      offset:
        at !== null && startedEpoch !== null
          ? offsetLabel(at - startedEpoch)
          : v.time || '—',
      flow: `${v.proto} ${v.src} → ${v.dst}`.trim(),
      sid: v.sid,
      level: v.level,
      raw,
    }
  })
}

/** What the run's Suricata pass was: engine, ruleset release, how it ran, or why there is none. */
export function idsNotes(ids: IdsRecord | undefined): string[] {
  if (!ids)
    return [
      'No network threat alerts: this run is from before the sandbox runs had a Suricata pass.',
    ]
  if (ids.status === 'off')
    return [`No Suricata pass for this run: ${ids.error || 'switched off'}.`]
  if (ids.status === 'no-ruleset')
    return [
      'No Suricata pass for this run: the sandbox host had no ruleset yet.',
    ]
  if (ids.status === 'no-capture')
    return ['No Suricata pass for this run: its capture was empty.']
  const engine = `${ids.engine.name} ${ids.engine.version}`.trim()
  const ruleset = ids.ruleset
    ? `ruleset ${ids.ruleset.version} (${ids.ruleset.rules.toLocaleString('en-US')} rules: ${ids.ruleset.sources.join(', ')})`
    : 'an unrecorded ruleset'
  const how =
    ids.mode === 'live'
      ? "read the run's capture while the guest ran"
      : ids.mode === 'offline-after-live'
        ? "read the run's capture after the run (the live pass failed)"
        : "read the run's capture after the run"
  const notes = [
    `${engine} with ${ruleset} ${how}${ids.capture.file ? ` (${ids.capture.file})` : ''}. Every row opens its full EVE record.`,
  ]
  if (ids.status === 'failed')
    notes.push(`The pass failed: ${ids.error || 'no reason recorded'}.`)
  if (ids.alertsTruncated)
    notes.push(
      `${ids.alertsTotal.toLocaleString('en-US')} alerts in all; the first ${ids.alerts.length.toLocaleString('en-US')} are kept in the run record.`,
    )
  else if (ids.status === 'ok' && ids.alertsTotal === 0)
    notes.push("Suricata raised no alert on this run's traffic.")
  return notes
}

/** The Linux sandbox's network record: connect() attempts, DNS queries, the PCAP downloads. */
export function linuxNetwork(
  run: SandboxRun,
  job: string,
  sandbox = 'Linux sandbox',
): NetworkView {
  const startedMs = Date.parse(run.startedAt)
  const threats = idsThreats(
    run.ids,
    Number.isNaN(startedMs) ? null : startedMs / 1000,
  )
  const intercepted = mitmRows(
    run.netgw,
    Number.isNaN(startedMs) ? null : startedMs / 1000,
  )
  const attempts = run.network.attempts
  const connections: ConnectionRow[] = []
  attempts.forEach((line, i) => {
    if (!/connect\(/.test(line)) return
    const time = /^(\d{2}:\d{2}:\d{2}(?:\.\d+)?)/.exec(line)?.[1] ?? '—'
    const proto = /<(TCP|UDP)/.exec(line)?.[1] ?? '—'
    const port = /sin_port=htons\((\d+)\)/.exec(line)?.[1]
    const addr = /sin_addr=inet_addr\("([^"]+)"\)/.exec(line)?.[1] ?? '—'
    const result = /\)\s*=\s*(.+?)\s*$/.exec(line)?.[1] ?? '—'
    connections.push({
      id: `attempt-${i}`,
      offset: time,
      proto,
      src: '—',
      sport: null,
      dst: addr,
      dport: port ? Number(port) : null,
      result,
    })
  })
  const dns: DnsRow[] = run.dns.map((query, i) => ({
    id: `dns-${i}`,
    offset: '—',
    query,
    type: '—',
    answers: '—',
  }))
  const pcaps = [
    {
      label: 'Host capture (PCAP)',
      href: apiHref(
        `/api/artifact/sandbox/${encodeURIComponent(job)}/${encodeURIComponent(`${job}.host.pcap`)}`,
      ),
    },
    {
      label: 'Guest capture (PCAP)',
      href: apiHref(
        `/api/artifact/sandbox/${encodeURIComponent(job)}/${encodeURIComponent(`${job}.guest.pcap`)}`,
      ),
    },
  ]
  return {
    http: intercepted,
    connections,
    dns,
    threats,
    notes: {
      http:
        intercepted.length > 0
          ? [
              `Every row is what the gateway's intercepting proxy saw. The ${sandbox} does not parse HTTP itself.`,
            ]
          : run.netgw?.tlsIntercept || run.netgw?.mode === 'mitm'
            ? [
                `The intercepting proxy saw no HTTP request in this run. The ${sandbox} does not parse HTTP itself.`,
              ]
            : [
                `The ${sandbox} does not parse HTTP, so no HTTP requests are recorded for this run.`,
              ],
      connections:
        connections.length === 0
          ? ['No connect() attempts were recorded for this run.']
          : [
              `Each row is a connect() the sample made. The ${sandbox} records no PID for it.`,
            ],
      dns:
        dns.length === 0
          ? ['No DNS queries were recorded for this run.']
          : [
              `The ${sandbox} records the queried names only; answers and types are not recorded.`,
            ],
      threats: idsNotes(run.ids),
    },
    pcaps,
    pcapNote: '',
    sslKeys: sslKeysLink(run.netgw, job),
    gateway: gatewayNote(run.netgw),
  }
}
