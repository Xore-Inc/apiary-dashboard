// The run report's network view (APIARY #4102, phase 2, slice 2): HTTP requests,
// connections, DNS requests and network threats, from CAPE's report or from the
// Linux sandbox's stored run. Pure: no I/O. A field a sandbox does not record is
// an empty value and a note, never an invented one.

import type { SandboxRun } from '#/data/types'
import { apiHref } from '#/lib/apiHref'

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
  /** The request as the sandbox recorded it, every line. */
  raw: string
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
}

export type ThreatRow = {
  id: string
  signature: string
  severity: number
  description: string
  categories: string
}

export interface NetworkView {
  http: HttpRow[]
  connections: ConnectionRow[]
  dns: DnsRow[]
  threats: ThreatRow[]
  /** Why a tab is short or empty, per tab. */
  notes: { http: string[]; connections: string[]; dns: string[]; threats: string[] }
  /** The PCAP downloads this run has, as links. */
  pcaps: Array<{ label: string; href: string }>
  /** Why there are no PCAP downloads, when there are none. */
  pcapNote: string
}

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {})
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '')
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null)

/** `+4.66 s` from the start of the run, or `—` when the time is unknown. */
export function offsetLabel(seconds: number | null): string {
  return seconds === null || !Number.isFinite(seconds) ? '—' : `+${seconds.toFixed(2)} s`
}

/** The request's header lines, in order, from a raw HTTP request. The first line is
 * the request line and is returned as `requestLine`. */
export function parseRequest(raw: string): { requestLine: string; headers: Array<{ name: string; value: string }> } {
  const lines = raw.split(/\r?\n/)
  const requestLine = lines[0] ?? ''
  const headers: Array<{ name: string; value: string }> = []
  for (const line of lines.slice(1)) {
    if (line === '') break
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    headers.push({ name: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() })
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
export function matchesFilter(fields: Array<string | number | null | undefined>, filter: string): boolean {
  const needle = filter.trim().toLowerCase()
  if (!needle) return true
  return fields.some((field) => String(field ?? '').toLowerCase().includes(needle))
}

const NETWORK_SIGNATURE = /network|c2|command|dropper|download/i

/** CAPE's network section (`report.network`), with each time relative to the run's start. */
export function capeNetwork(report: Record<string, unknown>, startedEpoch: number | null, sha: string): NetworkView {
  const network = record(report.network)
  const offset = (epoch: unknown) => {
    const value = num(epoch)
    return value === null || startedEpoch === null ? null : value - startedEpoch
  }
  const http = list(network.http).map((entry, i): HttpRow => {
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
    }
  })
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
  const dns = list(network.dns).map((entry, i): DnsRow => {
    const e = record(entry)
    const answers = list(e.answers).map((a) => text(record(a).data)).filter(Boolean)
    return {
      id: `dns-${i}`,
      offset: offsetLabel(offset(e.first_seen)),
      query: text(e.request),
      type: text(e.type) || '—',
      answers: answers.length ? answers.join(', ') : '—',
    }
  })
  const signatures = list(report.signatures).map((s) => record(s))
  const threatRows: ThreatRow[] = signatures
    .filter((s) => {
      const categories = list(s.categories).map((c) => text(c)).join(' ')
      return NETWORK_SIGNATURE.test(categories) || NETWORK_SIGNATURE.test(text(s.name))
    })
    .map((s, i) => ({
      id: `threat-${i}`,
      signature: text(s.name),
      severity: num(s.severity) ?? 0,
      description: text(s.description),
      categories: list(s.categories).map((c) => text(c)).join(', ') || '—',
    }))
  return {
    http,
    connections,
    dns,
    threats: threatRows,
    notes: {
      http: http.length === 0 ? ['No HTTP requests were recorded for this run.'] : [],
      connections: [
        'The flows are CAPE\'s TCP and UDP records. CAPE does not tie a flow to a process, so there is no PID or process column.',
      ],
      dns: dns.length === 0 ? ['No DNS requests were recorded for this run.'] : [],
      threats: [
        'Suricata alerts are not run on sandbox captures yet. The rows are CAPE\'s network signatures, which name no flow.',
      ],
    },
    pcaps: [],
    pcapNote: `CAPE's capture for ${sha.slice(0, 12)} stays on the sample host; it is not exported to the dashboard yet.`,
  }
}

/** The Linux sandbox's network record: connect() attempts, DNS queries, the PCAP downloads. */
export function linuxNetwork(run: SandboxRun, job: string): NetworkView {
  const attempts = run.network.attempts
  const connections: ConnectionRow[] = []
  attempts.forEach((line, i) => {
    if (!/connect\(/.test(line)) return
    const time = /^(\d{2}:\d{2}:\d{2}(?:\.\d+)?)/.exec(line)?.[1] ?? '—'
    const proto = /<(TCP|UDP)/.exec(line)?.[1] ?? '—'
    const port = /sin_port=htons\((\d+)\)/.exec(line)?.[1]
    const addr = /sin_addr=inet_addr\("([^"]+)"\)/.exec(line)?.[1] ?? '—'
    const result = /\)\s*=\s*(.+?)\s*$/.exec(line)?.[1] ?? '—'
    connections.push({ id: `attempt-${i}`, offset: time, proto, src: '—', sport: null, dst: addr, dport: port ? Number(port) : null, result })
  })
  const dns: DnsRow[] = run.dns.map((query, i) => ({ id: `dns-${i}`, offset: '—', query, type: '—', answers: '—' }))
  const pcaps = [
    { label: 'Host capture (PCAP)', href: apiHref(`/api/artifact/sandbox/${encodeURIComponent(job)}/${encodeURIComponent(`${job}.host.pcap`)}`) },
    { label: 'Guest capture (PCAP)', href: apiHref(`/api/artifact/sandbox/${encodeURIComponent(job)}/${encodeURIComponent(`${job}.guest.pcap`)}`) },
  ]
  return {
    http: [],
    connections,
    dns,
    threats: [],
    notes: {
      http: ['The Linux sandbox does not parse HTTP, so no HTTP requests are recorded for this run.'],
      connections: connections.length === 0 ? ['No connect() attempts were recorded for this run.'] : ['Each row is a connect() the sample made. The Linux sandbox records no PID for it.'],
      dns: dns.length === 0 ? ['No DNS queries were recorded for this run.'] : ['The Linux sandbox records the queried names only; answers and types are not recorded.'],
      threats: ['No network threat alerts: sandbox captures are not run through Suricata yet.'],
    },
    pcaps,
    pcapNote: '',
  }
}
