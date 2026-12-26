// The event explorer's filters: the one mapping from an address (or a saved
// investigation) to what the events read takes. Every value is matched as it
// stands; a key the explorer does not know is not a filter.
import type { EventFilters, EventKind } from '#/data/types'
import {
  listParam,
  textParam,
  toNumericParam,
  toParam,
} from '#/lib/searchParams'

const EVENT_KINDS: EventKind[] = [
  'connection',
  'login',
  'login-success',
  'command',
  'download',
  'http',
  'protocol',
  'alert',
]

export const FILTER_KEYS = [
  'ip',
  'sensor',
  'persona',
  'provider',
  'country',
  'proto',
  'port',
  'kind',
  'site',
  'asset',
  'fingerprint',
  'org',
  'city',
  'username',
  'command',
  'path',
  'signature',
  'outcome',
] as const
export type FilterKey = (typeof FILTER_KEYS)[number]

/** Chip labels for filters that arrive by link rather than a control. */
const FILTER_LABEL: Partial<Record<FilterKey, string>> = {
  site: 'decoy site',
  asset: 'decoy asset',
  org: 'network',
  username: 'account',
  path: 'HTTP path',
  outcome: 'printer request',
}

export const filterChip = (key: FilterKey, value: unknown) =>
  `${FILTER_LABEL[key] ?? key}: ${String(value)}`

/** The kinds the explorer knows, of those an address asks for. */
function kindParam(raw: unknown): string | undefined {
  const known: string[] = []
  for (const kind of listParam(raw))
    if ((EVENT_KINDS as string[]).includes(kind)) known.push(kind)
  return toParam(known)
}

/** The filters of an address, each in its own form. */
export function eventFilters(search: Record<string, unknown>): EventFilters {
  // Comma lists, so ?sensor=a,b picks several and ?port=22 still works.
  const list = (key: FilterKey) => toParam(listParam(search[key]))
  return {
    ip: list('ip'),
    sensor: list('sensor'),
    persona: list('persona'),
    site: list('site'),
    asset: list('asset'),
    provider: list('provider'),
    org: list('org'),
    city: list('city'),
    // Matched whole: a User-Agent fingerprint can itself contain commas.
    fingerprint: textParam(search.fingerprint),
    // Exact values, matched whole: a palette result names one account, command, path or signature (#palette).
    username: textParam(search.username),
    command: textParam(search.command),
    path: textParam(search.path),
    signature: textParam(search.signature),
    outcome: textParam(search.outcome),
    country: list('country'),
    proto: list('proto'),
    port: toNumericParam(listParam(search.port)),
    kind: kindParam(search.kind),
  }
}
