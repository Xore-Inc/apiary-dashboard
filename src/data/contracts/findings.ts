// Wire shapes of the trail from a finding to its source and back
// (APIARY#5328): GET /api/v1/alerts/{key} and GET /api/v1/trail/{kind}/{id}
// (backend alert_detail.rs, trail.rs, finding.rs). The pages show these as
// they come: every title, reason, severity, count and link is the backend's.

import type { Severity } from '../types'
import type { EventRow } from './events'

/** One event behind a finding, in the backend's order. A row whose event is no
 * longer stored keeps only what the record kept of it (`stored: false`, no
 * `href`, `time` may be empty); a stored one is the row of the events list. */
export type FindingEvent = Pick<EventRow, 'id' | 'time' | 'sensor'> &
  Partial<Omit<EventRow, 'id' | 'time' | 'sensor' | 'record'>> & {
    index: string
    href: string
    stored: boolean
    /** What a reader has to know about its time: "after this run", "first
     * delivery". Empty for most. */
    note: string
  }

export interface FindingEvents {
  /** Events behind the finding; null when nothing was counted. */
  count: number | null
  /** What was counted: "events of this session". */
  count_of: string
  /** `rows` names fewer than there are. */
  more: boolean
  rows: FindingEvent[]
  /** The page with all of them; empty when there is none. */
  href: string
}

/** Why a reference of the finding is empty. `what` names the part: events,
 * sensors, sessions, sources, networks, files, records, facts, or a part of
 * `found_by` that could not be read. */
export interface Missing {
  what: string
  why: string
}

/** How long a list of the finding really is. `more`: the list is shortened;
 * `count` is null when nobody counted what it leaves out. */
export interface ListCount {
  count: number | null
  more: boolean
}

export type CountedPart =
  | 'sensors'
  | 'sessions'
  | 'sources'
  | 'networks'
  | 'files'
  | 'records'
  | 'rules'
  | 'facts'

export interface Finding {
  kind: string
  /** The kind in words. */
  label: string
  title: string
  reason: string
  /** May be empty on a record that carries none. */
  severity: Severity | ''
  /** Who says so. */
  severity_from: string
  /** The page of the finding; empty when it has none. */
  href: string
  events: FindingEvents
  counts: Record<CountedPart, ListCount>
  sensors: Array<{ name: string; href: string }>
  sessions: Array<{ id: string; href: string }>
  sources: Array<{ address: string; href: string }>
  networks: Array<{ cidr: string; href: string }>
  files: Array<{ sha256: string; md5: string; href: string }>
  records: Array<{ store: string; id: string; href: string }>
  rules: string[]
  /** In the order to show them. A fact that is a time has `at` (RFC 3339) too;
   * `value` is already written in the reader's zone. */
  facts: Array<{ label: string; value: string; at?: string }>
  missing: Missing[]
}

/** GET /api/v1/alerts/{key}: one alert and what it is about. */
export interface AlertFinding extends Finding {
  key: string
  first_seen: string
  last_seen: string
  /** How often the worker has seen the condition: not a count of events. */
  checked: number
  acknowledged: boolean
  /** When a notification last went out for it. */
  last_notified: string | null
}

export interface FoundRow {
  id: string
  title: string
  /** May be empty. */
  severity: string
  at: string
  href: string
}

export interface FoundPart {
  count: number
  /** There are more than `count`. */
  more: boolean
  /** Newest first, at most 20. */
  rows: FoundRow[]
}

export type FoundKind =
  | 'alerts'
  | 'detections'
  | 'analyses'
  | 'anomalies'
  | 'agent_campaigns'
  | 'campaigns'
  | 'attackers'

/** The record kinds of the trail; an alert has its own route. */
export type TrailKind =
  | 'llm-analysis'
  | 'ml-anomaly'
  | 'detection'
  | 'agent-campaign'
  | 'campaign'
  | 'attacker'
  | 'file'
  | 'session'
  | 'event'
  | 'source'

/** GET /api/v1/trail/{kind}/{id}: any other finding, and every finding that
 * names it. A part with `count: 0` was read; a part left out stands in
 * `missing`. */
export interface Trail extends Finding {
  id: string
  found_by: Partial<Record<FoundKind, FoundPart>>
}
