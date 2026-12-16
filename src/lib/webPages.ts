/**
 * The dynamic web-page analysis of a URL run (APIARY#4338 addendum 2): the
 * sandbox host's `<job>.webpages.json` (sandbox/windows/orchestrate/webpage.py)
 * read defensively into the shape the pages show. Pure.
 */

type Raw = Record<string, unknown>
const str = (v: unknown, max = 100_000) =>
  typeof v === 'string' ? v.slice(0, max) : ''
const num = (v: unknown, d = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? v : d
const numOrNull = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v : null
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Raw =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {}

export type Severity = 'high' | 'medium' | 'low'
export type PageVerdict =
  | 'malicious'
  | 'suspicious'
  | 'no-threats'
  | 'unresolved'

export interface Detection {
  group: string
  name: string
  severity: Severity
  detail: string
}

export interface Certificate {
  sha256: string
  subject: string
  issuer: string
  cn: string
  issuerCn: string
  organization: string
  issuerOrganization: string
  sans: string[]
  notBefore: string
  notAfter: string
  serial: string
  signatureAlgorithm: string
  key: string
  selfSigned: boolean
}

export interface BodyRef {
  offset: number | null
  len: number
  size: number
  truncated: boolean
  sha256: string
}

export type WebRequest = {
  i: number
  t: number
  tEnd: number | null
  method: string
  url: string
  scheme: string
  host: string
  httpVersion: string
  status: number
  reason: string
  contentType: string
  serverIp: string
  serverPort: number
  sni: string
  tlsVersion: string
  alpn: string
  error: string
  country: string
  system: boolean
  pseudoHeaders: Array<[string, string]>
  requestHeaders: Array<[string, string]>
  responseHeaders: Array<[string, string]>
  requestBody: BodyRef
  responseBody: BodyRef
  responseRawSize: number
}

export interface DomDiff {
  t: number | null
  url: string
  title: string
  size: number
  changes: number
  addedElements: number
  removedElements: number
  diff: string
  cut: boolean
}

export interface Technology {
  name: string
  confidence: number
  version: string
  categories: string[]
  evidence: string[]
  website: string
}

export interface WebPage {
  id: string
  url: string
  title: string
  firstSeen: number | null
  verdict: PageVerdict
  detections: Detection[]
  urlParts: {
    scheme: string
    domain: string
    fqdn: string
    port: number | null
    path: string
    params: Array<[string, string]>
    fragment: string
  }
  status: number
  serverIp: string
  serverCountry: string
  tls: {
    serverName: string
    valid: boolean
    error: string
    chain: Certificate[]
    tlsVersion: string
    alpn: string
  } | null
  dns: Array<{ type: string; value: string; country: string }>
  stats: {
    requests: number
    http: number
    https: number
    uniqueDomains: number
    uniqueHosts: number
    hostingCountries: string[]
    scripts: number
    images: number
    links: number
    forms: number
    iframes: number
    totalBytes: number
    transferBytes: number
    uploadBytes: number
  }
  dom: {
    servedSize: number
    snapshots: number
    changes: number
    diffs: DomDiff[]
  }
  requests: number[]
  indicators: Array<{ kind: string; value: string }>
  screenshots: Array<{ index: number; at: string }>
  technologies: Technology[]
  redirects: string[]
  downloads: Array<{ url: string; contentType: string; size: number }>
}

export interface WebPages {
  job: string
  target: string
  browser: { browser: string; mode: string; finalUrl: string }
  pages: WebPage[]
  requests: WebRequest[]
  countries: Record<string, string>
  hasBodies: boolean
  sources: {
    gatewayFlows: boolean
    domSnapshots: number
    fingerprints: { name: string; licence: string; commit: string } | null
    countries: string
  }
  notes: string[]
}

const pairs = (v: unknown): Array<[string, string]> =>
  arr(v).flatMap((p) =>
    Array.isArray(p) && p.length >= 2
      ? [[str(p[0], 1024), str(p[1], 65536)] as [string, string]]
      : [],
  )

function bodyOf(v: unknown): BodyRef {
  const b = obj(v)
  return {
    offset: numOrNull(b.offset),
    len: num(b.len),
    size: num(b.size),
    truncated: b.truncated === true,
    sha256: str(b.sha256, 64),
  }
}

function certOf(v: unknown): Certificate {
  const c = obj(v)
  return {
    sha256: str(c.sha256, 64),
    subject: str(c.subject, 2048),
    issuer: str(c.issuer, 2048),
    cn: str(c.cn, 512),
    issuerCn: str(c.issuer_cn, 512),
    organization: str(c.organization, 512),
    issuerOrganization: str(c.issuer_organization, 512),
    sans: arr(c.sans)
      .map((x) => str(x, 512))
      .filter(Boolean),
    notBefore: str(c.not_before, 40),
    notAfter: str(c.not_after, 40),
    serial: str(c.serial, 128),
    signatureAlgorithm: str(c.signature_algorithm, 64),
    key: str(c.key, 64),
    selfSigned: c.self_signed === true,
  }
}

function requestOf(v: unknown): WebRequest {
  const r = obj(v)
  return {
    i: num(r.i, -1),
    t: num(r.ts_start),
    tEnd: numOrNull(r.ts_end),
    method: str(r.method, 16),
    url: str(r.url, 16384),
    scheme: str(r.scheme, 8),
    host: str(r.host, 253),
    httpVersion: str(r.http_version, 16),
    status: num(r.status),
    reason: str(r.reason, 256),
    contentType: str(r.content_type, 256),
    serverIp: str(r.server_ip, 64),
    serverPort: num(r.server_port),
    sni: str(r.sni, 253),
    tlsVersion: str(r.tls_version, 32),
    alpn: str(r.alpn, 32),
    error: str(r.error, 512),
    country: str(r.country, 2),
    system: r.system === true,
    pseudoHeaders: pairs(r.pseudo_headers),
    requestHeaders: pairs(r.request_headers),
    responseHeaders: pairs(r.response_headers),
    requestBody: bodyOf(r.request_body),
    responseBody: bodyOf(r.response_body),
    responseRawSize: num(r.response_raw_size),
  }
}

const SEVERITIES: Severity[] = ['high', 'medium', 'low']
const VERDICTS: PageVerdict[] = ['malicious', 'suspicious', 'no-threats']

function pageOf(v: unknown, index: number): WebPage {
  const p = obj(v)
  const parts = obj(p.url_parts)
  const stats = obj(p.stats)
  const dom = obj(p.dom)
  const tls = p.tls ? obj(p.tls) : null
  return {
    id: str(p.id, 16) || String(index + 1),
    url: str(p.url, 16384),
    title: str(p.title, 1024),
    firstSeen: numOrNull(p.first_seen),
    verdict: VERDICTS.includes(p.verdict as PageVerdict)
      ? (p.verdict as PageVerdict)
      : 'unresolved',
    detections: arr(p.detections).map((d) => {
      const x = obj(d)
      return {
        group: str(x.group, 64),
        name: str(x.name, 256),
        severity: SEVERITIES.includes(x.severity as Severity)
          ? (x.severity as Severity)
          : 'low',
        detail: str(x.detail, 1000),
      }
    }),
    urlParts: {
      scheme: str(parts.scheme, 16),
      domain: str(parts.domain, 253),
      fqdn: str(parts.fqdn, 253),
      port: numOrNull(parts.port),
      path: str(parts.path, 16384) || '/',
      params: pairs(parts.params),
      fragment: str(parts.fragment, 1024),
    },
    status: num(p.status),
    serverIp: str(p.server_ip, 64),
    serverCountry: str(p.server_country, 2),
    tls: tls
      ? {
          serverName: str(tls.server_name, 253),
          valid: tls.valid === true,
          error: str(tls.error, 512),
          chain: arr(tls.chain).map(certOf),
          tlsVersion: str(tls.tls_version, 32),
          alpn: str(tls.alpn, 32),
        }
      : null,
    dns: arr(p.dns).map((d) => {
      const x = obj(d)
      return {
        type: str(x.type, 8),
        value: str(x.value, 253),
        country: str(x.country, 2),
      }
    }),
    stats: {
      requests: num(stats.requests),
      http: num(stats.http),
      https: num(stats.https),
      uniqueDomains: num(stats.unique_domains),
      uniqueHosts: num(stats.unique_hosts),
      hostingCountries: arr(stats.hosting_countries)
        .map((c) => str(c, 2))
        .filter(Boolean),
      scripts: num(stats.scripts),
      images: num(stats.images),
      links: num(stats.links),
      forms: num(stats.forms),
      iframes: num(stats.iframes),
      totalBytes: num(stats.total_bytes),
      transferBytes: num(stats.transfer_bytes),
      uploadBytes: num(stats.upload_bytes),
    },
    dom: {
      servedSize: num(obj(dom.served).size),
      snapshots: num(dom.snapshots),
      changes: num(dom.changes),
      diffs: arr(dom.diffs).map((d) => {
        const x = obj(d)
        return {
          t: numOrNull(x.t),
          url: str(x.url, 16384),
          title: str(x.title, 1024),
          size: num(x.size),
          changes: num(x.changes),
          addedElements: num(x.added_elements),
          removedElements: num(x.removed_elements),
          diff: str(x.diff, 600_000),
          cut: x.cut === true,
        }
      }),
    },
    requests: arr(p.requests).filter((n): n is number => typeof n === 'number'),
    indicators: pairs(p.indicators).map(([kind, value]) => ({ kind, value })),
    screenshots: arr(p.screenshots).map((s) => ({
      index: num(obj(s).index),
      at: str(obj(s).at, 40),
    })),
    technologies: arr(p.technologies).map((t) => {
      const x = obj(t)
      return {
        name: str(x.name, 128),
        confidence: num(x.confidence),
        version: str(x.version, 64),
        categories: arr(x.categories).map((c) => str(c, 64)),
        evidence: arr(x.evidence).map((e) => str(e, 200)),
        website: str(x.website, 200),
      }
    }),
    redirects: arr(p.redirects).map((r) => str(r, 16384)),
    downloads: arr(p.downloads).map((d) => ({
      url: str(obj(d).url, 16384),
      contentType: str(obj(d).content_type, 256),
      size: num(obj(d).size),
    })),
  }
}

export function webPagesOf(raw: unknown): WebPages {
  const w = obj(raw)
  const browser = obj(w.browser)
  const sources = obj(w.sources)
  const fp = sources.fingerprints ? obj(sources.fingerprints) : null
  return {
    job: str(w.job, 128),
    target: str(w.target, 16384),
    browser: {
      browser: str(browser.browser, 32),
      mode: str(browser.mode, 32),
      finalUrl: str(browser.final_url, 16384),
    },
    pages: arr(w.pages).map(pageOf),
    requests: arr(w.requests).map(requestOf),
    countries: Object.fromEntries(
      Object.entries(obj(w.countries)).map(([k, v]) => [k, str(v, 2)]),
    ),
    hasBodies: Boolean(w.bodies),
    sources: {
      gatewayFlows: sources.gateway_flows === true,
      domSnapshots: num(sources.dom_snapshots),
      fingerprints: fp
        ? {
            name: str(fp.name, 128),
            licence: str(fp.licence, 32),
            commit: str(fp.commit, 64),
          }
        : null,
      countries: str(sources.countries, 128),
    },
    notes: arr(w.notes).map((n) => str(n, 500)),
  }
}

/** The domain-age colour: under 30 days red, under a year orange. */
export function ageColor(
  days: number | null,
): 'red' | 'orange' | 'green' | 'gray' {
  if (days === null) return 'gray'
  if (days < 30) return 'red'
  if (days < 365) return 'orange'
  return 'green'
}

export function ageText(days: number | null): string {
  if (days === null) return 'unknown'
  if (days < 1) return 'less than a day'
  if (days < 60) return `${days} days`
  if (days < 730) return `${Math.round(days / 30.4)} months`
  return `${Math.floor(days / 365.25)} years`
}

export const VERDICT_PILL: Record<
  PageVerdict,
  { label: string; color: 'red' | 'orange' | 'green' | 'gray' }
> = {
  malicious: { label: 'Malicious activity', color: 'red' },
  suspicious: { label: 'Suspicious activity', color: 'orange' },
  unresolved: { label: 'Assessment unavailable', color: 'gray' },
  'no-threats': { label: 'No threats detected', color: 'green' },
}

/** Whether a certificate is inside its validity window at `now` (ms). */
export function certCurrent(c: Certificate, now = Date.now()): boolean {
  const from = Date.parse(c.notBefore)
  const to = Date.parse(c.notAfter)
  return (
    Number.isFinite(from) && Number.isFinite(to) && from <= now && now <= to
  )
}
