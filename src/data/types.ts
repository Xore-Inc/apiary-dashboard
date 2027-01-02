import type { CaptureCollectorWire } from '#/data/contracts/operations'
import type { ObservedNetworkWire } from './contracts/sources'
import type { OtherSessionList } from './contracts/findings'
import type {
  RunAttemptWire,
  SandboxOverview,
  TelemetryWire,
} from './contracts/evidence'
import type { RunState } from './runState'
import type { FileDispositionsWire } from './contracts/operations'
// Domain types the UI renders, shaped after the canonical BFF responses. The
// adapters (./adapters) map the backend's wire shapes into them.

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info'

/** The application protocol a sensor recorded (`network.protocol`): ssh,
 * telnet, http, smb, modbus, s7comm, sip, dns, dicom, … as each sensor names it. */
export type Protocol = string

export type EventType =
  | 'connection'
  | 'login.failed'
  | 'login.success'
  | 'command.input'
  | 'file.download'
  | 'http.request'
  | 'ids.alert'
  /** A non-HTTP application request: ICS, SIP, DNS, DICOM, SMTP, IKE. Not the
   * fallback for an unrecognised live event: it claims a protocol the row does
   * not show. The live seam falls to `connection` instead. */
  | 'protocol.request'

/** One value in a sensor's own fields: JSON, as the sensor wrote it. */
export type FieldValue =
  | string
  | number
  | boolean
  | null
  | FieldValue[]
  | { [key: string]: FieldValue }
export type SensorFields = Record<string, FieldValue>

export type SensorStatus = 'online' | 'degraded' | 'offline'

export interface SessionUser {
  name: string
  email: string
  roles: string[]
  /** Opaque and stable per account: scopes what the browser keeps. */
  account?: string
}

export interface Sensor extends Record<string, unknown> {
  /** The sensor name events carry in `event.sensor`, e.g. `cowrie`, `conpot-s7-1200`. */
  id: string
  name: string
  /** The family, e.g. Cowrie, Conpot. */
  kind: string
  /** One phrase: what this sensor is and what it captures. */
  what: string
  /** Listening ports on the sensor host. */
  ports: Array<{ proto: 'tcp' | 'udp'; port: number }>
  /** The decoy identity it wears: a fictional organization, site and assets. */
  persona?: { id: string; organization: string; site: string; assets: string[] }
  protocols: Protocol[]
  location: string
  status: SensorStatus
  eventsLast24h: number
  lastSeen: string
}

/** What a recorded line means: the backend's sentences, each with the rule
 * that made it, the fields the rule read, and the part of the line it quotes
 * (UTF-16 code units, end exclusive). The quoted part is the decisive part of
 * a command, unless `whole_command` says that the sentence is about the
 * command as a whole: the offsets then only say which command. */
export interface LineReading {
  clauses: Array<{
    text: string
    rule: string
    fields: string[]
    start?: number
    end?: number
    whole_command?: boolean
  }>
}

export interface HoneypotEvent extends Record<string, unknown> {
  id: string
  timestamp: string
  sensor: string
  /** Absent on sensor-endpoint rows, which do not say which protocol they are. */
  protocol?: Protocol
  type: EventType
  /** Absent when the backend does not classify the row. Never defaulted to
   * `info`: that would claim "nothing known" as a classification. */
  severity?: Severity
  srcIp: string
  /** What the request itself claimed as its source (X-Forwarded-For), when
   * it disagrees with the address portbridge recorded for the connection.
   * The connection is the stronger evidence and is `srcIp`; a claim like
   * this is most likely forged, and is kept because hiding it would hide
   * the attempt. */
  srcIpClaimed?: string
  /** Absent when the row does not carry the source port. */
  srcPort?: number
  dstPort: number
  country?: string
  asn?: string
  sessionId?: string
  username?: string
  password?: string
  command?: string
  summary?: string
  /** What `summary` means, from a fixed rule in the backend; absent when no
   * rule covers the line. Its spans are offsets into `summary`. */
  reading?: LineReading
  /** The short one-line headline the page title uses (D3 #4035). */
  headline?: string
  /** The sensor's own event name: `cowrie.login.failed`, `handshake`, `NEW_CONNECTION`, … */
  eventName: string
  /** The sensor's own `honeypot.*` object, as that sensor writes it. */
  fields: SensorFields
  /** The decoy identity that was targeted (`honeypot.persona_id` and
   * friends); absent on sensors that wear none. */
  persona?: string
  site?: string
  asset?: string
  organization?: string
  /** The client fingerprint this event carries, and what kind it is
   * (HASSH, JA4, User-Agent, SSH client, client banner, SSH pubkey). */
  fingerprint?: string
  fingerprintKind?: string
  /** ATT&CK techniques the pipeline mapped this event to. */
  techniques: string[]
  /** The source network: organization, provider class, city. */
  org?: string
  provider?: ProviderClass
  city?: string
  /** What an HTTP request carried (php-code, path-traversal, …). */
  payloadClass?: string
  /** DNP3 control-function severity: an unconfirmed operate is critical. */
  icsSeverity?: 'critical' | 'high'
  /** The flow's Community ID (`network.community_id`), written by the flow
   * sensors in front of the honeypots; the sharpest pivot into packet and
   * IDS tools. Absent on events no flow sensor saw. */
  communityId?: string
}

/** How the source network is classified (`source.as.type`). */
export type ProviderClass =
  | 'network'
  | 'hosting'
  | 'cloud'
  | 'scanner'
  | 'blocklist:spamhaus'

export interface AttackSource extends Record<string, unknown> {
  ip: string
  country: string
  asn: string
  org: string
  events: number
  sessions: number
  firstSeen: string
  lastSeen: string
  riskScore: number
  tags: string[]
  provider: ProviderClass
  city: string
}

export interface Kpi {
  id: string
  label: string
  /** Null when the endpoint that fills this tile has no answer. */
  value: Unavailable<number>
  previous: Unavailable<number>
  /** Hourly values oldest → newest, for sparklines. */
  trend: number[]
  /** The window the figure covers, when it is not the page's own
   * "last 24h vs. previous 24h". */
  caption?: string
}

export interface TimeBucket extends Record<string, unknown> {
  /** ISO timestamp of the bucket start. */
  time: string
  total: number
  byProtocol: Record<Protocol, number>
}

/** One option of a payload filter: its value, its label, and how many payloads in the range it selects (#430). */
export interface FacetOption {
  value: string
  label: string
  count: number
}

/** A reason for which reported files do not count, and how many. */
export interface CaptureLeftOut {
  reason: string
  label: string
  files: number
}

/** One sensor's complete files within the chosen period. */
export interface CaptureCoverageRow extends Record<string, unknown> {
  sensor: string
  state: 'counted' | 'none' | 'none_counted' | 'not_observed'
  state_text: string
  complete: number
  exclusive: number
  shared: number
  reports: number
  last_file_at: string | null
  last_file_text: string
  left_out: CaptureLeftOut[]
  /** Set only where the inventory lists files under this sensor's name. */
  inventory_href: string | null
  observed: {
    hours: number
    of_hours: number
    whole_window: boolean
    text: string
  }
  overlaps: Array<{ sensor: string; files: number }>
  exclusive_files: Array<{
    sha256: string
    kind: string
    last_seen_at: string
    last_seen_text: string
  }>
}

/** Which sensors bring in complete files no other sensor does
 * (apiary-dashboard#730, GET /api/v1/source-health/capture-coverage): counted,
 * compared, ordered and worded by the backend. */
export interface CaptureCoverage {
  window: { days: number; hours: number; text: string }
  complete_answer: boolean
  note: string
  explanation: string
  fleet: {
    complete: number
    exclusive: number
    shared: number
    reported: number
    left_out: CaptureLeftOut[]
  }
  /** The sensors with files of their own, most first. */
  exclusive_by_sensor: CountRow[]
  sensors: CaptureCoverageRow[]
  not_covered: Array<{ sensor: string; label: string }>
  unattributed_reports: number
  unattributed_text: string
}

/** Which finished runs an account follows (APIARY#4705). Empty: any. */
export interface RunFilter {
  scope: string
  payload_sha256: string
  payload_kind: string
  analyzer_id: string
  outcome: string
  tag: string
}

export interface RunSubscription extends Record<string, unknown> {
  id: string
  name: string
  revision: number
  filter: RunFilter
  filter_text: string
  paused: boolean
  state: 'active' | 'paused' | 'limited' | 'delayed'
  state_label: string
  state_text: string
  since_text: string
  unread: number
  total: number
  unread_text: string
}

interface RunFilterChoice {
  value: string
  label: string
}

/** GET /api/v1/workbench/subscriptions: the caller's own, with what a filter
 * can be. */
export interface RunSubscriptions {
  subscriptions: RunSubscription[]
  unread: number
  unread_text: string
  empty_text: string
  options: {
    scopes: RunFilterChoice[]
    analyzers: RunFilterChoice[]
    outcomes: RunFilterChoice[]
    max: number
    kept_text: string
  }
}

/** What a filter would follow, before it is saved. */
export interface RunSubscriptionPreview {
  filter: RunFilter
  filter_text: string
  starts_text: string
  cadence_text: string
  today: number
  today_text: string
}

export interface RunUpdate extends Record<string, unknown> {
  id: string
  subscription_id: string
  subscription: string
  why: string
  older_filter: boolean
  run_id: string
  href: string
  target: string
  analyzers: string
  outcome: string
  outcome_text: string
  matched: string
  unread: boolean
}

/** One page of the caller's inbox, newest first. */
export interface RunUpdates {
  rows: RunUpdate[]
  pager: { page: number; pages: number; total: number; size: number }
  note: string
  empty_text: string
}

export interface CountRow extends Record<string, unknown> {
  id: string
  label: string
  count: number
}

/** A Monitor widget's data, or `null` when the backend cannot supply it: no
 * endpoint carries the figure yet (APIARY#3556 for the sessions count and a
 * true 24 h timeline), or the chart route the widget reads is missing. A
 * widget given `null` renders "not available from the backend yet", never an
 * empty list or a zero that reads like a measurement. An empty array is always
 * a real answer ("nothing in the window"). */
export type Unavailable<T> = T | null

/** One top attacker on the overview. `/api/v1/sources` ranks by events over
 * the last 10 days (not 24 h) and carries no ASN, org, risk score, tags,
 * provider or city, so none of those is here: a field the wire does not
 * supply is left out, not set to a placeholder. */
export interface OverviewSource extends Record<string, unknown> {
  ip: string
  /** Absent when the wire has no country for the address. */
  country?: string
  events: number
  firstSeen: string
  lastSeen: string
}

export interface OverviewData {
  generatedAt: string
  kpis: Kpi[]
  /** The 24 h protocol timeline (`hourly_by_protocol`, APIARY#3558);
   * unavailable on an older backend. */
  timeline: Unavailable<TimeBucket[]>
  /** The window's protocols, busiest first, from the same timeline. */
  topProtocols: Unavailable<Protocol[]>
  topSources: Unavailable<OverviewSource[]>
  topCountries: Unavailable<CountRow[]>
  /** Unavailable: the wire serves usernames and passwords only as `user / pass`
   * pairs (`top_creds`), and the credentials tab shows those. */
  topUsernames: Unavailable<CountRow[]>
  /** Unavailable: see `topUsernames`. */
  topPasswords: Unavailable<CountRow[]>
  recentEvents: Unavailable<HoneypotEvent[]>
  sensors: Unavailable<SensorSummary[]>
}

// ---- Monitor: ML anomalies -------------------------------------------------

export const DISPOSITIONS = [
  'false_positive',
  'true_positive',
  'benign_known',
] as const
export type Disposition = (typeof DISPOSITIONS)[number]
export type AnomalyStatus = 'open' | 'acknowledged' | Disposition

export interface MlAnomaly extends Record<string, unknown> {
  id: string
  timestamp: string
  severity: Severity
  compositeScore: number
  modelScores: { isolationForest: number; lstmAe: number; hbos: number }
  srcIp?: string
  country?: string
  explanation: string
  sourceEventId: string
  sourceIndex: string
  eventType: string
  dstPort: number
  proto: string
  sensor: string
  status: AnomalyStatus
  dispositionReason?: string
  /** Anomalies from the same address in the same second, folded into this row. */
  folded: number
  thresholdAtScoring: number
  modelState?: string
}

export interface ModelHealth extends Record<string, unknown> {
  model: string
  timestamp: string
  accepted: boolean
  reason: string
  anomalyRateNew: number
  anomalyRatePrevious: number
  trainSamples: number
}

export interface ScorePoint extends Record<string, unknown> {
  time: string
  isolationForest: number
  lstmAe: number
  hbos: number
}

export interface MlAnomaliesData {
  anomalies: MlAnomaly[]
  /** Every anomaly in the last 24 h (a windowed store count). */
  total24h: Unavailable<number>
  openBacklog: number
  /** The three breakdowns below are counted over the window's rows. When
   * `breakdownRows` is set, that is the latest N of `total24h`, not all of it. */
  bySeverity: Unavailable<CountRow[]>
  topSources: Unavailable<CountRow[]>
  eventTypes: Unavailable<string[]>
  breakdownRows?: number
  scoreTimeline: ScorePoint[]
  modelHealth: ModelHealth[]
}

// ---- Monitor: LLM analysis -------------------------------------------------

export type LlmDocType = 'session' | 'payload' | 'report'

export interface LlmAnalysis extends Record<string, unknown> {
  id: string
  timestamp: string
  docType: LlmDocType
  severity: Severity
  confidence?: 'low' | 'medium' | 'high'
  intent: string
  summary: string
  sessionId?: string
  payloadSha256?: string
  srcIp?: string
  model: string
  behaviors: string[]
  error?: string
}

export interface SemanticHit extends Record<string, unknown> {
  id: string
  /** Absent for a viewer, whose hits the backend does not rank by number. */
  score?: number
  severity: Severity
  summary: string
  sessionId?: string
}

export type SemanticSearchResult =
  | { available: true; hits: SemanticHit[] }
  | { available: false; reason: string }

// ---- Monitor: agent campaigns ----------------------------------------------

export interface DecodeStep {
  transform: string
  inputSha256: string
  outputSha256: string
  outputLen: number
}

export interface MatchedRule {
  rule: string
  reason: string
  trustBoundary: string
  decodeChain: DecodeStep[]
}

export interface CampaignEvent {
  eventId: string
  sourceIndex: string
  timestamp: string
  matchedRules: MatchedRule[]
}

export interface AgentCampaign extends Record<string, unknown> {
  id: string
  timestamp: string
  start: string
  end: string
  severity: Severity
  categories: string[]
  identifiers: string[]
  eventCount: number
  events: CampaignEvent[]
}

// ---- Monitor: auth-failure events ------------------------------------------

export interface AuthFailure extends Record<string, unknown> {
  id: string
  timestamp: string
  type: string
  ip?: string
  error: string
  username?: string
  clientId: string
  realm: string
  redirectUri?: string
  userId?: string
}

export interface AuthEventsData {
  events: AuthFailure[]
  /** Every failure in the last 24 h (a windowed store count). */
  failed24h: Unavailable<number>
  /** Counted over the window's rows. When `breakdownRows` is set, over the
   * latest N of `failed24h`, not all of it. */
  byClient: Unavailable<CountRow[]>
  topSources: Unavailable<CountRow[]>
  breakdownRows?: number
}

// ---- Investigate -----------------------------------------------------------

export type EventKind =
  | 'connection'
  | 'login'
  | 'login-success'
  | 'command'
  | 'download'
  | 'http'
  | 'protocol'
  | 'alert'

/** Each filter is a comma list (?sensor=a,b) and matches any of its values. */
export interface EventFilters {
  /** Decoy pivots: which persona, site or asset was targeted. */
  persona?: string
  site?: string
  asset?: string
  /** Source pivots. */
  fingerprint?: string
  org?: string
  provider?: string
  city?: string
  ip?: string
  sensor?: string
  country?: string
  proto?: string
  port?: string | number
  kind?: string
  /** An account name (the login's username), exact (#palette). */
  username?: string
  /** An exact command text. */
  command?: string
  /** An HTTP request path, exact. */
  path?: string
  /** An IDS alert signature, exact. */
  signature?: string
  /** How a printer request ended, as the backend classes it. */
  outcome?: string
  /** Relative window such as `1h`, `6h`, `24h`. */
  since?: string
}

/** One page of a list the backend filters and pages: the rows, where they
 * start, and how many match in all (the real API's `{ total, offset, rows }`). */
export interface Paged<T> {
  rows: T[]
  total: number
  /** How many of `total` a page can reach, where the backend says so. */
  pageable?: number
  offset: number
}

/** A paged list, and how many of all its entries carry each value of the
 * store's counted field (the backend counts them, whatever is chosen). */
export interface CountedPage<T> extends Paged<T> {
  counts: Array<{ key: string; count: number }>
}

/** The open alerts of a window as counted at `asOf`: what a confirmed
 * "acknowledge all" takes, and nothing that arrived later. */
export interface OpenAlertCount {
  matching: number
  asOf: string
}

/** Which page to fetch. Without a limit, every matching row (exports). */
export interface PageRequest {
  offset?: number
  limit?: number
}

/** The vocabularies the event filters offer when the counted facets are not served. */
export interface FilterValues {
  sensors: string[]
  countries: string[]
  protos: Protocol[]
  ports: number[]
}

export type EventsPage = Paged<HoneypotEvent>

export interface SourceProfile extends Record<string, unknown> {
  ip: string
  country: string
  org: string
  events: number
  logins: number
  sessions: number
  sensors: string[]
  first: string
  last: string
  /** What the upstream feeds and lookup services say about the address (#4339). */
  rep?: RepBadge
}

/** GET /api/v1/attackers/page (#578): one page of attacker identities,
 * busiest first, every value written out by the backend. */
export interface AttackersPageQuery {
  page?: number
  size?: number
  tz?: string
}

export interface AttackerRow extends Record<string, unknown> {
  id: string
  id_short: string
  ip_count: number
  ip_count_display: string
  events: number
  events_display: string
  sensors: string[]
  sensors_shown: string[]
  sensors_more: string | null
  last: string
  last_display: string
  verdict: boolean
  scan: 'horizontal' | 'vertical' | null
}

export interface AttackersPage {
  rows: AttackerRow[]
  page: number
  pages: number
  size: number
  total: number
  /** What a pager may reach (Elasticsearch's 10,000-row window). */
  pageable: number
  offset: number
  total_text: string
  merged: number
  merged_text: string
  range_text: string
  capped_text: string | null
}

/** GET /api/v1/overview/page (#578): one region of the overview's live
 * view, composed, filtered and written out by the backend. */
export type OverviewPart =
  | 'head'
  | 'activity'
  | 'origins'
  | 'vectors'
  | 'description'

export interface OverviewPageQuery {
  part: OverviewPart
  tz?: string
  since?: string
  from?: string
  to?: string
  /** activity and vectors: absent is every offered sensor, '' none, else a comma list. */
  sensors?: string
}

/** One KPI tile, written out. `value` null: its read did not answer. */
export interface OverviewTile {
  id: string
  label: string
  href: string
  value: number | null
  value_display: string | null
  aria_label: string | null
  change: { direction: 'up' | 'down' | 'flat'; text: string } | null
  caption: string | null
  trend: number[]
}

export interface OverviewEventRow extends Record<string, unknown> {
  id: string
  time: string
  time_display: string
  severity: Severity | null
  sensor: string
  src_ip: string | null
  country_display: string
  port_display: string
  summary_display: string
}

export interface OverviewHead {
  description: string
  windowed_note: string | null
  tiles: OverviewTile[]
  timeline: TimeBucket[] | null
  recent: OverviewEventRow[] | null
  zone: string
}

export interface OverviewActivity {
  rows: HeatmapRow[] | null
  offered: string[]
  selected: string[]
  /** The picker's options in the offered order, each with its 24-hour total. */
  options: Array<{ value: string; count: number }>
  start: string | null
  empty_text: string | null
}

export interface OverviewOrigins {
  points: MapPoint[] | null
}

export interface OverviewVectorSplit extends Record<string, unknown> {
  id: string
  sensor: string
  count: number
  count_display: string
  share_display: string
  href: string
}

export interface OverviewVectorRow extends Record<string, unknown> {
  id: string
  label: string
  count: number
  count_display: string
  href: string
  contributors_display: string
  by_sensor: OverviewVectorSplit[]
}

export interface OverviewVectors {
  /** null: the sensor catalog did not answer. */
  sensors: string[] | null
  selected: string[]
  vectors: {
    total: number
    summary_text: string
    of: string
    ports: OverviewVectorRow[]
    protocols: OverviewVectorRow[]
  } | null
  empty_text?: string | null
}

export interface OverviewPageAnswer {
  /** The page's subtitle alone, for the views without the head's tiles (APIARY#4679). */
  description: { description: string }
  head: OverviewHead
  activity: OverviewActivity
  origins: OverviewOrigins
  vectors: OverviewVectors
}

/** GET /api/v1/payloads/page (#578): the captured payloads list, filtered,
 * totalled and paged by the backend, every value written out there. */
export interface PayloadsPageQuery {
  page?: number
  size?: number
  tz?: string
  since?: string
  from?: string
  to?: string
  /** Comma lists, as the URL carries them. */
  kind?: string
  platform?: string
  source?: string
}

export interface PayloadRow extends Record<string, unknown> {
  hash: string
  hash_short: string
  href: string
  kind: string
  platform: string
  size: number
  size_display: string
  sources: string[]
  sources_display: string
  copies: number
  captured_at: string
  captured_display: string
}

export interface PayloadsListPage {
  rows: PayloadRow[]
  page: number
  pages: number
  size: number
  total: number
  pageable: number
  offset: number
  summary_text: string
  kinds: FacetOption[]
  platforms: FacetOption[]
  sources: FacetOption[]
}

/** GET /api/v1/sources/page (#578): the attack sources list, filtered,
 * totalled and paged by the backend. */
export interface SourcesPageQuery {
  q?: string
  page?: number
  size?: number
  tz?: string
}

export interface SourceRow extends Record<string, unknown> {
  ip: string
  href: string
  country: string
  org: string
  events: number
  events_display: string
  logins: number
  logins_display: string
  sessions: number
  sessions_display: string
  sensors: string[]
  sensors_display: string
  first: string
  last: string
  last_display: string
  rep?: RepBadge | null
}

export interface SourcesListPage {
  rows: SourceRow[]
  page: number
  pages: number
  size: number
  total: number
  offset: number
  range_text: string
  filters: { q: string }
  stats: {
    unique: number
    unique_display: string
    countries: number | null
    countries_display: string
    sessions: number
    sessions_display: string
    logins: number
    logins_display: string
  }
  listed_note: string | null
  empty_text: string
}

/** `current`, `stale` (the last there was; the caption says how old) or
 * `unavailable`. */
export type GeographyState = 'current' | 'stale' | 'unavailable'

/** GET /api/v1/sources/geography (APIARY#4684, #717): where the sources are,
 * apart from the list's filter and page. The map and the country totals have
 * windows of their own; every text is the backend's, and a count that was not
 * taken is null. */
export interface SourcesGeography {
  map: {
    state: GeographyState
    /** The event explorer's `range` for the map's window. */
    events_range?: string
    points: MapPoint[]
    coverage: {
      eligible_events: number
      placed_events: number
      country_only_events: number
      unknown_events: number
      omitted_events: number
      places: number
      omitted_places: number
    } | null
    caption: string
    coverage_text: string
    empty_text: string
  }
  countries: {
    state: GeographyState
    total: number | null
    rows: Array<{
      country: string
      events: number
      events_display: string
      href: string
    }>
    caption: string
    coverage_text: string
    empty_text: string
  }
}

export interface MapPoint {
  country: string
  lat: number
  lon: number
  events: number
  /** Distinct source addresses from this country, when known. */
  ips?: number
}

export interface NetworkCampaign extends Record<string, unknown> {
  cidr: string
  score: number
  events: number
  uniqueIps: number
  sensors: string[]
  ports: number[]
  creds: number
  payloads: number
  alerts: number
  providers: string[]
  asns: string[]
  fingerprints: number
  explanation: string
  sequence: string[]
  scan?: 'horizontal' | 'vertical'
  dstIpsTouched: number
  portsTouched: number
  first: string
  last: string
}

export interface CredEdge extends Record<string, unknown> {
  id: string
  user: string
  pass: string
  uniqueIps: number
  sensors: string[]
  events: number
  last: string
}

export type ClusterKind =
  | 'fingerprint'
  | 'payload'
  | 'asn'
  | 'provider'
  | 'credential'

export interface InfraCluster extends Record<string, unknown> {
  id: string
  kind: ClusterKind
  value: string
  sources: number
  events: number
  sensors: string[]
}

export interface AttackerEntity extends Record<string, unknown> {
  id: string
  ips: string[]
  fingerprints: string[]
  payloads: string[]
  credentials: string[]
  sensors: string[]
  events: number
  first: string
  last: string
  updated: string
  verdicts: string[]
  techniques: string[]
  scan?: 'horizontal' | 'vertical'
  destIps: number
  portsTouched: number
  /** The full counts of the four indicator lists. An identity document carries
   * only a preview of each list; the rest is paged through
   * `getIdentityIndicators`. Absent on entities that carry their full lists. */
  indicatorCounts?: Record<IndicatorKind, number>
}

/** The four indicator lists of an attacker identity. */
export type IndicatorKind =
  | 'fingerprints'
  | 'payloads'
  | 'credentials'
  | 'sensors'

/** One page of an identity's indicator list, after the search filter. */
export interface IdentityIndicatorPage {
  total: number
  offset: number
  limit: number
  rows: string[]
}

export interface KillChainData {
  flow: {
    nodes: Array<{ name: string }>
    links: Array<{ source: number; target: number; value: number }>
  }
  timeline: Array<{ cidr: string; first: string; last: string; events: number }>
  coverage: Array<{
    tactic: string
    technique: string
    name: string
    events: number
    /** APIARY#3478: how many of them came from sessions that only read the
     * system; null while the window has not been counted. */
    lower_confidence?: number | null
    /** The same in words; empty when there is nothing to say. */
    note?: string
  }>
  tactics: string[]
  /** What the lower-confidence numbers cover, in the backend's words. */
  coverage_note?: string
  /** APIARY#3478: shell sessions that only read, against the rest. */
  session_classes?: SessionClassCounts | null
}

export interface SessionClassCounts {
  note: string
  sessions: number
  rows: Array<{
    class: string
    label: string
    reason: string
    sessions: number
    share: string
  }>
}

/** APIARY#3478: what one shell session did, with the reason. */
export interface SessionClass {
  class: string
  label: string
  reason: string
  confidence_note: string
}

export interface SensorSummary {
  sensor: string
  events: number
}

export interface SensorMeasure {
  label: string
  value: number
  /** How `value` reads: a `duration` is in milliseconds, `bytes` and `count`
   * as they are. Absent: a plain count. */
  unit?: 'count' | 'bytes' | 'duration'
  /** The headline beside the value, in words: "busiest source: 12 from
   * 198.51.100.7", "largest single value 3 m 6 s". */
  peak: string
  /** The page with the events the value counts. */
  link?: string
}

/** How to read one sensor's own fields: a column per field that matters,
 * and the artefact worth running the sensor for. */
export interface SensorReading {
  what: string
  /** What the event page calls the recorded name, where it is not a login's. */
  nameLabel?: string
  columns: Array<{
    header: string
    field: string | string[]
    mono?: boolean
    badge?: 'danger' | 'warning' | 'success' | 'muted' | 'info'
  }>
  artefacts: Array<{ label: string; field: string | string[] }>
}

/** One sensor's page (apiary-dashboard#578): its detail, its feed row and
 * its exposure as the backend found them, and every sensor's name for the
 * switcher. */
export interface SensorPage {
  detail: SensorDetail
  sensors: string[]
  feed?: SensorFeed
  exposure?: TopologySensor
}

export interface SensorDetail {
  sensor: Sensor
  uniqueSources: number
  firstSeen: string
  timeline: TimeBucket[]
  /** The span `timeline` and the sensor's event count cover, as the wire
   * names it ("7 d", "24 h"). Absent: 24 hours. */
  window?: string
  /** The quantities this sensor type exists to produce. */
  measures: SensorMeasure[]
  topSources: CountRow[]
  topCountries: CountRow[]
  /** This sensor type's own leaderboards. */
  topLists: Array<{ label: string; rows: CountRow[] }>
  /** Labels of the leaderboards this answer leaves to administrators. */
  adminOnlyLists?: string[]
  byType: CountRow[]
  /** How to read this sensor's own fields. */
  reading: SensorReading
}

export interface Recording extends Record<string, unknown> {
  id: string
  when: string
  srcIp?: string
  country?: string
  session: string
  shasum: string
  sizeBytes: number
  durationMs: number
  /** The two written out by the backend (`4.0 KB`, `5 m 3 s`). */
  sizeDisplay: string
  durationDisplay: string
}

export interface Replay {
  shasum: string
  frames: number
  durationSeconds: number
  transcript: string
  /** The raw Cowrie ttylog, base64: the timed frames the xterm player plays.
   * Absent: the player steps through the transcript instead. */
  ttylog?: string
}

// ---- Operations ------------------------------------------------------------

export interface AlertRecord {
  key: string
  kind: string
  message: string
  /** Absent on an alert written before alerts stored one (APIARY#5328). */
  severity?: Severity
  count: number
  firstSeen: string
  lastSeen: string
  lastNotified?: string
  acknowledged: boolean
  acknowledgedBy?: string
  link?: string
}

/** One page of the alert list: its groups (one per alert), the total in the window, and the cursor of the next page. */
/** Alerts by state, as the backend counts them. */
export interface AlertCounts {
  all: number
  new: number
  acknowledged: number
}

/** The alerts a list keeps: those still open, or the acknowledged ones. */
export type AlertState = 'new' | 'acknowledged'

/** The alerts of one review state (APIARY#4709); `mine` is what the reader
 * holds. */
export type AlertReviewFilter = 'unassigned' | 'in_review' | 'resolved' | 'mine'

export const ALERT_REVIEW_FILTERS: {
  value: AlertReviewFilter
  label: string
}[] = [
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'in_review', label: 'In review' },
  { value: 'mine', label: 'Held by me' },
  { value: 'resolved', label: 'Resolved' },
]

export interface AlertPageData {
  groups: AlertGroup[]
  /** How many alerts the window, state and text leave. */
  total: number
  next: string | null
  /** Over the whole window, whatever the filters; on the first page only,
   * and missing from a backend that does not count. */
  counts: AlertCounts | null
  /** The same over the alerts the text finds. */
  matching: AlertCounts | null
  /** How long unassigned alerts of each severity have waited, over the whole
   * window; on the first page only. */
  waiting: { severity: string; count: number; oldest: string | null }[]
  /** Alerts by review state over the window; null without the first page. */
  reviewCounts: Record<AlertReviewFilter, number> | null
}

/** Same-rule alerts folded into one row (hashes/IPs blanked in the message). */
export interface AlertGroup extends Record<string, unknown> {
  id: string
  kind: string
  message: string
  severity?: Severity
  /** What the alert is about, in the backend's words; absent on an alert
   * written before APIARY#5328, which has only its `message`. */
  title?: string
  reason?: string
  severityFrom?: string
  /** Events behind it, with what was counted; null when nothing was. */
  eventCount?: number | null
  eventCountOf?: string
  sensors?: string[]
  sources?: string[]
  sessions?: string[]
  /** Where its review stands, and for an administrator who holds it. */
  review?: { state: string; label: string; occurrence: number; owner?: string }
  /** A maintenance window keeps it from being sent (APIARY#4707). */
  isHeld?: boolean
  count: number
  firstSeen: string
  lastSeen: string
  acknowledged: boolean
  members: AlertRecord[]
}

export type FeedState = 'fresh' | 'delayed' | 'stale' | 'silent'

export interface SensorFeed extends Record<string, unknown> {
  sensor: string
  state: FeedState
  documents: number
  lastSeen: string
}

/** One sensor's last 24 hours of payload capture (#4126). */
export type PayloadCapture = {
  sensor: string
  seen24h: number
  captured24h: number
  truncated24h: number
  seenNotCaptured: number
  /** gap: downloads seen but not captured; ok; idle: nothing seen. */
  state: 'gap' | 'ok' | 'idle'
}

export interface SourceHealth {
  clusterStatus: 'green' | 'yellow' | 'red'
  indexedDocuments: number
  feeds: SensorFeed[]
  ingest: {
    state: FeedState
    lastIngest: string
    ageSeconds: number
    recentDeadLetters: number
  }
  yara: {
    enabled: boolean
    lastScan: string
    rulesSha256: string
    samples: number
    matched: number
    errors: number
  }
  runtime: { uptimeSeconds: number; rssBytes: number; vmBytes: number }
  pipeline: {
    state: 'running' | 'degraded' | 'stopped'
    acked: number
    failed: number
    dropped: number
    active: number
    decodeFailures: number
  }
  deadLetters: number
  /** Events in the last 24 h that arrived over the WireGuard tunnel with no
   * recoverable client address: in every total, attributed to no source. */
  unattributed24h: number
  payloadCapture: PayloadCapture[]
  /** What became of the files the proxy sensor saw in 24 h; null when unread. */
  fileDispositions: FileDispositionsWire | null
  /** Events in the last 24 h with no source address because the fleet itself
   * produced them (our VPS and homeserver, health checks, operator UIs):
   * not attacker traffic, counted apart from `unattributed24h` (APIARY#3573);
   * 0 when none or unknown. */
  fleetInternal24h: number
  /** APIARY#4654, as the backend computed it. Absent on an older backend. */
  capture?: {
    window_seconds: number
    loss_threshold: number
    collectors: CaptureCollectorWire[]
  }
  /** Workbench runs whose open steps are past their limit: the reconcile
   * sweep is not finishing them. `checked` is false when the runs index could
   * not be read. */
  workbench: {
    coverage?: 'complete' | 'partial' | 'unavailable' | 'stale'
    inspected?: number
    observedAt?: string
    checked: boolean
    stuckRuns: number
    stuckChildren: number
    oldestStuckMinutes: number
  }
  /** The shared GPU queue: Ghidra jobs waiting for the GPU. `stalled` counts those waiting over an hour. */
  gpuQueue: {
    checked: boolean
    queued: number
    stalled: number
    oldestQueuedMinutes: number
  }
  /** Host isolation of each detonation bridge (APIARY#4047). An alert means
   * the host dropped sandbox packets that should never have reached it; the
   * analyzer stays unavailable until an operator resets it. `checked` is
   * false when the readiness probe has never reported. */
  sandboxIsolation: {
    checked: boolean
    stale: boolean
    probedAt: string
    bridges: SandboxBridgeIsolation[]
  }
}

export interface SandboxBridgeIsolation {
  bridge: string
  route: string
  verified: boolean
  alert: boolean
  reason: string
  failures: string[]
  inputDrops: number
  forwardDrops: number
}

export interface TopologySensor extends Record<string, unknown> {
  sensor: string
  ingress: Array<'portbridge' | 'traefik' | 'tunnel-only' | 'direct' | 'proxy'>
  hostnames: string[]
  ports: Array<{ proto: 'tcp' | 'udp'; public: number; host: number }>
  rawIndex: string
  feed: FeedState
}

export type ContainerState = 'running' | 'restarting' | 'exited' | 'unknown'

export interface Topology {
  flow: {
    nodes: Array<{ name: string }>
    links: Array<{ source: number; target: number; value: number }>
  }
  sensors: TopologySensor[]
  /** `unknown`: outside the services adapter's allowlist, so no live state
   * is reported. `exitCode` on an exited container. */
  stacks: Array<{
    stack: string
    containers: Array<{
      name: string
      state: ContainerState
      exitCode?: number
    }>
  }>
}

// ---- Reports ---------------------------------------------------------------

export type ReportFrequency = 'daily' | 'weekly' | 'monthly'

export interface ReportDefinition extends Record<string, unknown> {
  id: string
  name: string
  template: string
  theme: 'dark' | 'light'
  elements: string[]
  /** Each filter matches any of its values; an empty list means no filter. */
  scope: {
    window: string
    ip: string[]
    sensor: string[]
    port: string[]
    signature: string[]
  }
  branding: {
    title: string
    author: string
    headerLeft: string
    headerRight: string
    footerLeft: string
    classification: string
  }
  /** When it runs by itself, and (kept by the scheduler) when it last ran
   * and runs next. */
  schedule: {
    frequency: ReportFrequency
    hour: number
    minute: number
    weekday: number
    monthDay: number
    lastRunAt?: string
    nextRunAt?: string
  } | null
  /** At most this many rows in each table of the appendix. */
  appendixLimit: number
  created: string
}

export interface ReportTemplate {
  id: string
  name: string
  description: string
  elements: string[]
}

export interface GeneratedReport extends Record<string, unknown> {
  id: string
  title: string
  template: string
  origin: 'manual' | 'schedule'
  createdAt: string
  sizeBytes: number
  definitionId: string
}

/** A row of the report history, with its labels in words. */
export interface ReportHistoryRow extends GeneratedReport {
  templateName: string
  /** The definition it came from, "deleted definition" or "one-off". */
  source: string
}

/** What the report history page asks for: comma lists, unset for any. */
export type ReportHistoryFilters = { origin?: string; template?: string }

/** The report history (GET /api/v1/reports/history): the whole of it, since
 * the store keeps only the newest `kept` reports. */
export interface ReportHistory {
  rows: ReportHistoryRow[]
  matched: number
  total: number
  kept: number
  origins: FacetValue[]
  templates: FacetValue[]
}

/** One value a filter can take, with how many events carry it. */
export interface FacetValue {
  value: string
  label?: string
  count: number
}

/** Every value each filter can take, for pickers that show them all. */
export interface FacetCoverage {
  available: boolean
  upstream_omitted: boolean | null
  clipped: boolean
  partial: boolean | null
  count_error_upper_bound: number | null
}

export interface Facets {
  coverage?: Record<string, FacetCoverage>
  sensors: FacetValue[]
  sources: FacetValue[]
  countries: FacetValue[]
  protocols: FacetValue[]
  ports: FacetValue[]
  signatures: FacetValue[]
  kinds: FacetValue[]
  personas: FacetValue[]
  providers: FacetValue[]
  cities: FacetValue[]
}

/** The scope fields a report preview names as matching nothing
 * (reports_data.rs `PreviewEmptyFilter`). */
export type PreviewFilterField =
  | 'window'
  | 'ip'
  | 'network'
  | 'sensor'
  | 'port'
  | 'signature'
  | 'country'
  | 'asn'
  | 'type'
  | 'session'
  | 'text'

/** What a draft definition would cover, checked before rendering. */
export interface ReportPreview {
  events: number
  sources: number
  sensors: number
  sessions: number
  /** Rows each selected section would carry, and its approximate pages. */
  sections: Array<{
    id: string
    label: string
    rows: number
    pages: number
    /** Column headings and the first rows as the document will print them. */
    columns: [string, string]
    sample: Array<[string, string]>
  }>
  pages: number
  /** The period the scope window covers, as ISO timestamps. */
  period: { from: string; to: string }
  /** The scope filter that matched nothing, when one did. */
  emptyFilter?: { field: PreviewFilterField; message: string }
}

export interface ReportsData {
  templates: ReportTemplate[]
  elements: Array<{ id: string; label: string; description: string }>
  definitions: ReportDefinition[]
  generated: GeneratedReport[]
}

// ---- Tools -----------------------------------------------------------------

export interface CanaryToken extends Record<string, unknown> {
  id: string
  type: string
  memo: string
  url: string
  hostname: string
  createdAt: string
  createdBy: string
  artifact?: string
  /** "unknown", "removed" or "<n> confirmed", as the backend words it
   * (APIARY#4474). */
  placement?: string
  /** Empty while in service; else what became of retiring it (APIARY#4475). */
  retirement?: string
}

/** One place a token was put, confirmed or recorded (APIARY#4474). */
export interface CanaryPlacement extends Record<string, unknown> {
  id: string
  category: string
  label: string
  team: string
  /** "confirmed by <account>", or that the decoy file writer wrote it. */
  evidence: string
  confirmedAt: string
  removedAt: string
  removedBy: string
  removedWhy: string
  /** Kind, team and evidence as one line. */
  about: string
  /** Set on the list of all current places. */
  tokenId?: string
  memo?: string
}

/** GET /api/v1/canarytokens/{id}: one token with its places, retirement and
 * firings, handed on as the backend words it (APIARY#4474, #4475). */
export interface CanaryDetail {
  token: CanaryToken
  placements: CanaryPlacement[]
  retirement: null | {
    state: string
    /** The state with what is known about it. */
    headline: string
    /** Who asked, and why. */
    about: string
    requestedAt: string
    reason: string
    retiredAt: string
    attempts: { by: string; at: string; reason: string }[]
  }
  /** What the backend offers for this token now. */
  actions: {
    place: boolean
    retire: boolean
    download: boolean
    /** A retirement was asked for and is not confirmed. */
    recheck: boolean
    /** Retired: a successor may name it. */
    replace: boolean
  }
  categories: { value: string; label: string }[]
  replaces: string
  replacedBy: string[]
  firings: {
    total: number
    rows: (CanaryTrigger & { about: string; hasEvent: boolean })[]
  }
}

export interface CanaryTrigger extends Record<string, unknown> {
  id: string
  tokenId: string
  memo: string
  type: string
  triggeredAt: string
  srcIp: string
  userAgent: string
  location: string
}

export interface CanaryTokenType {
  type: string
  label: string
  description: string
  /** Minting it needs a file from the operator (the custom web image). */
  requiresUpload: boolean
  /** The document can carry a line of the operator's text, to look lived-in. */
  supportsSnippet: boolean
}

export interface BaitCredential extends Record<string, unknown> {
  id: string
  path: string
  target: string
  username: string
  password: string
  memo: string
  template: string
  linkedTokenId?: string
  createdAt: string
  createdBy: string
  rotatedAt?: string
  rotatedBy?: string
}

// ---- Evidence --------------------------------------------------------------

export interface CapturedPayload extends Record<string, unknown> {
  hash: string
  sources: string[]
  kind: string
  platform: string
  mime: string
  sizeBytes: number
  copies: number
  dynamic: boolean
  preview: string
  capturedAt: string
  verdict?: { label: 'malicious' | 'suspicious' | 'clean'; family?: string }
}

export type AnalyzerTab =
  | 'workbench'
  | 'static'
  | 'yara'
  | 'sandbox'
  | 'ghidra'
  | 'cape'
  | 'revdeck'
  | 'github'

export interface AnalysisResult extends Record<string, unknown> {
  id: string
  analyzer: AnalyzerTab
  hash: string
  file: string
  at: string
  summary: string
  state?: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  risk?: number
  matches?: string[]
  platform?: string
  owner?: string
  recipe?: string
  /** What this analyzer concluded about the payload (not the workbench). */
  verdict?: ResultVerdict
  /** The payload's overall verdict, so a disagreeing analyzer shows. */
  payloadVerdict?: ResultVerdict
  detail: Record<string, unknown>
}

/** A payload is clean; a sandbox detonation is benign (its own scale). */
export type ResultVerdict = 'malicious' | 'suspicious' | 'benign' | 'clean'

export interface GpuJob extends Record<string, unknown> {
  jobId: string
  requestedAt: string
  startedAt?: string
  finishedAt?: string
  /** Why a failed job failed. */
  error?: string
  jobType: string
  model: string
  /** The drainer's word, through the shared vocabulary (runState.ts). */
  status: RunState
  attempts: number
  abortRequested: boolean
  ref: string
  /** The VRAM the job is expected to hold (the queue admits by it). */
  vramMib: number
}

/** APIARY#4146: which run report a local-LLM job or a zip belongs to: a sandbox job id, or a CAPE SHA-256. */
export type RunReportKind = 'sandbox' | 'cape'
/** APIARY#4146: what the local model writes for a run report. */
export type RunReportTask = 'summary' | 'sigma'

/** One Sigma rule the linter accepted (the drainer keeps no rejected rule's text). */
export interface RunReportSigmaRule {
  title: string
  level: string
  logsource: Record<string, string>
  tags: string[]
  /** The rule as offered: YAML, with the id, date, author and status the linter set. */
  rule: string
  /** The Elasticsearch Lucene query it converts to. */
  query: string[]
  /** Low-severity validator findings, which do not reject a rule. */
  warnings: string[]
}

/** One local-LLM job of a run report (the GPU queue document), with its result once it finished. */
export interface RunReportLlmJob {
  status: RunState
  model: string
  requestedAt: string
  startedAt: string
  finishedAt: string
  error: string
  attempts: number
  /** Queued jobs ahead of this one, while it waits. */
  queueAhead: number | null
  summary: {
    text: string
    /** The model stopped at its token limit: the text is what it wrote until then. */
    cutByTokenLimit: boolean
    /** Long parts of the run were shortened to fit the model's context. */
    evidenceCut: boolean
    seconds: number | null
    outputTokens: number | null
  } | null
  sigma: {
    rules: RunReportSigmaRule[]
    /** Rules the linter rejected: only their titles and why. */
    rejected: Array<{ title: string; errors: string[] }>
    linter: {
      tool: string
      pysigma: string
      attackData: string
      validators: number
    }
    evidenceCut: boolean
    seconds: number | null
  } | null
}

/** APIARY#4146: a run report's local-LLM summary and Sigma rule jobs; null where none was asked for. */
export interface RunReportLlm {
  summary: RunReportLlmJob | null
  sigma: RunReportLlmJob | null
}

export type AnalyzerId =
  | 'static'
  | 'yara'
  | 'sandbox'
  | 'cape'
  | 'ghidra'
  | 'revdeck'
  | 'github'
  | 'browser'
  | 'statictools'

/** The whole option set one analyzer takes (workbench_domain.rs `WorkbenchOptions`). */
export interface AnalyzerOptions {
  timeoutSeconds: number
  maxQueueAgeSeconds: number
  retryLimit: number
}

/** The bounds the backend validates an analyzer's options against
 * (workbench_domain.rs `WorkbenchOptionSchema`). */
export interface AnalyzerOptionSchema {
  timeoutMinSeconds: number
  timeoutMaxSeconds: number
  queueAgeMinSeconds: number
  queueAgeMaxSeconds: number
  retryLimitMax: number
}

/** One analyzer as the workbench offers it, and what running it means. */
export interface AnalyzerInfo {
  id: AnalyzerId
  /** The backend's own analyzer id (`linux-sandbox`, `windows-ghosts`, …): which analysis path it is. */
  wireId?: string
  label: string
  description: string
  /** Holds a GPU: waits on the GPU queue. */
  gpu: boolean
  /** Payload kinds it takes (ELF, PE32, shell script, …). */
  acceptedKinds: string[]
  /** Whether its service is up right now, and why not. */
  availability: 'available' | 'degraded' | 'unavailable'
  availabilityNote?: string
  requiredRole: 'viewer' | 'admin'
  /** Runs the sample live (in an isolated guest). */
  detonates: boolean
  /** What the operator confirms before it runs, when anything. */
  confirmation?: string
  /** Everything stays on our hosts; false when it publishes or calls out. */
  localOnly: boolean
  /** Never picked by default or by a recipe: the operator ticks it. */
  requiresOptIn: boolean
  /** The route's run options (#4102); absent for routes that take none. */
  runSpec?: RouteRunSpec
  /** The options the backend uses when the operator sets none. */
  defaultOptions: AnalyzerOptions
  /** The bounds the operator's options must fall within. */
  optionSchema: AnalyzerOptionSchema
}

/** How the pipeline classified a sample, which decides its analysis path. */
export interface PayloadClassification {
  code: string
  label: string
  platform: string
  category: 'executable' | 'script' | 'document' | 'archive'
  /** The route a dynamic analysis takes, or `static only`. */
  analysisPath: string
  dynamic: boolean
  /** An ELF cut short of its own segments: it cannot run (#4043). */
  truncated: boolean
}

/** The analyzers for one sample: which apply, and why not. */
export interface AnalyzerCatalog {
  classification: PayloadClassification
  analyzers: Array<AnalyzerInfo & { applicable: boolean; reason?: string }>
}

/** The one state vocabulary for jobs and runs (GPU queue, workbench, RevDeck, CAPE).
 * Defined in data/runState.ts; an unknown backend word is `unknown (<word>)`. */
export type { RunState } from './runState'

/** One analyzer's part of a workbench run. */
export interface WorkbenchRunChild {
  analyzerId: AnalyzerId
  /** The backend's own analyzer id, which tells linux from windows sandbox. */
  analyzerWire?: string
  label: string
  state: RunState
  /** Why it failed or was skipped. */
  reason?: string
  summary?: string
  /** Where its result reads, once there is one. */
  resultHref?: string
  createdAt: string
  updatedAt: string
  attempts: number
  retryable: boolean
  cancelable: boolean
  /** The job limits the child was queued with. */
  limits?: AnalyzerOptions
  /** The sandbox run options the child was submitted with (#4102). */
  runOptions?: SandboxRunOptions
}

/** The payload's latest Workbench deterministic analysis, and its earlier ones:
 * the one source of the payload's latest analysis (the payload page, the
 * analysis page and the results list all read the run document it comes from). */
export interface PayloadWorkbenchAnalysis {
  runId: string
  runState: RunState
  state: RunState
  summary: string
  resultHref: string
  createdAt: string
  updatedAt: string
  /** The full result, when the run kept it (runs from before are summary only). */
  deterministic?: DeterministicResult
  /** The payload's other deterministic runs, newest first. */
  history: DeterministicHistoryEntry[]
}

export interface DeterministicHistoryEntry {
  runId: string
  state: RunState
  summary: string
  createdAt: string
  hasResult: boolean
}

/** A deterministic static analysis of one payload: risk, IOCs and rule matches. */
export interface DeterministicResult {
  sizeBytes: number
  magic: string
  entropy: number
  packedLikely: boolean
  truncated: boolean
  iocs: string[]
  rules: Array<{ name: string; severity: string; description: string }>
  yaraMatches: string[]
  riskScore: number
  riskLevel: string
}

/** A run of several analyzers over one sample, as its owner sees it. */
/** One share link's record on its run (#4102). The token itself is only ever
 * shown once, when it is made. */
export interface RunShareRecord {
  id: string
  createdAt: string
  expiresAt: string
  revokedAt?: string
  /** The creator's note for whom the link is. */
  label?: string
  /** Who made the link: the owner, or an administrator sharing another
   * account's run (dash#557). Absent on records the backend sent without it. */
  createdBy?: string
  /** Who revoked it, when that was not the run's owner (an administrator). */
  revokedBy?: string
}

/** One link's counts, lock state and access log (owner and admins, #4102). */
export interface RunShareAccess {
  shareId: string
  views: number
  lastAccessAt: string
  failedAttempts: number
  lockedAt: string
  hasCode: boolean
  /** Newest first: who opened (a signed-in user, or a code holder), from which network, how it went. */
  entries: Array<{
    at: string
    via: 'user' | 'code'
    user: string
    outcome: 'ok' | 'bad_code' | 'locked'
    client: string
    userAgent: string
  }>
}

/** The redacted report a share link shows (#4102): no owner, no links, no samples. */
export interface SharedRunView {
  run: {
    id: string
    payloadSha256: string
    state: RunState
    createdAt: string
    updatedAt: string
    tags: string[]
    children: Array<{
      analyzerId: string
      displayName: string
      state: RunState
      summary: string
    }>
  }
  share: { id: string; expiresAt: string }
}

export type SharedRunResult =
  | { ok: true; view: SharedRunView }
  | {
      ok: false
      reason:
        | 'malformed'
        | 'signature'
        | 'expired'
        | 'unavailable'
        | 'code'
        | 'locked'
        | 'rate'
      /** The refusal in the backend's words (#578); the BFF's own for 'rate'. */
      message: string
    }

export interface WorkbenchRun extends Record<string, unknown> {
  id: string
  /** Share links issued for this run, on the owner's reads (#4102). */
  shares?: RunShareRecord[]
  hash: string
  payloadKind: string
  owner: string
  label: string
  /** APIARY#4221: a URL run's target (absent for sample runs). */
  target?: { url: string; mode: 'open' | 'download' }
  recipeId?: string
  recipeName?: string
  state: RunState
  /** Who may see the run (#4102); runs made before privacy existed read as only me. */
  visibility: RunVisibility
  /** When the retention sweep deletes the run; absent when it is kept. */
  expiresAt?: string
  createdAt: string
  updatedAt: string
  children: WorkbenchRunChild[]
  /** apiary-dashboard#607: archived (out of the owner's run count), when and by whom. */
  archived?: boolean
  archivedAt?: string
  archivedBy?: string
  /** APIARY#4674: the comparison this run is one side of. */
  comparison?: { id: string; label: string }
  /** APIARY#4697: the record of each attempt, as the backend keeps it. */
  attempts?: RunAttemptWire[]
}

/** A saved set of analyzers and their options, to start runs from. */
export interface WorkbenchRecipe {
  id: string
  revision: number
  name: string
  description: string
  owner: string
  scope: 'personal' | 'shared'
  createdAt: string
  analyzers: Array<{ analyzerId: AnalyzerId; options: AnalyzerOptions }>
}

/** What one analysis run is told: the analyzers to run, and each one's
 * options. Every analyzer in `analyzers` has an entry in `options`. */
/** One choice an option offers on a route: a start location, an interaction mode, a locale. */
export interface RunChoice {
  id: string
  label: string
  supported: boolean
  reason: string
}

/** A route's run-option surface, from the backend catalogue (run_options.rs). */
export interface RouteRunSpec {
  route: string
  durationDefaultSeconds: number
  durationMaxSeconds: number
  durationMinSeconds: number
  /** Per option: whether the route honours it, and the reason when it does not. */
  capabilities: Record<string, { supported: boolean; reason: string }>
  startLocations: RunChoice[]
  /** APIARY#4673: the folders a file run may be started in; "" is the one the sample lies in. */
  workingDirectories: RunChoice[]
  interactivity: RunChoice[]
  locales: RunChoice[]
  commandLinePeOnly: boolean
  /** The network modes the route offers, each with the host's live reason when it cannot be used (#4102 phase 3). Empty on a backend that predates network modes. */
  networkModes: RunChoice[]
  /** The Tor exit countries, with the reason for any the host cannot use. */
  torCountries: RunChoice[]
  /** The guest images the route runs, default first, each with the host's live reason when it cannot be used (APIARY#4227). One `default` choice on routes with a single image; empty on an older backend. */
  guestImages: RunChoice[]
  /** APIARY#4221: what the route analyzes ("file", "url"). */
  targets: string[]
  /** APIARY#4221: the browsers a URL run may name, supported only where an image's inventory lists them. */
  browsers: RunChoice[]
  /** APIARY#4224: software sets; one per image today. */
  softwareSets: RunChoice[]
  /** APIARY#4224: each guest image's build-time inventory, by image id. */
  inventory: Record<string, ImageInventory>
  /** APIARY#4338: the control modes, the most time a run may be extended by, the idle default. */
  control: RunControlSpec
}

export interface RunControlSpec {
  modes: RunChoice[]
  extendMaxSeconds: number
  idleFallbackDefaultSeconds: number
  rebootReason: string
  /** APIARY#4370: why the live session cannot be extended or stopped early on this route (CAPE), else ''. */
  fixedEndReason?: string
  /** APIARY#4370: why APIARY's automation profiles do not apply on this route (CAPE), else ''. */
  automationReason?: string
}

/** What a golden image really contains, read at build time (APIARY#4224). */
export interface ImageInventory {
  image: string
  generatedAt: string
  os: string
  osVersion: string
  arch: string
  locales: string[]
  softwareSets: string[]
  browsers: Array<{ id: string; label: string; version: string }>
  applications: Array<{ name: string; version: string; publisher: string }>
  hotfixes: Array<{ id: string; description: string }>
}

/** A file of a run's tools collection (APIARY#4223). */
export interface RunTool {
  sha256: string
  name: string
  size: number
  kind: string
}

/** What an upload became (APIARY#4222): the stored payload and, for an email, its parts. */
export interface PayloadUpload {
  sha256: string
  size: number
  name: string
  kind: string
  isNew: boolean
  email: null | {
    format: string
    subject: string
    from: string
    attachments: Array<{
      sha256: string
      name: string
      size: number
      kind: string
      error?: string
    }>
    urls: string[]
    skipped: string[]
  }
}

/** A share link made when a run was queued (APIARY#4228); the code is shown once. */
export interface QueuedShare {
  label: string
  shareId?: string
  expiresAt?: string
  token?: string
  code?: string | null
  error?: string
}

/** What one sandbox run is asked to do (run_options.rs `RunOptions`). */
export interface SandboxRunOptions {
  durationSeconds: number
  startLocation: string
  /** APIARY#4673: a folder below the start location, "" for none. */
  startSubfolder: string
  /** APIARY#4673: the folder the sample is started in, "" for the one it lies in. */
  workingDirectory: string
  changeExtension: boolean
  hideSource: boolean
  commandLine: string
  browser: string
  autoConfirmUac: boolean
  elevate: boolean
  softwareSet: string
  locale: string
  interactivity: string
  /** 'isolated' | 'fakenet' | 'mitm' | 'tor' | 'guarded' | 'proxy' (#4102 phase 3). */
  networkMode: string
  /** Decrypt HTTPS; only valid with the guarded mode. */
  tlsIntercept: boolean
  /** 'any' or a two-letter country code; only valid with the Tor mode. */
  torExitCountry: string
  /** The guest image (APIARY#4227): 'win11' | 'win10' | 'server2025' on the Windows sandbox, 'default' elsewhere. */
  guestImage: string
  /** APIARY#4220: stream the guest screen live (owner or admin) and record it for the report. */
  liveVideo: boolean
  /** APIARY#4338: 'automatic' | 'manual' | 'hybrid'. Manual and hybrid need live video and analyst control. */
  controlMode: string
  /** APIARY#4338: the most time the analyst may add to a manual or hybrid run. */
  extendMaxSeconds: number
  /** APIARY#4338: seconds without analyst input before the automation takes over. */
  idleFallbackSeconds: number
  /** APIARY#4338: '' none, 'auto' the payload type's default, or a profile id. */
  automationProfile: string
}

/** APIARY#4673: where a file run would put the sample and start it, in the guest's notation. */
export interface RunPlacement {
  sampleFolder: string
  workingDirectory: string
}

/** APIARY#4338: one automation profile (automation_profiles.rs). */
export type AutomationProfile = {
  id: string
  owner: string
  name: string
  description: string
  builtin: boolean
  editable: boolean
  actions: {
    clickDialogs: boolean
    extraLabels: string[]
    moveMouse: boolean
    scroll: boolean
    typeText: boolean
    openDocuments: boolean
    enableMacros: boolean
    browseUrls: string[]
    /** APIARY#4370: reboot the guest once (Windows guests; the run resumes). */
    reboot: boolean
  }
  timing: {
    startDelaySeconds: number
    intervalMinMs: number
    intervalMaxMs: number
    rebootAfterSeconds: number
  }
  analyzersAfter: string[]
  defaultsFor: string[]
  updatedAt: string
}

export interface AutomationProfiles {
  profiles: AutomationProfile[]
  /** Payload type -> the profile id that is its default. */
  defaults: Record<string, string>
  types: string[]
  analyzersAfter: string[]
  rebootReason: string
  rebootRoutes: string[]
  rebootUnsupported: string
}

/** APIARY#4338: an ATT&CK technique as the knowledge index holds it. */
export interface AttackTechnique {
  id: string
  name: string
  url: string
  tactics: string[]
}

/** APIARY#4338: one live control action's answer from the sandbox host. */
export interface LiveControlResult {
  queued: string
  seconds: number
  endsBy: number | null
  capEndsBy: number | null
  mode: string
}

/** APIARY#4338: one connection's data, both directions, message by message. */
export interface LiveStreamMessage {
  dir: 'out' | 'in'
  t: number
  size: number
  data: string
  offset?: number
}

export interface LiveStream {
  conn: string
  proto: string
  client: string
  server: string
  sni: string
  messages: LiveStreamMessage[]
  truncated: boolean
  cap?: number
  error?: string
}

export type RunVisibility = 'only_me' | 'team' | 'link'

/** Run-level privacy and retention (run_options.rs `RunPrivacy`). */
export interface RunPrivacy {
  visibility: RunVisibility
  autoDeleteDays: number
  /** APIARY#4228: the share links to create when the run is queued (visibility link). */
  shareLinks?: Array<{ label: string; expiresInDays: number }>
}

/** A saved configuration, one set per operator (run_presets.rs). */
export interface RunPreset {
  id: string
  name: string
  routeOptions: Record<string, SandboxRunOptions>
  /** The backend ids of the analyzers the preset picks; empty on a preset saved before analyzers were stored. */
  analyzers: string[]
  privacy: RunPrivacy
  updatedAt: string
}

export interface RunPresetPrefs {
  autosave: boolean
  selectedPreset: string
}

export interface SaveRunPresetInput {
  id?: string
  name: string
  routeOptions: Record<string, SandboxRunOptions>
  analyzers: string[]
  privacy: RunPrivacy
}

export interface AnalysisRunConfig {
  hash: string
  analyzers: AnalyzerId[]
  options: Partial<Record<AnalyzerId, AnalyzerOptions>>
  /** Run options per sandbox route, keyed by the backend's route id (#4102). */
  runOptions?: Record<string, SandboxRunOptions>
  privacy?: RunPrivacy
  /** The backend route each analyzer queues as, where one analyzer id covers several (the three sandboxes). */
  wireRoutes?: Partial<Record<AnalyzerId, string>>
  /** APIARY#4221: a URL target instead of a sample (`hash` is then ignored). */
  target?: { url: string; mode: 'open' | 'download' }
  /** APIARY#4223: the tools collection placed into the guest. */
  tools?: RunTool[]
}

/** One sample or address, run twice with two setups (APIARY#4674). */
export interface RunComparisonConfig extends Pick<
  AnalysisRunConfig,
  'hash' | 'target' | 'tools' | 'privacy'
> {
  /** Made once per comparison: sending it again finds the same one. */
  operationId: string
  name: string
  variants: Array<
    { label: string } & Pick<
      AnalysisRunConfig,
      'analyzers' | 'options' | 'runOptions' | 'wireRoutes'
    >
  >
}

/** What the results page asks the backend for (apiary-dashboard#578): one
 * page of the merged runs in the range, of one tab, path, status or payload.
 * `tz` is the browser's IANA zone, used when the operator's time-zone
 * preference is "browser". */
export interface AnalysisRunsQuery {
  range?: string
  tab?: string
  path?: string
  status?: string
  hash?: string
  page?: number
  /** A `next` or `prev` cursor of an earlier page (#579); replaces `page`. */
  cursor?: string
  tz?: string
}

/** One run as the backend lists it: the raw values and, beside them, what
 * the page shows (times in the operator's zone and clock, dashes for
 * nothing). */
export interface AnalysisRunRow extends Record<string, unknown> {
  id: string
  path: string
  path_label: string
  hash: string
  hash_display: string
  at: string
  at_display: string
  at_title: string
  status: string
  summary: string
  summary_display: string
  model: string | null
  model_display: string
  result_href: string | null
  result_label: string | null
  started_by: string | null
  started_by_display: string
}

/** A filter choice with how many runs it lists. */
export interface AnalysisRunOption {
  value: string
  label: string
  count: number
}

/** GET /api/v1/analysis/runs: one page of every analysis path's runs,
 * merged, sorted, filtered, counted and formatted by the backend. The
 * dashboard renders it as it comes. */
export interface AnalysisRunsPage {
  rows: AnalysisRunRow[]
  page: number
  pages: number
  size: number
  total: number
  /** The cursors of the pages after and before this one (#579). */
  next: string | null
  prev: string | null
  range_text: string
  filters: { tab: string; path: string; status: string }
  options: {
    paths: AnalysisRunOption[]
    statuses: AnalysisRunOption[]
    show_path_filter: boolean
  }
  columns: { started_by: boolean; payload: boolean }
  empty_text: string
  /** Each results tab's count in the range (the workbench's: the operator's runs). */
  tabs: Record<string, number>
  missing: Array<{ source: string; label: string; reason: string }>
  missing_notice: { title: string; description: string } | null
  capped: Array<{
    source: string
    label: string
    total: number
    loaded: number
  }>
  capped_notice: string | null
}

/** A record page's sections as the backend writes them out (APIARY
 * display_regions.rs, dash#596): titled panels of facts, paragraphs, tables
 * and lists, every value already a string. The page renders them as they
 * come; a region with no record carries the sentence that says so. */
export interface DisplayFact {
  label: string
  value: string
  code?: boolean
}

export interface DisplayColumn {
  key: string
  label: string
  align: 'start' | 'end'
  code?: boolean
  width: 'fill' | 'narrow'
}

export interface DisplayRow extends Record<string, unknown> {
  id: string
  cells: Record<string, string>
}

export interface DisplayTable {
  id: string
  caption: string
  columns: DisplayColumn[]
  rows: DisplayRow[]
  note?: string
  empty?: string
}

export interface DisplayList {
  id: string
  caption: string
  items: string[]
  code?: boolean
  note?: string
  empty?: string
}

export interface DisplayPager {
  /** The search parameter that selects the page. */
  param: string
  page: number
  pages: number
  size: number
  total: number
  range_text: string
}

export interface DisplayRegion {
  id: string
  title: string
  description?: string
  empty?: string
  facts?: DisplayFact[]
  text?: string[]
  code_block?: string
  tables?: DisplayTable[]
  lists?: DisplayList[]
  pager?: DisplayPager
}

/** What the payload's Static tab asks for: the strings page, and the
 * browser's zone (as in AnalysisRunsQuery). */
export interface PayloadStaticQuery {
  stringsPage?: number
  tz?: string
}

/** GET /api/v1/payloads/{hash}/static: the payload's whole static analysis
 * as display regions, in the tab's order. */
export interface PayloadStaticPage {
  hash: string
  sample_in_store: boolean
  regions: DisplayRegion[]
}

/** What the payload's run view asks for: the selected run, `sandbox` for
 * the Sandbox tab's runs only, and the browser's zone. */
export interface PayloadRunsQuery {
  run?: string
  kind?: 'sandbox'
  tz?: string
}

/** One analyzer of the selected run, written out by the backend. */
export interface PayloadRunChild extends Record<string, unknown> {
  analyzer_id: string
  label: string
  state: string
  summary: string
  detail: string
  result_href: string
  result_label: string
  workspace_href: string
  workspace_label: string
  sandbox: boolean
}

/** GET /api/v1/payloads/{hash}/runs: the payload's runs for the run view's
 * drop-down, newest first, and the selected run (dash#596, #580). */
export interface PayloadRunsPage {
  hash: string
  scope_text: string
  options: Array<{ value: string; label: string; state: string }>
  selected: string | null
  notice: string
  empty_text: string
  run: {
    id: string
    state: string
    /** apiary-dashboard#607: archived runs stay viewable and restorable;
     * absent from a backend that predates the archive. */
    archived?: boolean
    title: string
    /** APIARY#4674: the comparison this run is one half of. */
    comparison_href?: string | null
    comparison_label?: string | null
    facts: DisplayFact[]
    children: PayloadRunChild[]
  } | null
}

/** What one sandbox analyzer of a run recorded, as the run view shows it
 * (APIARY#4182, GET /api/v1/workbench/runs/{id}/records/{analyzer_id}):
 * every value written out by the backend. */
export interface RunRecords {
  job: string
  imported: boolean
  notice: string
  /** `open`: the view shows the section unfolded. */
  output: Array<{ title: string; text: string; note: string; open: boolean }>
  files: {
    rows: Array<{
      id: number
      path: string
      operation: string
      size: string
      modified: string
      process: string
      preview: string
    }>
    note: string
    empty_text: string
  }
  artifacts: {
    rows: Array<{ filename: string; kind: string; size: string; href: string }>
    empty_text: string
  }
}

/** One other sample whose runs share exact evidence with the shown run. */
export interface RelatedRunRow extends Record<string, unknown> {
  id: string
  sha256: string
  name: string
  run_id: string
  href: string
  started: string
  runs: number
  runs_text: string
  reason: string
  shared_text: string
  evidence: Array<{
    id: number
    kind: string
    label: string
    value: string
    here: string
    there: string
    run_id: string
  }>
  evidence_total: number
  evidence_note: string
  differs: Array<{
    kind: string
    label: string
    only_here: number
    only_there: number
    text: string
  }>
  not_recorded: string[]
  setup: { comparable: boolean; here: string; there: string; text: string }
}

/** One thing the runs recorded about a DNS name (APIARY#4734). */
export interface DnsHistoryRow extends Record<string, unknown> {
  id: string
  name: string
  type: string
  data: string
  /** The page about the data; only for a recorded real answer. */
  data_href: string
  origin:
    | 'query-only'
    | 'negative'
    | 'recorded'
    | 'synthetic'
    | 'unknown-origin'
  origin_label: string
  first_seen: string
  last_seen: string
  records: number
  records_text: string
  run_href: string
}

/** GET /api/v1/dns/history: grouped, counted, paged and worded by the backend,
 * over the runs the caller may open. */
export interface DnsHistory {
  basis: string
  runs_read: number
  rows: DnsHistoryRow[]
  pager: { page: number; pages: number; total: number; size: number }
  empty_text: string
}

/** The runs of other samples related to one run (apiary-dashboard#732, GET
 * /api/v1/workbench/runs/{id}/related): found, ranked, paged and worded by
 * the backend. */
export interface RelatedRuns {
  run_id: string
  sha256: string
  /** The revision of the ranking's rules. */
  ranking: string
  basis: string
  notice: string
  recorded: Array<{
    kind: string
    label: string
    count: number
    recorded: boolean
    text: string
  }>
  compared: { samples: number; runs: number; text: string }
  not_counted: Array<{
    kind: string
    label: string
    value: string
    samples: number
    text: string
  }>
  not_counted_total: number
  pager: { page: number; pages: number; total: number; size: number }
  empty_text: string
  rows: RelatedRunRow[]
}

/** The sandbox run viewer's shell (apiary-dashboard#612, steps 1 and 1a):
 * GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}. Every value is the
 * backend's; the viewer only renders it. */
export interface RunViewerCount {
  id: string
  label: string
  /** The label with the count, e.g. "Processes (3)". */
  title: string
  count: number
  count_text: string
  /** Why the count is zero or what it stands for, where the capture is
   * missing something; empty otherwise. */
  note: string
}

export interface RunViewerFilter {
  view: RunViewerView
  important: boolean
}

export type RunViewerView =
  | 'processes'
  | 'browser'
  | 'actions'
  | 'http'
  | 'connections'
  | 'dns'
  | 'threats'
  | 'files'
  | 'debug'

/** One question about what a run's record proves, answered by the backend
 * (run_coverage.rs, APIARY#4723). */
export interface RunEvidence extends Record<string, unknown> {
  id: string
  label: string
  state: 'confirmed' | 'partial' | 'unavailable' | 'not_applicable'
  state_label: string
  detail: string
  /** The field it was read from; empty when there is none. */
  source: string
  /** When it was recorded, never the run's own start; empty when not known. */
  at: string
}

export interface RunViewer {
  run_id: string
  analyzer_id: string
  analyzer_label: string
  job: string
  imported: boolean
  notice: string
  header: {
    name: string
    kind_label: string
    facts: Array<{ label: string; value: string; code: boolean }>
  }
  verdict: {
    level: 'malicious' | 'suspicious' | 'clean' | 'unknown'
    label: string
    /** The banner's line: the score and the detail. */
    description: string
    score: string
    detail: string
    status: 'error' | 'warning' | 'success' | 'info'
  }
  tags: Array<{ label: string; kind: string }>
  links: Array<{ label: string; href: string }>
  actions: {
    download: { label: string; href: string; enabled: boolean; reason: string }
    restart: { label: string; enabled: boolean; reason: string }
  }
  tabs: RunViewerCount[]
  panel: Array<{ id: string; label: string; tabs: RunViewerCount[] }>
  status_line: {
    tone: 'error' | 'warning' | 'info'
    offset: string
    process: string
    text: string
  }
  key_findings: {
    title: string
    columns: Array<{ id: string; label: string }>
    rows: Array<{
      id: string
      label: string
      note: string
      cells: Array<{
        class: string
        count: number
        count_text: string
        filter: RunViewerFilter | null
      }>
    }>
  }
  /** Absent from older backends. */
  coverage?: RunEvidence[]
  /** Step 6: the recording and screenshot frames placed from payload start;
   * CPU and RAM are not captured yet. Absent from older backends. */
  timeline?: {
    resources: { state: 'not_captured' | 'captured'; text: string }
    recording: {
      href: string
      content_type: string
      duration_text: string
      start_text: string
      label: string
    } | null
    frames: Array<{
      index: number
      offset_text: string
      href: string
      alt: string
    }>
    replay_text: string
  }
}

/** The run viewer's Results menu (apiary-dashboard#612, step 1b): GET
 * /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/results. */
export interface RunViewerResults {
  groups: Array<{
    id: string
    label: string
    entries: Array<{
      id: string
      label: string
      description: string
      state: 'ready' | 'on_request' | 'unavailable'
      state_label: string
      reason: string
      href: string
      download: boolean
    }>
  }>
}

/** One process of the run viewer's tree (apiary-dashboard#612, step 2), as
 * the backend wrote it. */
export interface RunViewerProcess {
  key: string
  pid: number
  ppid: number
  depth: number
  name: string
  path: string
  command_line: string
  /** Offset from payload start ("+1,203 ms", "BEFORE"), or empty. */
  started: string
  user: string
  integrity: string
  spawn: { kind: string; label: string } | null
  started_by: string | null
  counters: Array<{
    id: string
    label: string
    count: number
    count_text: string
    note: string
  }>
  important: boolean
  important_reason: string
  matched: boolean
  /** Its parent is on an earlier page (or filtered out). */
  continued: boolean
  children: RunViewerProcess[]
}

/** The run viewer's process tree from payload start (apiary-dashboard#612,
 * step 2): GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/processes. */
export interface RunViewerProcesses {
  source: 'tree' | 'ps' | 'none'
  total: number
  total_text: string
  shown_text: string
  page: number
  pages: number
  q: string
  important: boolean
  note: string
  empty_text: string
  nodes: RunViewerProcess[]
}

/** One process for the details drawer under the tree (apiary-dashboard#612,
 * step 2a): GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/processes/
 * {pid}. */
export interface RunViewerProcessDetail {
  pid: number
  name: string
  path: string
  facts: DisplayFact[]
  important: boolean
  important_reason: string
  score: {
    state: 'scored' | 'user' | 'not_captured'
    value: number | null
    label: string
    tone?: 'neutral' | 'info' | 'warning' | 'danger'
    text: string
  }
  behaviours: {
    groups: Array<{
      severity: string
      label: string
      items: Array<{ label: string; technique: string }>
    }>
    empty_text: string
  }
  more_info: {
    label: string
    href: string | null
    enabled: boolean
    reason: string
  }
}

/** One behaviour of a process, as its detail view lists it. */
export interface RunViewerBehaviourItem {
  id: string
  title: string
  category: string
  events_text: string
}

/** The run viewer's "Advanced details of process" (apiary-dashboard#612,
 * step 7): GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/processes/
 * {pid}/detail. */
export interface RunViewerProcessFull {
  pid: number
  name: string
  path: string
  title: string
  tags: Array<{ label: string; tone: 'purple' | 'orange' | 'gray' }>
  sections: Array<{
    id: RunViewerDetailSection
    label: string
    group: string
    count: number | null
    count_text: string
    state: 'ok' | 'not_captured' | 'not_attributed'
    note: string
  }>
  score: {
    state: 'scored' | 'user'
    value: number
    value_text: string
    label: string
    tone: 'neutral' | 'info' | 'warning' | 'danger'
    text: string
    indicators: { label: string; href: string } | null
  }
  process_facts: DisplayFact[]
  file_facts: DisplayFact[]
  command_line: string
  lifetime: {
    state: 'start_only' | 'not_captured'
    start_pct: number
    end_pct: number
    start_text: string
    end_text: string
    run_text: string
    label: string
    note: string
  }
  behaviours: {
    count: number
    count_text: string
    groups: Array<{
      severity: string
      label: string
      tone: 'warning' | 'neutral'
      count: number
      count_text: string
      techniques: Array<{
        id: string
        name: string
        href: string
        label: string
        items: RunViewerBehaviourItem[]
      }>
      items: RunViewerBehaviourItem[]
    }>
    deep: Array<
      RunViewerBehaviourItem & {
        severity_label: string
        technique: string
      }
    >
    empty_text: string
  }
  signing: {
    state: string
    label: string
    text: string
    chain: DisplayFact[][]
    download: { label: string; href: string } | null
  }
  dumps: {
    items: Array<{ label: string; href: string; facts: DisplayFact[] }>
    empty_text: string
  }
}

/** The process detail's navigation: Main information, Code signing,
 * Process dump, and the events tables. */
export type RunViewerDetailSection =
  | 'main'
  | 'signing'
  | 'dump'
  | RunViewerEventKind

export type RunViewerEventKind =
  | 'files'
  | 'registry'
  | 'sync'
  | 'http'
  | 'connections'
  | 'threats'
  | 'modules'
  | 'debug'

/** One events table of the process detail (apiary-dashboard#612, step 8):
 * GET .../processes/{pid}/events/{kind}. */
export interface RunViewerProcessEvents {
  kind: RunViewerEventKind
  label: string
  count: number
  count_text: string
  state: 'ok' | 'not_captured' | 'not_attributed'
  view: 'simple' | 'raw'
  views: Array<{ id: 'simple' | 'raw'; label: string }>
  segment: {
    enabled: boolean
    min: number
    max: number
    from: number
    to: number
    step: number
    min_text: string
    max_text: string
    from_text: string
    to_text: string
    narrowed: boolean
    note: string
  }
  region: DisplayRegion
}

/** The Behavior activities dialog (apiary-dashboard#612, step 9):
 * GET .../processes/{pid}/behaviours/{behaviour}?event=N. */
export interface RunViewerBehaviour {
  id: string
  title: string
  category: string
  severity_label: string
  tone: 'warning' | 'neutral'
  technique: { id: string; name: string; href: string } | null
  pid: number
  process: string
  index: number
  total: number
  position_text: string
  prev: number | null
  next: number | null
  event: { source: string; facts: DisplayFact[]; raw: string }
  sigma: {
    state: 'ready' | 'none' | 'not_requested' | 'pending'
    text: string
    rules: Array<{
      title: string
      level: string
      gate_text: string
      gate_passed: boolean
      rule: string
    }>
  }
}

/** A body or chunk as the backend renders it: text, or hex lines. */
export interface RunViewerBytes {
  state: 'ok' | 'none' | 'not_captured'
  render: 'text' | 'hex'
  text: string
  lines: Array<{ offset: string; hex: string; ascii: string }>
  size_text: string
  note: string
  sha256?: string
}

/** One row's detail dialog in the run viewer's Network section
 * (apiary-dashboard#612, steps 3a, 3b, 3d): GET .../network/{tab}/{row}. */
export type RunViewerRowDetail =
  | {
      kind: 'threat'
      title: string
      subtitle: string
      source: { label: string; href: string }
      badge: { label: string; tone: 'danger' | 'warning' | 'info' | 'neutral' }
      severity_label: string
      facts: DisplayFact[]
      metadata: DisplayFact[]
      metadata_empty: string
      rule: { state: string; text: string }
      stream: { row: number | null; label: string; reason: string }
      raw: string
    }
  | {
      kind: 'request'
      title: string
      source: 'mitm' | 'ids'
      note: string
      sections: Array<{
        id: string
        label: string
        facts: DisplayFact[]
        headers: Array<{ name: string; value: string }>
        headers_note: string
        body: RunViewerBytes
      }>
      raw: string
    }
  | {
      kind: 'stream'
      state: 'ok' | 'not_captured'
      reason: string
      note?: string
      header: { remote: string; proto: string; text: string }
      fingerprints: { state: string; text: string; items: DisplayFact[] }
      facts: DisplayFact[]
      streams: number
      index: number
      position_text: string
      prev: number | null
      next: number | null
      chunks: {
        items: Array<{
          index: number
          direction: 'send' | 'recv'
          label: string
          size_text: string
          offset_text: string
          lines: RunViewerBytes['lines']
          text: string
          more_text: string
        }>
        page: number
        pages: number
        size: number
        total: number
        total_text: string
        all: boolean
      }
    }

/** The run viewer's Network section, one tab (apiary-dashboard#612, step
 * 3): GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/network/{tab}. */
export interface RunViewerNetwork {
  tab: 'http' | 'connections' | 'dns' | 'threats'
  label: string
  count: number
  count_text: string
  source: string
  region: DisplayRegion
  captures: Array<{
    id: string
    label: string
    href: string | null
    enabled: boolean
    reason: string
    size: string
  }>
}

/** The run viewer's Files or Debug section (apiary-dashboard#612, step 4):
 * GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/files and .../debug. */
export interface RunViewerRecordsTable {
  count: number
  count_text: string
  region: DisplayRegion
}

/** The run viewer's Browser data tab (apiary-dashboard#612, step 5):
 * GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/pages. */
/** One step between a URL run's pages (apiary-dashboard#735). */
export interface RunViewerStep {
  key: string
  from: string | null
  kind: string
  kind_label: string
  title: string
  url: string
  at_text: string
  how: string
  analysis_href: string | null
  request_href: string | null
  /** In the tree; the rows in order of time have none. */
  children?: RunViewerStep[]
}

export interface RunViewerNavigation {
  state: 'recorded' | 'not-kept'
  /** Why there is nothing to list; empty when there is. */
  text: string
  count_text: string
  omitted_text: string
  tree: RunViewerStep[]
  unlinked: RunViewerStep[]
  rows: RunViewerStep[]
}

export interface RunViewerPages {
  count: number
  count_text: string
  empty: string
  source: string
  pages: Array<{
    id: string
    title: string
    url: string
    first_seen: string
    verdict: {
      label: string
      tone: 'danger' | 'warning' | 'success' | 'neutral'
    }
    important: boolean
    facts: DisplayFact[]
    detections_text: string
    screenshot: { href: string; alt: string } | null
    screenshots_text: string
    analysis_href: string
    /** How the page was reached (APIARY#4713); an older backend sends none. */
    origin?: {
      state: 'linked' | 'unknown'
      text: string
      parent: { listed: boolean; analysis_href: string | null } | null
      /** The redirects on the way. */
      via: Array<{ url: string; status: number | null }>
      via_omitted: number
    }
    led_to?: { text: string } | null
  }>
  pager: {
    param: string
    page: number
    pages: number
    size: number
    total: number
    range_text: string
  }
}

/** What the workbench tab asks the GPU queue for (#578): one page, of one
 * status (the word the queue stores, or `all`). `tz` as in AnalysisRunsQuery. */
export interface GpuQueuePageQuery {
  status?: string
  page?: number
  /** A `next` or `prev` cursor of an earlier page (#579); replaces `page`. */
  cursor?: string
  tz?: string
}

/** One GPU job as the backend lists it: the raw values and, beside them,
 * every cell the queue's table shows, already written out. */
export interface GpuQueueRow extends Record<string, unknown> {
  job_id: string
  job_type: string
  type_label: string
  ref: string
  model: string
  /** The drainer's word through the shared vocabulary (a known state, or `unknown (<word>)`). */
  status: string
  status_raw: string
  attempts: number
  vram_mib: number
  vram_display: string
  requested_at: string
  requested_display: string
  started_at: string
  finished_at: string
  ran_display: string
  error: string
  abort_requested: boolean
  /** Still queued: an administrator may abort it. */
  abortable: boolean
  abort_label: string
  result_href: string | null
  result_text: string | null
  result_label: string | null
  /** What the Result cell says when there is no link. */
  result_note: string | null
}

/** GET /api/v1/gpu-queue/page: one page of the GPU queue, newest first,
 * filtered, counted and formatted by the backend. */
export interface GpuQueuePage {
  rows: GpuQueueRow[]
  page: number
  pages: number
  size: number
  total: number
  /** The cursors of the pages after and before this one (#579). */
  next: string | null
  prev: string | null
  range_text: string
  filters: { status: string }
  options: { statuses: AnalysisRunOption[] }
  empty_text: string
}

/** What the new-run dialog's sample picker asks for (#578): the operator's
 * text, and the sample already selected (listed even when the text misses it). */
export interface RunTargetsQuery {
  q?: string
  selected?: string
}

/** GET /api/v1/workbench/targets: the picker's options with their labels
 * written out by the backend, how many samples match, and the line under
 * the list. */
export interface RunTargets {
  options: Array<{ value: string; label: string }>
  total: number
  note: string
}

/** The workbench tab's own runs: the operator's newest, and how many they have. */
export interface RecentWorkbenchRuns {
  runs: WorkbenchRun[]
  total: number
  /** The caller's own runs that count toward the limit, and the limit
   * (apiary-dashboard#607); null when the backend did not count them. */
  quota: RunQuota | null
}

export interface RunQuota {
  active: number
  max: number
}

/** Which runs the workbench tab lists (apiary-dashboard#607): active,
 * archived or both, newest or oldest first, everyone's (an administrator's
 * default) or only the caller's own, and how many. */
export interface RunListView {
  archived?: 'exclude' | 'include' | 'only'
  order?: 'newest' | 'oldest'
  mine?: boolean
  size?: number
}

/** What an archive or restore changed (apiary-dashboard#607). */
export interface ArchiveRunsResult {
  changed: string[]
  unchanged: string[]
  missing: string[]
  quota: RunQuota | null
}

/** One thing wrong right now, as a toast announces it (the backend derives
 * it from source health). */
export interface ShellCondition {
  key: string
  message: string
  severity: 'warning' | 'danger'
  /** Where the toast's link goes. */
  to: string
}

/** GET /api/v1/shell/summary (#578): what the shell shows on every page. */
export interface ShellSummary {
  /** Unacknowledged alerts; null when the alert store did not answer. */
  open_alerts: number | null
  /** The bell's words for that count. */
  bell: { label: string; badge: string; tooltip: string } | null
  /** The operator's live-toast preferences. */
  toasts: { enabled: boolean; interval_seconds: number }
  /** What is wrong right now; null when source health could not be read. */
  conditions: ShellCondition[] | null
}

// ---- Detail pages ----------------------------------------------------------

export interface Technique extends Record<string, unknown> {
  id: string
  name: string
  tactic: string
  events: number
}

export interface EventDetail {
  event: HoneypotEvent
  /** The document exactly as stored (scrubbed for the decoy sensors), for the
   * Raw tab and the captured-bytes section. */
  record: Record<string, unknown>
  session: HoneypotEvent[]
  connection: HoneypotEvent[]
  source: HoneypotEvent[]
  hashes: string[]
  /** The session's terminal recording, when it has one. */
  recordingShasum?: string
  /** How to read the capturing sensor's own fields. */
  reading: SensorReading
}

export interface SessionDetail {
  id: string
  events: HoneypotEvent[]
  /** Every record the session has. `events` holds the first 1000 of them. */
  total: number
  /** Each of the session's documents as stored (scrubbed for the decoy
   * sensors), in the order of `events`: the session's Raw tab. */
  records: Record<string, unknown>[]
  srcIp: string
  country: string
  first: string
  last: string
  sensors: CountRow[]
  commands: CountRow[]
  credentials: CountRow[]
  payloads: CountRow[]
  techniques: Technique[]
  recordingShasum?: string
  /** APIARY#4075: every session key the page covers (the id plus the flow
   * keys its records carry). */
  keys: string[]
  /** APIARY#4075: the session's network flows, each with the producers that
   * recorded it; the page links each one to its packets and IDS alerts. */
  flows: SessionFlow[]
  /** APIARY#4076: validated CVE ids in the session. */
  cves: CountRow[]
  /** APIARY#5328: the id stands for several sessions, what to know about it,
   * and those sessions (or the others on the same network flows). */
  several?: boolean
  note?: string
  /** APIARY#3478: null for a session that ran no shell command. */
  sessionClass?: SessionClass | null
  otherSessions?: OtherSessionList
}

export interface SessionFlow extends Record<string, unknown> {
  communityId: string
  first: string
  last: string
  events: number
  sensors: CountRow[]
}

// ---- Exploits (GET /api/v1/exploits, APIARY#4076) ---------------------------

export interface ExploitCve extends Record<string, unknown> {
  id: string
  events: number
  sessions: number
  sources: number
  first: string
  last: string
  sensors: CountRow[]
  /** Which producers named it: suricata-rule, suricata-signature, sensor, pattern. */
  origins: CountRow[]
  title: string
  description: string
  published: string
  /** Listed in CISA's Known Exploited Vulnerabilities catalog. */
  kev: boolean
  kevDateAdded: string
  kevRansomware: boolean
  cvssScore?: number
  cvssSeverity: string
  cvssVersion: string
  cvssVector: string
  /** APIARY#4339: FIRST EPSS probability of exploitation within 30 days (0-1), and its percentile. */
  epssScore?: number
  epssPercentile?: number
}

export interface ExploitTechnique extends Record<string, unknown> {
  id: string
  name: string
  url: string
  events: number
  sessions: number
  sources: number
  first: string
  last: string
  subtechniques: Array<{ id: string; name: string; events: number }>
  /** LLM analyses whose validated techniques include this one. */
  llmAnalyses: number
}

export interface ExploitMatrix {
  /** enterprise-attack, ics-attack, mobile-attack. */
  domain: string
  tactics: Array<{ id: string; name: string; techniques: ExploitTechnique[] }>
}

/** One upstream reference source and the version the enrichment used. */
export interface KnowledgeSource extends Record<string, unknown> {
  source: string
  upstream: string
  version: string
  upstreamRelease: string
  retrievedAt: string
  loadedAt: string
  licence: string
  licenceUrl: string
  rows: number
}

export interface Exploits {
  range: string
  cves: ExploitCve[]
  cvesTotal: number
  cvesTruncated: boolean
  cveEvents: number
  techniqueEvents: number
  techniquesTotal: number
  matrices: ExploitMatrix[]
  knowledge: KnowledgeSource[]
}

/** A manual block at portbridge: who set it, when, and until when (none:
 * until someone lifts it). */
export interface BlockRecord {
  by: string
  at: string
  expiresAt?: string
}

export interface IpProfile {
  /** `asn` is `AS<number>`, '' when the number is unknown; `org` is the AS organization. */
  source: SourceProfile & {
    asn: string
    asNumber: number | null
    riskScore: number
    tags: string[]
  }
  blocked: boolean
  block?: BlockRecord
  /** A sandbox detonation of a sample that references this address
   * connected to it: two independent pipelines agree. Informational; an
   * absent badge means no such corroboration, not benign. */
  confirmedMalicious: boolean
  /** The networks the events of this address carried, as recorded with them;
   * empty when the backend names none. */
  networks: ObservedNetworkWire[]
  networksComplete: boolean
  events: HoneypotEvent[]
  sensors: CountRow[]
  credentials: CountRow[]
  commands: CountRow[]
  paths: CountRow[]
  ports: CountRow[]
  protocols: CountRow[]
  sessions: CountRow[]
  payloads: CountRow[]
  alerts: CountRow[]
  techniques: Technique[]
  correlation: {
    totalMatches: number
    tunnelConnections: number
    distinctSensors: number
    tunnelOsGuesses: string[]
  }
  attackerId?: string
}

export interface Correlation {
  title: string
  members: string[]
  totalMatches: number
  tunnelConnections: number
  sensors: CountRow[]
  events: HoneypotEvent[]
}

export interface ReplayDetail {
  replay: Replay
  sessions: Recording[]
  attacker: {
    ip: string
    events: number
    sessions: number
    commands: CountRow[]
    credentials: CountRow[]
    sensors: CountRow[]
    sessionIds: CountRow[]
  } | null
}

export interface SearchGroup {
  id: string
  title: string
  total: number
  items: Array<{ label: string; detail: string; href: string }>
  /** Where the rest of this group's matches are listed, when there are
   * more than shown. */
  moreHref?: string
}

/** The newest rejected documents, and how many the query matches in all. */
export interface DeadLetterList {
  total: number
  rows: DeadLetter[]
}

export interface DeadLetter extends Record<string, unknown> {
  id: string
  timestamp: string
  reason: string
  source: string
  index: string
  /** The log file the rejected event was read from, when known. */
  path?: string
  /** Fields the list cut to a preview; the detail page reads the whole document. */
  truncated?: string[]
  document: Record<string, unknown>
}

export type ProblemStatus = 'open' | 'triaged' | 'fixed' | 'wontfix'

export interface ProblemReport extends Record<string, unknown> {
  id: string
  submittedAt: string
  submittedBy: string
  status: ProblemStatus
  page: string
  expected: string
  actual: string
  consoleErrors: string[]
  networkFailures: string[]
  apiCalls: Array<{ method: string; path: string; status: number }>
  actionTrail: string[]
  userAgent: string
  hasSnapshot: boolean
}

/** A message a mail sensor captured. The body is kept as plain text only
 * (an HTML body is decoded, never rendered) and attachments as metadata
 * only, so the viewer can be neither a script sink nor a malware source. */
export interface CapturedMail {
  sessionId: string
  sizeBytes: number
  importedAt: string
  from: MailAddress | null
  to: MailAddress[]
  subject: string
  /** The Date header, as sent. */
  date: string
  messageId: string
  bodyText: string
  /** True when the message had only an HTML part, decoded to text here. */
  fromHtml: boolean
  attachments: Array<{
    filename: string
    contentType: string
    sizeBytes: number
    sha256: string
  }>
  /** Where the backend matched the attachments against the payload
   * inventory; absent for a reader it does not tell. */
  inventory?: MailInventory
}

export interface MailInventory {
  rows: Array<{
    /** Where the part sits in the message, as IMAP numbers parts. */
    part: string
    filename: string
    contentType: string
    sizeBytes: number
    sha256: string
    state: string
    label: string
    payload: string | null
    unopened: boolean
  }>
  leftOut: number
  distinct: number
  stored: number
  /** Occurrences the inventory has no whole stored copy of. */
  unresolved: number
  messageCut: boolean
}

export interface MailAddress {
  name: string
  address: string
}

/** Per-operator preferences, as the preference store keeps them. */
export interface Preferences {
  theme: 'system' | 'dark' | 'light'
  density: 'comfortable' | 'compact'
  motion: 'system' | 'on' | 'off'
  highContrast: boolean
  /** Bigger monospace for payloads, commands and raw records. */
  largeEvidenceText: boolean
  /** Wrap long values in tables instead of truncating them. */
  wrapLongValues: boolean
  collapsedSidebar: boolean
  landing: string
  rowsPerPage: number
  openDetailsInNewTab: boolean
  /** Keep a page's filters when coming back to it. */
  rememberFilters: boolean
  /** `browser`, or an IANA zone such as Europe/Berlin. */
  timezone: string
  clock: 'h24' | 'h12'
  timestamps: 'relative' | 'absolute'
  autoRefresh: boolean
  refreshSeconds: number
  liveToasts: boolean
  /** Minimum seconds between two operational toasts. */
  liveToastSeconds: number
  mapBasemap: 'osm'
  mapClustering: boolean
  mapAnimation: boolean
  /** Notify for alerts at or above this severity. */
  notifySeverity: Severity
  notifySound: boolean
  notifyDesktop: boolean
  notifyCanary: boolean
  defaultWindow: string
}

/** Dashboard configuration, by section, as the config store keeps it.
 * Every write is validated first and recorded as a revision. */
export interface DashboardConfig {
  revision: number
  presentation: {
    appName: string
    /** The browser tab's title, for everyone: {page}, {app}, {section}. */
    titleFormat: string
    productLabel: string
    dashboardTitle: string
    dashboardSubtitle: string
    orgName: string
    overviewIntro: string
    helpLinkLabel: string
    helpLinkUrl: string
    bannerText: string
    bannerSeverity: '' | 'info' | 'success' | 'warning' | 'danger'
    /** RFC 3339, or empty for no expiry. */
    bannerExpires: string
    footerText: string
    aiDisclaimer: string
    privacyNotice: string
    /** The stored `brand_prefix` (max 20 chars). No page control edits it: it is carried so a presentation save does not erase it. Absent when the document has none. */
    brandPrefix?: string
  }
  behavior: {
    defaultLanding: string
    defaultTimeWindow: string
    rowsPerPageOptions: number[]
    maxExportRows: number
    refreshIntervalOptions: number[]
    sourceStaleMinutes: number
    /** Days without a new sighting until a warning is due for review. 0 means
     * never, so a window nobody set is absent, not 0. */
    reviewAddressDays?: number
    reviewDomainDays?: number
    reviewChecksumDays?: number
    mapProvider: 'osm'
    defaultTimezone: string
    showMlPanels: boolean
    maintenanceMode: boolean
    readOnly: boolean
    showProblemReportButton: boolean
  }
  honeypot: {
    /** A duration such as 30m or 2h, between 5m and 168h. */
    alertCooldown: string
    alertCampaignScore: number
    sandboxAlertRiskScore: number
    mlAlertThreshold: number
    yaraScanIntervalSeconds: number
    yaraMaxBytes: number
    payloadDedupeIntervalSeconds: number
  }
  /** Name and description overrides per report template id. */
  reportPresets: Partial<
    Record<string, { name?: string; description?: string }>
  >
}

export type ConfigSection = Exclude<keyof DashboardConfig, 'revision'>

/** Where the deployment's other tools live, from its environment rather
 * than the settings: each is absent when not deployed, and a link to it is
 * then left out rather than guessed. */
export interface DeploymentLinks {
  kibana?: string
  evebox?: string
  arkime?: string
  /** The identity provider's account console (Keycloak's `<issuer>/account/`). */
  accountConsole?: string
}

/** One tile source for the attack map, as Leaflet takes it. */
export interface MapTileProvider {
  /** Leaflet URL template: {z}/{x}/{y}, {s} for a subdomain, {r} for retina, {apikey}. */
  url: string
  /** The provider's required credit (HTML, from the deployment's own environment). */
  attribution: string
  subdomains?: string
  /** Fills {apikey}. A tile key reaches the browser by design; it should be
   * restricted to the dashboard's domain at the provider. */
  apiKey?: string
  /** A CSS filter over the tiles: how light tiles serve dark mode. */
  filter?: string
}

/** The attack map's tiles for each mode, from the environment (data/mapTiles.ts). */
export interface MapTiles {
  light: MapTileProvider
  dark: MapTileProvider
}

/** What the shell itself needs of the configuration: labels, the banner,
 * notices, and the switches that change every page; where the deployment's
 * other tools are; and the map's tile provider. */
export type ShellConfig = Pick<DashboardConfig, 'presentation' | 'behavior'> & {
  links: DeploymentLinks
  map?: MapTiles
}

/** What validation found wrong, field name → message. Empty when valid. */
export type ConfigProblems = Record<string, string>

/** The report sender's own counters, as it last published them. */
export interface ReporterStats {
  available: boolean
  reason?: string
  stats?: {
    attempted: number
    sent: number
    suppressedCooldown: number
    dryRun: number
    failed: number
    updatedAt: string
  }
}

/** Elasticsearch storage at a glance. */
export interface EsStorage {
  clusterStatus: 'green' | 'yellow' | 'red'
  indexCount: number
  docCount: number
  storeBytes: number
  /** The biggest index families, for where the space goes. */
  families: Array<{
    family: string
    indices: number
    docs: number
    bytes: number
  }>
}

export interface ServiceStatus extends Record<string, unknown> {
  name: string
  stack: string
  state: ContainerState
  uptime: string
  image: string
}

/** One container's recent log lines, newest last (`viewLogs` in the admin
 * services pane). */
export interface ServiceLogs {
  name: string
  /** Lines asked for, after the backend's clamp. */
  lines: number
  text: string[]
}

export interface ConfigRevision extends Record<string, unknown> {
  id: string
  at: string
  actor: string
  section: string
  summary: string
}

export interface AuditEntry extends Record<string, unknown> {
  id: string
  at: string
  actor: string
  action: string
  fields: string[]
  result: 'ok' | 'rejected'
}

/** Someone who has signed in, as the session store saw them (read only:
 * accounts live in the identity provider). */
export interface DashboardOperator {
  subject: string
  username: string
  name: string
  role: 'admin' | 'viewer'
  firstSeenAt: string
  lastSeenAt: string
}

export interface AuditHealth {
  degraded: boolean
  /** Records lost since the writing process started. */
  failed: number
  lastFailedAt: string
  oldestRecordAt: string
}

/** A part of the settings answer, by its name there. */
export type SettingsPart =
  | 'config'
  | 'users'
  | 'history'
  | 'audit'
  | 'services'
  | 'reporter'
  | 'storage'
  | 'templates'

/** A part that was not asked for has its default here: a panel shows only
 * the parts its tab names (components/settings/registry.ts). */
export interface SettingsData {
  user: SessionUser
  users: DashboardOperator[]
  preferences: Preferences
  services: ServiceStatus[]
  history: ConfigRevision[]
  audit: AuditEntry[]
  /** How the audit trail is being written; null when the backend says nothing. */
  auditHealth: AuditHealth | null
  config: DashboardConfig
  reporter: ReporterStats
  storage: EsStorage
  /** The template catalog, for naming preset overrides. */
  reportTemplates: ReportTemplate[]
  /** Per config section, the page fields the stored document sets. A field
   * it leaves out is at the backend's default; a save sends it only when the
   * operator changes it. Absent means every field is set. */
  configSet?: Partial<Record<ConfigSection, string[]>>
}

// ---- Evidence detail -------------------------------------------------------

export interface Ioc extends Record<string, unknown> {
  id: string
  kind: 'ip' | 'domain' | 'url' | 'path'
  value: string
}

export interface PayloadAnalysis {
  payload: CapturedPayload
  /** The Workbench's deterministic run for this payload, when one has run. */
  workbench?: PayloadWorkbenchAnalysis
  staticRisk: number
  packingLikelihood: number
  hashes: {
    md5: string
    sha1: string
    sha256: string
    ssdeep: string
    tlsh: string
  }
  fileType: string
  entryPoint?: string
  classification?: string
  yara: string[]
  iocs: Ioc[]
  strings: string[]
  decoded: Array<{ encoding: string; value: string }>
  sections: Array<{ name: string; size: number; entropy: number }>
  preview: string
  sandbox?: SandboxOverview
  ghidra: boolean
  github?: { status: GithubStatus; detections: number; engines: number }
  /** False when the captured file is not in the store and only its analysis
   * records are (APIARY#4078): the page says so and keeps every analysis tab. */
  sampleInStore: boolean
  /** False when no analysis holds a record for this hash: a file that was never
   * captured and that only a recorded run names (APIARY#4663). */
  analysed: boolean
}

/** The Windows sandbox's golden image: how old it is and whether its
 * checksum was verified against a live clone. Absent when unconfigured. */
export interface GoldenImageStatus {
  builtAt: string
  ageDays: number
  checksumWritten: boolean
  checksumVerified: boolean
  /** Past the monthly rebuild cadence. */
  staleMonthly: boolean
  /** Built from an evaluation ISO that has likely expired (90 days). */
  staleIsoEval: boolean
  checkedAt: string
  error?: string
}

export interface SandboxRun {
  /** On Windows runs: the image the next detonation would start from. */
  goldenImage?: GoldenImageStatus
  job: string
  hash: string
  /** When the detonation finished. */
  at: string
  /** When the guest started running the sample (#4102 run report). */
  startedAt: string
  /** `file(1)`'s description of the sample, for its architecture. */
  fileType: string
  verdict: 'malicious' | 'suspicious' | 'benign' | 'unknown'
  risk: number | null
  platform: string
  durationSeconds: number
  packets: number
  changedPaths: string[]
  syscalls: CountRow[]
  processesAdded: string[]
  socketsAdded: string[]
  output: string
  dns: string[]
  connections: Array<{
    proto: string
    dst: string
    port: number
    bytes: number
  }>
  iocsStatic: string[]
  iocsDynamic: string[]
  techniques: Technique[]
  diagnostics: Record<string, string>
  /** Which sandbox ran it, and on what image. */
  route: { name: 'linux-qemu' | 'windows-kvm'; vm: string; snapshot: string }
  /** What the payload did: process and socket state before and after. */
  processes: { added: string[]; removed: string[] }
  sockets: { before: string[]; after: string[] }
  stdout: string
  stderr: string
  /** The packet captures, on the host bridge and inside the guest. */
  network: {
    bytes: number
    protocols: CountRow[]
    remoteIps: string[]
    hostEvents: string[]
    attempts: string[]
    guest: {
      packets: number
      pcapBytes: number
      protocols: CountRow[]
      events: string[]
    }
  }
  /** Indicators the static pass found, for the runtime to confirm or not. */
  staticIocs: {
    remoteIps: string[]
    uncPaths: string[]
    downloadUrls: string[]
    downloadCradles: number
  }
  /** PE forensics, for Windows samples only. */
  windows?: WindowsForensics
  /** The run's own logs, for when the run itself went wrong. */
  logs: {
    kernel: string
    hostTcpdump: string
    guestTcpdump: string
    serialConsole: string
    qemu: string
    domainState: string
    classifierError?: string
    peParserError?: string
  }
  /** Files the run exported, downloadable from the run page. */
  exported: Array<{ name: string; size: number; sha256: string }>
  /** The options the run was asked for and the ones the host applied (#4102). Absent on runs from before run options. */
  runOptions?: {
    requested: Record<string, unknown>
    applied: Record<string, unknown> | null
  }
  /** The network gateway's record (#4102 phase 3). Absent on runs from before network modes. */
  netgw?: NetGw
  /** Windows runs (APIARY#4227): the guest image the run used. */
  guestImage?: string
  /** Windows runs: the sample's process tree and what else started, from the guest's Sysmon log. */
  processTree?: SandboxProcess[]
  /** Windows runs: files created or deleted during the run. */
  filesWritten?: Array<{
    path: string
    process: string
    at: string
    op: string
  }>
  /** Windows runs: registry values set or deleted during the run. */
  registryChanges?: string[]
  /** APIARY#4370: the Windows guest's live telemetry record, as the runner wrote it (the raw view shows it whole). */
  telemetry?: TelemetryWire
  /** Windows runs: what the guest sent, per destination, from the host capture of the bridge. */
  flows?: Array<{ proto: string; dst: string; packets: number }>
  /** Packets of the sandbox subnet seen anywhere but on the bridge: 0 means nothing left (-1 when unknown). */
  offBridgePackets?: number
  /** Windows runs: the screenshots the host took, as one contact sheet. */
  screenshots?: {
    count: number
    file: string
    frames: Array<{ index: number; at: string }>
  }
  /** APIARY#4220: the guest screen recording of a run started with live video. */
  recording?: SandboxRecording
  /** APIARY#4369: the run's Suricata pass over its own capture. Absent on runs from before it. */
  ids?: IdsRecord
  /** APIARY#4370: the stored action log (analyst and automation), as the runner wrote it. */
  actions?: unknown[]
  /** APIARY#4370: who drove the guest (Windows: the result's own field). */
  controlMode?: string
  /** APIARY#4370: the automation profile the run applied (Windows: the profile itself). */
  automationProfile?: unknown
  /** The Linux guest's simulated user's record (guest-interact.py), every field. */
  interaction?: Record<string, unknown>
}

/** APIARY#4369: one run's Suricata pass (sandbox/ids/sbx_ids.py), for the report's
 * Network threats tab: which engine and ruleset release produced the alerts, how
 * the pass ran, and every alert as Suricata wrote it. */
export interface IdsRecord {
  /** ok, failed, no-capture, no-ruleset or off. */
  status: string
  /** live (read while the guest ran), offline, or offline-after-live (the live pass failed). */
  mode: string
  error: string
  engine: { name: string; version: string; image: string }
  ruleset: {
    version: string
    sha256: string
    rules: number
    builtAt: string
    sources: string[]
  } | null
  capture: { file: string; bytes: number }
  homeNet: string
  readySeconds: number | null
  startOverheadMs: number | null
  alertsTotal: number
  alertsTruncated: boolean
  alerts: Array<Record<string, unknown>>
}

/** A live view token for one running sandbox child (backend live_view.rs, APIARY#4220).
 * The token opens one connection within a minute; the session ends with the
 * run, the kill switch, or `sessionEndsAt`. */
export interface LiveViewGrant {
  token: string
  runId: string
  analyzerWire: string
  /** What the bridge will allow: input only in `interact`. */
  mode: 'view' | 'interact'
  /** The run was started with analyst control (interactivity live). */
  interactionAllowed: boolean
  expiresAt: string
  sessionEndsAt: string
}

/** One run's screen recording (sandbox/live/recorder.py). */
export interface SandboxRecording {
  file: string
  bytes: number
  seconds: number
  fps: number
  truncated: boolean
  maxBytes: number
  expiresAt: string
  startedAt: string
  /** The Workbench run it belongs to; the player streams it by run. Empty for a run without one. */
  runId: string
}

/** One process of a Windows run's tree (Sysmon process creation). */
export interface SandboxProcess {
  pid: number
  ppid: number
  image: string
  commandLine: string
  user: string
  integrity: string
  startedAt: string
  parentImage: string
  /** APIARY#4400 (Windows): "sample" (the sample's process tree), "baseline" (the guest image's own background), "system"; '' on older runs and Linux. */
  origin?: string
}

/** One captured body of an intercepted request or response (netgw.mitm). */
export interface MitmBody {
  size: number
  decodedSize: number
  sha256: string
  /** The first bytes, base64, as the gateway kept them. */
  previewB64: string
  truncated: boolean
}

/** One flow the intercepting proxy saw (netgw.mitm.flows): an HTTP exchange or a refused TLS handshake. */
export interface MitmFlow {
  kind: 'http' | 'tls_failed_client' | 'tls_failed_server' | string
  /** Epoch seconds. */
  tsStart: number | null
  tsEnd: number | null
  client: string
  serverAddr: string
  sni: string
  tlsVersion: string
  cipher: string
  httpVersion: string
  method: string
  scheme: string
  host: string
  port: number | null
  path: string
  url: string
  status: number | null
  reason: string
  contentType: string
  requestHeaders: Array<{ name: string; value: string }>
  responseHeaders: Array<{ name: string; value: string }>
  requestBody: MitmBody | null
  responseBody: MitmBody | null
  error: string
}

/** The network gateway's record of a run (`netgw`, #4102 phase 3). Absent on runs from before network modes. */
export interface NetGw {
  mode: string
  tlsIntercept: boolean
  torExitCountry: string
  egress: { verdict: string; summary: Record<string, unknown> }
  guard: {
    gatewayDrops: Record<string, number>
    hostGuardDrops: Record<string, number>
  }
  mitm: {
    flowCount: number
    flows: MitmFlow[]
    sslKeys: { file: string; bytes: number } | null
  } | null
}

export interface WindowsForensics {
  peType: 'PE32' | 'PE32+'
  machine: string
  subsystem: string
  imageBase: string
  entryPoint: string
  compileTimestamp: string
  imphash: string
  isDll: boolean
  signaturePresent: boolean
  authenticode: string
  suspiciousImports: Array<{ name: string; library: string; why: string }>
  sections: Array<{
    name: string
    virtualSize: number
    rawSize: number
    entropy: number
    characteristics: string
  }>
  imports: Array<{ library: string; symbols: string[] }>
  exports: string[]
  warnings: string[]
  asciiStrings: string[]
  utf16Strings: string[]
  exiftool: string
}

export interface GhidraReference {
  name: string
  address?: string
  target: string
}

export interface GhidraFunction extends Record<string, unknown> {
  id: string
  location: string
  name: string
  address: string
  size: number
  /** How many functions it calls. */
  calls: number
  /** The decompiler's recovered signature. */
  signature: string
  callers: GhidraReference[]
  callees: GhidraReference[]
  decompiled: string
}

/** Where an indicator was seen: only in FLOSS's recovered strings, only in
 * the sandbox's static pass, or confirmed when the sample actually ran. */
export interface IocEvidence {
  flossOnly: string[]
  sandboxStaticOnly: string[]
  confirmedAtRuntime: string[]
}

/** A Ghidra decompilation and everything run alongside it (LIEF, capa,
 * FLOSS, fuzzy hashes, triage), plus the deep-dive data a RevDeck session
 * recovers (types, globals, annotations, memory, chat, symbols). */
export interface GhidraAnalysis {
  hash: string
  at: string
  arch: string
  run: {
    requestedAt: string
    startedAt: string
    completedAt: string
    exitStatus: 'ok' | 'error'
    error?: string
  }
  /** Functions Ghidra found; only the deepened ones are listed. */
  functionsTotal: number
  functions: GhidraFunction[]
  functionIndex: Record<string, number[]>
  imports: CountRow[]
  strings: string[]
  cryptoConstants: Array<{ name: string; address: string; algorithm: string }>
  fuzzy: { ssdeep: string; tlsh: string; imphash: string }
  lief: {
    format: 'ELF' | 'PE'
    architecture: string
    entrypoint: string
    isPie: boolean
    stripped: boolean
    isDll: boolean | null
    compileTimestamp: string | null
    sectionCount: number
    libraries: string[]
  }
  capa: Array<{
    capability: string
    namespace: string
    matches: number
    attck?: string
  }>
  capaAttack: Array<{ id: string; tactic: string; technique: string }>
  capaMbc: Array<{ id: string; objective: string; behavior: string }>
  floss: {
    decoded: string[]
    stack: string[]
    tight: string[]
    static: string[]
    totals: { decoded: number; stack: number; tight: number; static: number }
    truncated: boolean
  }
  iocCorrelation: {
    hasSandboxRun: boolean
    ips: IocEvidence
    domains: IocEvidence
    urls: IocEvidence
    uncPaths: IocEvidence
  }
  aiTriage: {
    summary: string
    model: string
    confidence: 'low' | 'medium' | 'high'
    familyGuess: string
    behaviors: string[]
  }
  types: Array<{
    name: string
    kind: 'struct' | 'enum' | 'typedef'
    size: number
    fields: Array<{ name: string; type: string; offset: number; size: number }>
  }>
  globals: Array<{ address: string; name: string; type: string; size: number }>
  annotations: {
    revision: number
    entries: Array<{
      address: string
      displayName: string
      comment: string
      tags: string[]
    }>
  }
  memoryMap: Array<{
    name: string
    start: string
    end: string
    size: number
    permissions: string
    hex: string
    ascii: string
  }>
  chat: {
    threads: Array<{ id: string; title: string; messageCount: number }>
    messages: Array<{
      role: 'user' | 'assistant' | 'tool'
      content: string
      tool?: string
    }>
  }
  symbolRecovery: {
    matched: number
    total: number
    candidates: Array<{
      address: string
      recovered: string
      confidence: number
      source: string
    }>
  }
}

/** One turn of RevDeck's model loop, as the run records it: the workflow's
 * system prompt, the request, then the model's turns and the tool calls
 * each made against the Ghidra service. */
export interface RevDeckMessage {
  role: 'system' | 'user' | 'assistant'
  at: string
  text: string
  toolCalls?: RevDeckToolCall[]
  /** Which turn of the run: 0 is the first answer, then one per follow-up. */
  turn?: number
  /** `worker`: calls APIARY's worker made itself, not the model. */
  actor?: 'revdeck' | 'worker'
  /** The model's closing message of its turn, with the steps it recommended. */
  final?: boolean
  nextSteps?: RevDeckStep[]
  /** Set on the request that opened an automatic follow-up turn. */
  followup?: {
    index: number
    kind: 'step' | 'synthesis'
    step?: RevDeckStep
    resolvedFunction?: string
  }
  /** The text was cut here; the whole of it is in the transcript artifact under this key. */
  textRef?: string
}

/** One tool call. `output` may be a preview: then `outputRef` names the whole of it in the transcript artifact. */
export interface RevDeckToolCall {
  tool: string
  input: string
  output: string
  durationMs: number
  error?: string
  status?: 'complete' | 'error' | 'pending'
  outputChars?: number
  outputRef?: string
  actor?: 'revdeck' | 'worker'
}

/** A next step Rev·Deck recommended. `function` is set when it is about one function. */
export interface RevDeckStep {
  tool: string
  function?: string
  args?: Record<string, string | number | boolean>
  why: string
  /** APIARY#4338 part C: an analyst's question, waiting or answered. */
  kind?: 'question'
  text?: string
  /** Manual mode: the analyst approved this step. */
  approved?: boolean
  skippedByAnalyst?: boolean
}

export type RevDeckFollowupMode = 'auto' | 'manual' | 'hybrid'

/** What an administrator can tell a Rev·Deck run (APIARY#4338 part C). */
export type RevDeckAction =
  | { action: 'ask'; text: string }
  | { action: 'approve' | 'skip'; step: RevDeckStep }
  | { action: 'continue' | 'finish' | 'stop' }
  | { action: 'mode'; mode: RevDeckFollowupMode }
  | {
      action: 'budget'
      budget: {
        turns?: number
        seconds?: number
        tokens_estimated?: number
        step_budget?: number
      }
    }

export interface RevDeckFollowups {
  status:
    | 'pending'
    | 'queued'
    | 'running'
    | 'awaiting'
    | 'done'
    | 'stopped'
    | 'none'
    | 'disabled'
    | 'unknown'
  budget: {
    turns: number
    tokens: number
    seconds: number
    stepBudget?: number
  }
  used: { turns: number; tokens: number; seconds: number }
  steps: Array<{
    index: number
    kind: 'step' | 'synthesis' | 'question'
    step: RevDeckStep
    resolvedFunction?: string
    status: 'completed' | 'failed'
    finding: string
    toolCalls: number
    seconds: number
  }>
  mode: RevDeckFollowupMode
  finishRequested?: boolean
  analystActions: Array<{
    action: string
    at?: string
    actor?: string
    text?: string
    mode?: string
    ignored?: string
  }>
  pending: RevDeckStep[]
  notRun: RevDeckStep[]
  stopReason?: string
}

export interface RevDeckRun extends Record<string, unknown> {
  sha: string
  at: string
  status: RunState
  verdict: string
  summary: string
  steps: Array<{ tool: string; input: string; output: string }>
  /** How many tool calls the run made, when the document says (steps is then usually empty). */
  toolCalls?: number
  citations: { valid: string[]; invalid: string[] }
  error?: string
  /** The RevDeck workflow that drove the walk (which prompt and tool set). */
  workflow: string
  /** The whole conversation, in order; `steps` is its tool calls alone. Empty on runs recorded before APIARY#4173. */
  transcript: RevDeckMessage[]
  /** Rev·Deck's system prompt for the run, when recorded. */
  systemPrompt?: string
  /** Where cut outputs are kept whole (`/api/v1/artifacts/{store}/{key}/{filename}`). */
  artifact?: { store: string; key: string; filename: string }
  /** The steps the first answer recommended, and the follow-up turns that ran them. */
  nextSteps: RevDeckStep[]
  followups?: RevDeckFollowups
  /** The first answer, when follow-ups replaced `summary` with a consolidated verdict. */
  initialAnswer?: string
  /** APIARY#4338 part C: a standalone Rev·Deck run, or the one embedded in the sample's Ghidra analysis. */
  target: 'standalone' | 'embedded'
  /** The analysis profile the run was given (APIARY#4338 part C). */
  profile?: { id: string; title: string; auto: boolean; reasons: string[] }
}

export interface CapeRun extends Record<string, unknown> {
  sha: string
  at: string
  status: RunState
  malscore: number
  signatures: Array<{ name: string; severity: number; description: string }>
  processes: Array<{ pid: number; name: string; commandLine: string }>
  dumps: string[]
  config: Record<string, string>
  log: string
  /** CAPE's own task number, and its raw task status (`reported`,
   * `failed_analysis`, …). */
  taskId: number | null
  capeStatus: string | null
  /** CAPE's verdict word for the score (Malicious, Suspicious, Clean). */
  malstatus: string
  /** API calls the behavior log recorded. */
  totalCalls: number
  /** The report's top-level sections, so a missing one is visible. */
  sections: string[]
  /** Errors from CAPE's own analysis log. */
  debugErrors: string[]
  /** The package CAPE ran the sample with (exe, dll, …), when it reports one. */
  package?: string
  /** What the record proves. Absent from older backends. */
  coverage?: RunEvidence[]
}

export type GithubStatus =
  | 'published'
  | 'dry_run'
  | 'denylist_blocked'
  | 'quota_exceeded'

export interface GithubAnalysis extends Record<string, unknown> {
  sha: string
  at: string
  status: GithubStatus
  detections: number
  engines: number
  risk: 'high' | 'medium' | 'low'
  family?: string
  /** Each scanner's verdict, and its own report page when it gives one. */
  results: Array<{
    engine: string
    verdict: 'malicious' | 'suspicious' | 'undetected'
    label?: string
    permalink?: string
  }>
  yaraRules: string[]
  repoPath: string
  /** The commit that published the sample, and the Actions run that scanned it. */
  commit?: { sha: string; url: string }
  runUrl?: string
  /** Who asked for the publication. */
  requestedBy: string
  /** The publications-per-day cap, reported when it refused this one. */
  dailyCap?: number
  /** The report the Actions run rendered, and where it can be read. */
  reportPdf?: string
  viewUrl?: string
}

// ---- Overview views --------------------------------------------------------

export interface SeriesPoint extends Record<string, unknown> {
  time: string
}

export interface HeatmapRow {
  sensor: string
  /** Events per hour, oldest → newest (24 cells). */
  cells: number[]
}

/** One port or protocol across the selected sensors, and how many of its
 * events each sensor saw (busiest first; a sensor that saw none is absent). */
export interface VectorRow extends CountRow {
  bySensor: Array<{ sensor: string; count: number }>
}

export interface AttackVectors {
  ports: VectorRow[]
  protocols: VectorRow[]
  /** Events of the selected sensors in the window; null from a backend that does not say. */
  total: number | null
}

/** The overview's attack-vectors panel (dash#525): the sensors that reported
 * in the window, and the vectors of the selected ones counted together, in
 * one aggregation. */
export interface SensorVectors {
  /** Sensors that reported in the window, newest first: what the picker offers. */
  sensors: string[]
  /** The sensors `vectors` cover: the offered ones the selection names, in
   * the offered order. Empty when the selection names none. */
  selected: string[]
  /** Unavailable when the endpoint has no answer; null too when nothing is selected. */
  vectors: Unavailable<AttackVectors>
}

/** The deep-dive tabs. Every field the dashboard endpoint fills, and the
 * payloads and campaigns legs, is `Unavailable` when its endpoint has no
 * answer. The chart-backed fields are `Unavailable` when their
 * `/api/v1/charts/*` route does not answer (`conformance` is the
 * `anomaly-trend` chart). The attack vectors are not here: they have their
 * own read, `getAttackVectors`. */
export interface OverviewViews {
  heatmap: Unavailable<HeatmapRow[]>
  mapPoints: Unavailable<MapPoint[]>
  feeds: Unavailable<SensorFeed[]>
  protocols: Unavailable<CountRow[]>
  mlBacklog: Unavailable<SeriesPoint[]>
  topIps: Unavailable<CountRow[]>
  topPorts: Unavailable<CountRow[]>
  countries: Unavailable<CountRow[]>
  asns: Unavailable<CountRow[]>
  providers: Unavailable<CountRow[]>
  netflowBytes: Unavailable<SeriesPoint[]>
  netflowPackets: Unavailable<SeriesPoint[]>
  conformance: Unavailable<SeriesPoint[]>
  cves: Unavailable<CountRow[]>
  credentials: Unavailable<CountRow[]>
  commands: Unavailable<CountRow[]>
  clients: Unavailable<CountRow[]>
  fingerprints: Unavailable<CountRow[]>
  paths: Unavailable<CountRow[]>
  osDistribution: Unavailable<CountRow[]>
  tcpClusters: Unavailable<CountRow[]>
  icsFunctions: Unavailable<CountRow[]>
  decoyRequests: Unavailable<CountRow[]>
  decoyClients: Unavailable<CountRow[]>
  ja4h: Unavailable<CountRow[]>
  ja4l: Unavailable<CountRow[]>
  ja4x: Unavailable<CountRow[]>
  tls: Unavailable<CountRow[]>
  ssh: Unavailable<CountRow[]>
  endlessh: Unavailable<CountRow[]>
  alerts: Unavailable<CountRow[]>
  alertCategories: Unavailable<CountRow[]>
  payloads: Unavailable<CapturedPayload[]>
  campaigns: Unavailable<NetworkCampaign[]>
}

// ---- Entity pages ----------------------------------------------------------

export type TimelineKind =
  | 'event'
  | 'capture'
  | 'anomaly'
  | 'llm'
  | 'canary'
  | 'auth'
  | 'alert'

export interface TimelineItem extends Record<string, unknown> {
  id: string
  at: string
  kind: TimelineKind
  title: string
  detail?: string
  severity?: Severity
  href?: string
  /** The title is the recorded line itself, not our words about it. */
  recorded?: boolean
  /** What that line means (readings); only on a recorded title. */
  reading?: LineReading
}

/** The page of a list the backend pages: `rangeText` is "51–100 of 420". */
export interface Paging {
  page: number
  size: number
  total: number
  next: string | null
  prev: string | null
  rangeText: string
}

/** One page of an entity's timeline, as the backend cut and counted it. */
export interface TimelinePage {
  items: TimelineItem[]
  paging: Paging
  /** The kinds the timeline has, with their counts, "All" first. */
  kinds: Array<{ value: string; label: string }>
  kind: string
  /** What the timeline leaves out of the time range. */
  note: string | null
}

/** Which page of a timeline to read. */
export interface TimelineMove {
  kind: string
  page: number
  cursor?: string
}

export interface SessionSummary extends Record<string, unknown> {
  id: string
  srcIp: string
  sensors: string[]
  first: string
  last: string
  events: number
  /** Per-kind counts, absent when the backend's session aggregation (which
   * counts events, not kinds) is the only answer for this session. Absent,
   * never a placeholder 0. */
  logins?: number
  commands?: number
  downloads?: number
  recordingShasum?: string
}

export interface SourceNetwork {
  cidr: string
  /** The AS number, when the backend names one. Absent, not empty. */
  asn?: string
  org?: string
  country?: string
  neighbours: SourceProfile[]
  campaign?: NetworkCampaign
}

// ---- Entity groups (epic #25, Phase C) --------------------------------------

/** Any set of source IPs seen as one thing: a network, an ASN, a campaign, a
 * cluster, or an attacker identity. Every group page is built from this. */
export interface SourceGroup {
  members: SourceProfile[]
  events: HoneypotEvent[]
  /** Matches across honeypot, Suricata, and portbridge tunnel records. */
  totalMatches: number
  tunnelConnections: number
  /** p0f's OS guesses for the tunnel connections (TCP/IP stack
   * fingerprints), most frequent first. */
  tunnelOsGuesses: string[]
  first?: string
  last?: string
  sensors: CountRow[]
  /** Distinct sensors reached; `sensors` is only the top 10. Absent where the source does not say. */
  sensorsTotal?: number
  countries: CountRow[]
  networks: CountRow[]
  ports: CountRow[]
  credentials: CountRow[]
  commands: CountRow[]
  payloads: CountRow[]
}

/** A signal several members share: the reason they are grouped. */
export interface SharedSignal extends Record<string, unknown> {
  id: string
  kind: 'credential' | 'fingerprint' | 'payload' | 'network' | 'asn'
  value: string
  members: string[]
}

export interface NetworkEntity {
  cidr: string
  /** The AS number, when the backend names one. Absent, not empty. */
  asn?: string
  org?: string
  country?: string
  group: SourceGroup
  campaign?: NetworkCampaign
}

export interface AsnEntity {
  asn: string
  orgs: string[]
  group: SourceGroup
}

export interface CampaignEntity {
  campaign: NetworkCampaign
  group: SourceGroup
  shared: SharedSignal[]
}

export interface ClusterEntity {
  kind: ClusterKind
  value: string
  group: SourceGroup
}

/** Why an identity merged: per signal category, how many distinct values
 * two or more of its member addresses share. A category nothing produced is
 * a zero, not missing. */
export interface IdentityFusion {
  categories: string[]
  values: number[]
  ips: string[]
}

export interface IdentityEntity {
  identity: AttackerEntity
  group: SourceGroup
  shared: SharedSignal[]
}

// ---- IOCs (epic #25, Phase E) ------------------------------------------------

export type IocHubKind =
  | 'hash'
  | 'domain'
  | 'url'
  | 'credential'
  | 'command'
  | 'fingerprint'
  | 'cve'
  | 'technique'
  | 'signature'
  | 'username'
  | 'password'

export interface IocRow extends Record<string, unknown> {
  id: string
  kind: IocHubKind
  value: string
  events: number
  sources: number
  sessions: number
  last?: string
  /** What the upstream feeds and lookup services say about it (#4339; hashes and domains). */
  rep?: RepBadge
}

export interface IocEntity {
  kind: IocHubKind
  value: string
  /** The newest events (the backend's page of 20); the totals are below. */
  events: HoneypotEvent[]
  /** Every matching event, distinct source and distinct session in the window
   * (the backend's own counts; `events` and `sessions` are the first page of
   * each). `group.members` is empty: the addresses come from `getIocMembers`. */
  eventsTotal: number
  sourcesTotal: number
  sessionsTotal: number
  firstSeen?: string
  lastSeen?: string
  group: SourceGroup
  sessions: SessionSummary[]
  payloads: CountRow[]
  /** The backend's sentence for a name no captured event carries, which only
   * sandbox runs recorded (APIARY#4734). */
  recordedByRuns?: string
}

/** The addresses that used an indicator, each profiled, and the networks
 * they sit in (apiary-dashboard#634: read on the tabs that show them). */
export interface IocMembers {
  members: SourceProfile[]
  networks: CountRow[]
  recordedByRuns?: string
}

/** Which entity a timeline belongs to. */
export type TimelineEntity =
  | 'source'
  | 'session'
  | 'network'
  | 'asn'
  | 'campaign'
  | 'cluster'
  | 'identity'
  | 'payload'
  | 'ioc'

/** Entities related to the one on screen, grouped by kind. `kind` is an
 * entity-registry kind (src/lib/entities.ts). */
export interface RelatedGroup {
  kind: string
  label: string
  items: Array<{ id: string; label?: string; note?: string }>
}

/** One top credential pair (admin-only, D4): the captured username and
 * password with the events that carried them. The password is a captured
 * value: it is shown to an administrator only and never logged. */
export type CredentialPair = {
  username: string
  password: string
  count: number
}

/** APIARY#4339: one upstream rule or knowledge feed (GET /api/v1/feeds). */
export interface FeedSource extends Record<string, unknown> {
  source: string
  /** knowledge, ioc, lookup, yara-source, yara-active, sigma-source, sigma-active, sigma-run, ids-rules. */
  kind: string
  upstream: string
  version: string
  upstreamRelease: string
  /** Last successful sync (an unchanged upstream counts). */
  syncedAt: string
  lastAttemptAt: string
  /** What the last attempt reported: ok, unchanged, failed, disabled. */
  status: string
  lastError: string
  schedule: string
  staleAfterHours: number
  ageHours: number | null
  state: 'fresh' | 'failed' | 'stale' | 'disabled'
  licence: string
  rows: number | null
  /** Per-source counts (active / quarantined rules, records, scores). */
  counts: Partial<Record<string, number>>
  /** Lookup services only: the budget we allow ourselves and what is used of it. */
  quota: FeedQuota | null
}

/** APIARY#4339 feeds-2: a lookup service's own budget (window = day or week). */
export interface FeedQuota extends Record<string, unknown> {
  window: string
  limit: number
  used: number
  remaining: number
  /** Seconds between two calls. */
  intervalS: number
  /** Set while the provider is backing off (429 / 5xx). */
  backoffUntil: string | null
}

/** APIARY#4339 feeds-2: what the upstream feeds and lookup services say about an indicator. */
export type RepLevel = 'malicious' | 'suspicious' | 'benign' | 'unknown'

/** The compact form lists carry (the "Rep" column). */
export interface RepBadge extends Record<string, unknown> {
  level: RepLevel
  /** Sources that flagged it malicious or suspicious. */
  flagged: number
  names: string[]
}

export interface RepPulse extends Record<string, unknown> {
  id: string
  name: string
  url: string
}

/** One source's entry, with the version it came from. */
export interface RepEntry extends Record<string, unknown> {
  source: string
  kind: 'feed' | 'lookup'
  verdict: RepLevel
  score: number | null
  summary: string
  /** The feed's upstream version, or the provider's API version. */
  version: string
  lookedUpAt: string
  reference: string
  malware: string[]
  tags: string[]
  /** MISP events / OTX pulses the indicator is in. */
  pulses: RepPulse[]
  ports: number[]
  cves: string[]
}

export interface Reputation extends Record<string, unknown> {
  level: RepLevel
  flagged: number
  sources: RepEntry[]
  /** Null when no source warns or warned. */
  relevance: Relevance | null
  /** Why no source was asked about it, in the backend's words. */
  notAsked?: string
}

/** Whether a warning about an indicator still matters now, in the backend's words (APIARY#4706). */
export interface Relevance extends Record<string, unknown> {
  state: 'active' | 'review_due' | 'expired' | 'unknown'
  label: string
  reasons: Array<{ code: string; text: string }>
  nextReview: string
  policy: string
  evidence: Array<{ source: string; text: string }>
}

export interface FeedFreshness {
  checkedAt: string
  available: boolean
  stale: string[]
  sources: FeedSource[]
}

/** APIARY#4339: an upstream (SigmaHQ) or apiary/custom Sigma rule with its hits. */
export interface DetectionRule extends Record<string, unknown> {
  id: string
  title: string
  level: string
  attack: string[]
  author: string
  license: string
  source: string
  package: string
  release: string
  description: string
  references: string[]
  count: number
  sessions: number
  sources: number
  last: string
}

/** One stored Sigma hit: the rule and the event it matched. */
export interface Detection extends Record<string, unknown> {
  id: string
  timestamp: string
  ruleId: string
  ruleTitle: string
  level: string
  attack: string[]
  eventIndex: string
  eventId: string
  sensor: string
  category: string
  sessionId: string
  srcIp: string
  dstPort: number | null
  target: string
  excerpt: Partial<Record<string, string>>
}

export interface Detections {
  range: string
  total: number
  levels: Array<{ key: string; count: number }>
  rules: DetectionRule[]
  detections: Detection[]
  paging: Paging | null
}

export interface DetectionFilter {
  range?: '24h' | '7d' | '21d' | '30d' | '90d'
  sessionId?: string
  eventId?: string
  ruleId?: string
  level?: string
  size?: number
  page?: number
}

/** A domain's registration facts from its registry's RDAP service (APIARY#4338 addendum 2, backend domain_intel.rs). */
export interface DomainIntel {
  available: boolean
  domain: string
  created: string
  updated: string
  expires: string
  ageDays: number | null
  registrar: string
  registrant: string
  status: string[]
  nameservers: string[]
  rdapServer: string
  fromCache: boolean
  /** Why there are no facts (no RDAP for the TLD, not registered, budget spent). */
  reason: string
}

/** One payload's analysis paths, each with its newest run or why it has
 * none (GET /api/v1/analysis/runs/paths, #579): written out by the backend. */
export interface AnalysisPathRow extends Record<string, unknown> {
  id: string
  label: string
  /** The newest run's state; null when the path has no run on the payload. */
  status: string | null
  at_display: string
  at_title: string | null
  detail: string
  result_href: string | null
  result_label: string | null
}

export interface PayloadAnalysisPaths {
  hash: string
  rows: AnalysisPathRow[]
  missing_notice: { title: string; description: string } | null
}

/** A cursor-paged list as the backend pages it (#579). */
export interface CursorPage<TRow> {
  rows: TRow[]
  total: number
  size: number
  page: number
  next: string | null
  prev: string | null
  range_text: string
  empty_text: string
}

/** The payload analysis page's summary (GET /api/v1/payloads/{hash}/analysis, #579). */
export interface PayloadAnalysisSummary {
  hash: string
  state: 'result' | 'summary_only' | 'none'
  text: string
  run_id: string | null
  risk: { label: string; color: 'red' | 'orange' | 'default' } | null
  facts_text: string
  rules: Array<{
    id: string
    name: string
    severity: string
    description: string
  }>
  rules_title: string
  rules_empty: string
  yara: string[]
  yara_title: string
  indicators_text: string
  tabs: Array<{ id: string; label: string; href: string; count: number | null }>
  legacy: { text: string; href: string; label: string }
}

export interface PayloadIndicatorRow extends Record<string, unknown> {
  id: string
  value: string
}

export interface PayloadAnalysisRunRow extends Record<string, unknown> {
  id: string
  run_id: string
  latest: boolean
  created_display: string
  created_title: string
  state: string
  result_text: string
}

export interface CursorPageQuery {
  cursor?: string
  tz?: string
}

/** One stored field of a record, written out by the backend. */
export type RecordFieldRow = {
  id: string
  source: string
  label: string
  path: string
  value: string
  state: 'value' | 'empty' | 'redacted' | 'left_out'
  block: boolean
}

export type RecordFields = {
  sources: Array<{ title: string; fields: number; note: string }>
  rows: RecordFieldRow[]
  total: number
  offset: number
  size: number
  range_text: string
  empty_text: string
}

export type RecordKind =
  | 'payload'
  | 'sandbox'
  | 'ghidra'
  | 'revdeck'
  | 'cape'
  | 'github-analysis'
  | 'llm-analysis'
  | 'ml-anomaly'

export type RecordFieldsQuery = { offset?: number; q?: string; tz?: string }

// ---- alert delivery (APIARY#4477) --------------------------------------------

/** GET /api/v1/alert-delivery, as the backend answers it. */
export type AlertDelivery = {
  enabled: boolean
  recipients: string[]
  /** Whether the signed-in account's address is among them. */
  mine: boolean
  service: {
    reachable: boolean
    mail_configured: boolean
    mail_sent: number
    mail_failed: number
    summary: string
  }
  alerts: {
    feed: string
    code: string
    label: string
    tone: 'red' | 'yellow' | 'green' | 'gray'
    why: string
    evidence_at: string | null
  }[]
  silences: {
    id: string
    feed_name: string
    ends_at: string
    by: string
    reason: string
  }[]
}
