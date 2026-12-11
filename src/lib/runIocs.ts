// The run report's indicators of compromise (APIARY #4102, phase 2, slice 4):
// addresses, domains, URLs and hashes the run produced, each with where it came
// from. Pure. The same list feeds the IOC table, the text and JSON exports, the
// STIX and MISP exports, so they cannot disagree.

export type IocKind = 'ip' | 'domain' | 'url' | 'sha256' | 'md5' | 'sha1'
export type IocRow = {
  id: string
  kind: IocKind
  value: string
  source: string
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

const IPV4 =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const URL_RE = /^https?:\/\/\S+$/i
const DOMAIN = /^(?=.{1,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i
const SHA256 = /^[a-f0-9]{64}$/i
const MD5 = /^[a-f0-9]{32}$/i
const SHA1 = /^[a-f0-9]{40}$/i

/** Collects IOCs, keeps the first source for each kind and value, and drops empties. */
function collect(
  entries: Array<{ kind: IocKind; value: string; source: string }>,
): IocRow[] {
  const seen = new Map<string, IocRow>()
  for (const entry of entries) {
    if (!entry.value) continue
    const key = `${entry.kind}:${entry.value.toLowerCase()}`
    if (!seen.has(key))
      seen.set(key, {
        id: key,
        kind: entry.kind,
        value: entry.value,
        source: entry.source,
      })
  }
  return [...seen.values()]
}

/** A value's kind, from its shape: an address, a URL, a domain, or a hash. Null when none fits. */
export function classify(value: string): IocKind | null {
  if (IPV4.test(value)) return 'ip'
  if (URL_RE.test(value)) return 'url'
  if (SHA256.test(value)) return 'sha256'
  if (SHA1.test(value)) return 'sha1'
  if (MD5.test(value)) return 'md5'
  if (DOMAIN.test(value)) return 'domain'
  return null
}

/** CAPE's indicators: the sample's hashes, the hosts and domains, the flows' addresses, the HTTP URLs. */
export function capeIocs(
  report: Record<string, unknown>,
  sha256: string,
): IocRow[] {
  const network = record(report.network)
  const file = record(record(report.target).file)
  const entries: Array<{ kind: IocKind; value: string; source: string }> = []
  entries.push({
    kind: 'sha256',
    value: text(file.sha256) || sha256,
    source: 'target',
  })
  if (text(file.md5))
    entries.push({ kind: 'md5', value: text(file.md5), source: 'target' })
  if (text(file.sha1))
    entries.push({ kind: 'sha1', value: text(file.sha1), source: 'target' })
  for (const d of list(network.domains)) {
    const e = record(d)
    if (text(e.domain))
      entries.push({
        kind: 'domain',
        value: text(e.domain),
        source: 'CAPE domains',
      })
    if (text(e.ip))
      entries.push({ kind: 'ip', value: text(e.ip), source: 'CAPE domains' })
  }
  for (const h of list(network.hosts)) {
    const value = typeof h === 'string' ? h.trim() : text(record(h).ip)
    if (value)
      entries.push({
        kind: classify(value) ?? 'ip',
        value,
        source: 'CAPE hosts',
      })
  }
  for (const key of ['tcp', 'udp'] as const) {
    for (const flow of list(network[key])) {
      const dst = text(record(flow).dst)
      if (dst)
        entries.push({
          kind: 'ip',
          value: dst,
          source: `CAPE ${key.toUpperCase()} flows`,
        })
    }
  }
  for (const d of list(network.dns)) {
    const request = text(record(d).request)
    if (request)
      entries.push({ kind: 'domain', value: request, source: 'CAPE DNS' })
  }
  for (const h of list(network.http)) {
    const e = record(h)
    const uri = text(e.uri)
    if (URL_RE.test(uri))
      entries.push({ kind: 'url', value: uri, source: 'CAPE HTTP' })
    else if (text(e.host) && uri)
      entries.push({
        kind: 'url',
        value: `http://${text(e.host)}${uri}`,
        source: 'CAPE HTTP',
      })
  }
  return collect(entries)
}

/** The Linux sandbox's indicators: the dynamic lists first, then the static pass's, marked as such. */
export function linuxIocs(
  iocs: { dynamic: string[]; staticOnly: string[] },
  sha256: string,
): IocRow[] {
  const entries: Array<{ kind: IocKind; value: string; source: string }> = [
    { kind: 'sha256', value: sha256, source: 'sample' },
  ]
  for (const value of iocs.dynamic) {
    const kind = classify(value)
    if (kind) entries.push({ kind, value, source: 'runtime' })
  }
  for (const value of iocs.staticOnly) {
    const kind = classify(value)
    if (kind) entries.push({ kind, value, source: 'static pass' })
  }
  return collect(entries)
}

export const IOC_LABEL: Record<IocKind, string> = {
  ip: 'IP address',
  domain: 'Domain',
  url: 'URL',
  sha256: 'SHA-256',
  md5: 'MD5',
  sha1: 'SHA-1',
}
