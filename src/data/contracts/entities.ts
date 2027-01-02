import type { Facets } from '../types'
import type { LineReadingWire } from './events'
// Wire shapes of the IOC and entity endpoints (APIARY#3572, entity_details.rs)
// and the facets and report-preview endpoints (APIARY#3569, facets.rs and
// reports_data.rs). Snake_case as on the wire.
//
// The entity_details handlers build their bodies with `json!`, so the OpenAPI
// document types them as a bare object; the shapes here are the handlers'
// own literals. A min/max aggregation's `value_as_string` is `null` on an
// empty aggregation, hence the `| null` on first/last.

import type {
  KeyCountWire,
  RepBadgeWire,
  SessionBucketWire,
  SourceRowWire,
} from './sources'

/** The eleven indicator kinds entity_details.rs `IOC_KINDS` defines. */
export type IocKindWire =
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

/** entity_details.rs `IocRow::to_json`. `sources` is distinct `source.ip`. */
export interface IocCatalogRowWire {
  id: string
  kind: IocKindWire
  value: string
  events: number
  sources: number
  sessions: number
  first_seen: string | null
  last_seen: string | null
  /** APIARY#4339 feeds-2: hash and domain rows a feed or lookup service knows. */
  rep?: RepBadgeWire
}

/** reputation.rs `RepSource`: one source's entry for an indicator. */
export interface ReputationEntryWire {
  source: string
  kind: 'feed' | 'lookup'
  verdict: 'malicious' | 'suspicious' | 'benign' | 'unknown'
  score: number | null
  summary: string
  version: string
  looked_up_at: string
  reference: string
  malware: string[]
  tags: string[]
  pulses: Array<{ id: string; name: string; url: string }>
  ports: number[]
  cves: string[]
  details: unknown
}

/** relevance.rs: whether a warning still matters now (APIARY#4706). The
 * verdicts beside it stay the sources' own. */
export interface RelevanceWire {
  state: 'active' | 'review_due' | 'expired' | 'unknown'
  label: string
  reasons: Array<{ code: string; text: string }>
  seen_at: string
  seen_by: string
  next_review_at: string
  /** The same in words; empty when the state does not change by itself. */
  next_review: string
  /** The version of the rules and of the settings. */
  policy: string
  window_days: number | null
  evidence: Array<{ source: string; text: string }>
}

/** GET /api/v1/reputation?ips&hashes&domains: per indicator, the worst verdict
 * and every source's entry. An indicator no source knows is absent. */
export interface ReputationWire {
  checked_at: string
  rows: Record<
    string,
    {
      level: RepBadgeWire['level']
      flagged: number
      sources: ReputationEntryWire[]
      /** Null when no source warns or warned; absent on a backend before it. */
      relevance?: RelevanceWire | null
    }
  >
  /** The domains no source was asked about, and why (APIARY#4735). */
  not_asked?: {
    value: string
    kind: 'dns_name' | 'address' | 'malformed'
    reason: string
  }[]
}

/** GET /api/v1/ioc/catalog — every kind present, busiest value first;
 * `truncated` names the kinds holding more values than `size`. */
export interface IocCatalogWire {
  range: string
  size: number
  /** Every kind on today's backend; Partial so a dropped kind reads empty. */
  kinds: Partial<Record<IocKindWire, IocCatalogRowWire[]>>
  truncated: IocKindWire[]
}

/** entity_details.rs `event_summary`: one hit reduced to the row fields the
 * indicator page lists. Not an EventRow: no port, pivots or record. */
export interface IocEventSummaryWire {
  id: string
  time: string
  sensor: string
  src_ip: string
  country: string
  kind:
    | 'connection'
    | 'login'
    | 'command'
    | 'download'
    | 'http'
    | 'alert'
    | null
  proto: string
  detail: string
  session: string
}

/** GET /api/v1/ioc/{kind}/{value}. 404 when the indicator was not seen. */
export interface IocDetailWire {
  id: string
  kind: IocKindWire
  value: string
  range: string
  events: number
  first_seen: string | null
  last_seen: string | null
  sources_total: number
  sessions_total: number
  sensors: KeyCountWire[]
  /** Top 20. */
  sources: KeyCountWire[]
  /** Newest 20. */
  sessions: SessionBucketWire[]
  payloads: KeyCountWire[]
  /** Newest 20. */
  recent_events: IocEventSummaryWire[]
  /** Set, with its sentence, for a name only sandbox runs recorded. */
  recorded_by_runs?: string
}

/** GET /api/v1/ioc/{kind}/{value}/members (apiary-dashboard#634): the
 * indicator's top 20 source addresses, each profiled, and their networks. */
export interface IocMembersWire {
  rows: SourceRowWire[]
  networks: Array<{ id: string; label: string; count: number }>
  recorded_by_runs?: string
}

/** `{kind, value}` of a parsed entity id. */
export interface EntityRefWire {
  kind: string
  value: string
}

/** entity_details.rs `timeline_item`. `severity` is null when unrated. */
export interface EntityTimelineItemWire {
  id: string
  at: string
  kind: 'event' | 'alert' | 'capture' | 'canary' | 'anomaly' | 'llm'
  title: string
  detail: string
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info' | null
  href: string
  /** Only on an event whose title is its recorded line (#5133). */
  recorded?: boolean
  /** That line's reading; its offsets count into `title`. */
  reading?: LineReadingWire
}

/** GET /api/v1/entities/{id}/timeline — newest first; `total` counts the
 * items found before `limit`. */
export interface EntityTimelineWire {
  id: string
  entity: EntityRefWire
  range: string
  total: number
  items: EntityTimelineItemWire[]
}

/** The page a list endpoint answers with (keyset_cursor.rs `paging`). */
export interface PagingWire {
  page: number
  pages: number
  size: number
  total: number
  next: string | null
  prev: string | null
  range_text: string
}

/** The same read asked for by `size` (#450): one page of the newest 500. */
export interface EntityTimelinePageWire extends EntityTimelineWire {
  paging: PagingWire
  kinds: Array<{ value: string; label: string }>
  kind: string
  note: string | null
}

/** entity_details.rs `related_item`. */
export interface RelatedItemWire {
  id: string
  label: string | null
  note: string | null
  count: number
  reason: string
}

/** GET /api/v1/entities/{id}/related — empty groups are dropped. */
export interface EntityRelatedWire {
  id: string
  entity: EntityRefWire
  range: string
  groups: Array<{ kind: string; label: string; items: RelatedItemWire[] }>
}

/** facets.rs `FacetValue`: `value` is what to send back as the filter. */
export interface FacetValueWire {
  value: string
  count: number
}

/** GET /api/v1/facets/events — facets.rs `Facets`. */
export interface FacetsWire {
  coverage?: Facets['coverage']
  kind: string
  total: number
  sensors: FacetValueWire[]
  sources: FacetValueWire[]
  countries: FacetValueWire[]
  protocols: FacetValueWire[]
  ports: FacetValueWire[]
  signatures: FacetValueWire[]
  kinds: FacetValueWire[]
  personas: FacetValueWire[]
  providers: FacetValueWire[]
  cities: FacetValueWire[]
}

/** POST /api/v1/reports/preview — reports_data.rs `ReportPreview`. */
export interface ReportPreviewWire {
  period: { from: string; to: string }
  events: number
  sources: number
  sensors: number
  sessions: number
  sections: Array<{
    id: string
    label: string
    rows: number
    pages: number
    columns: [string, string]
    sample: Array<[string, string]>
  }>
  pages: number
  /** reports_data.rs `PreviewEmptyFilter`, absent when every filter matched. */
  empty_filter?: { field: string; message: string }
}
