// The app-wide time range: one window for the pages that read by time, kept in
// the URL as ?range= and carried across navigation. The value is a preset
// (1h, 6h, 24h, 7d, 30d, all), or a custom span written as two UTC instants
// joined by "..", e.g. 2026-11-01T00:00Z..2026-11-08T00:00Z. 24h is the default
// and is left out of the URL.
//
// Not every page can serve every value. Each route declares its scope with
// timeScopeOf: 'none' (no time control at all), 'presets' (the five windows up to
// 30 days, which the page's backend reads honour), 'week' (the presets up to
// seven days, the longest window a rollup serves; All time, 30 days and a custom
// span read seven days and say so), or 'full' (presets, All time and a custom
// span, served by the events read, which takes absolute bounds).

import { formatAbsoluteDateTime } from '#/lib/format'
import { RESULTS, RESULT_TABS } from '#/lib/resultsSearch'

export const PRESETS = [
  { id: '1h', label: 'Last hour' },
  { id: '6h', label: 'Last 6 hours' },
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
] as const

export type PresetId = (typeof PRESETS)[number]['id']
/** A custom span: two UTC instants, `from..to`. */
export type CustomRange = `${string}..${string}`
export type RangeId = PresetId | CustomRange

/** The presets the picker lists, in order (All time last). */
export const RANGES = PRESETS
export const DEFAULT_RANGE: PresetId = '24h'

/** The windows a page with `presets` scope can read. */
const WINDOWED: ReadonlySet<string> = new Set(['1h', '6h', '24h', '7d', '30d'])

export type TimeScope = 'none' | 'presets' | 'week' | 'full'

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/

/** A custom span's two ends, when the value is one and is ordered. */
export function customSpan(
  range: string | undefined,
): { from: string; to: string } | undefined {
  if (!range || !range.includes('..')) return undefined
  const [from, to] = range.split('..')
  if (!INSTANT.test(from) || !INSTANT.test(to)) return undefined
  if (Date.parse(to) <= Date.parse(from)) return undefined
  return { from, to }
}

/** The span a picker writes: whole minutes, UTC. */
export function spanOf(from: Date, to: Date): CustomRange {
  const iso = (date: Date) => `${date.toISOString().slice(0, 16)}Z`
  return `${iso(from)}..${iso(to)}`
}

export const isRange = (value: unknown): value is RangeId =>
  typeof value === 'string' &&
  (PRESETS.some((r) => r.id === value) || customSpan(value) !== undefined)

export function rangeLabel(range: RangeId | undefined): string {
  if (!range || PRESETS.some((r) => r.id === range))
    return PRESETS.find((r) => r.id === (range ?? DEFAULT_RANGE))!.label
  const span = customSpan(range)
  return span
    ? `${formatAbsoluteDateTime(span.from)} to ${formatAbsoluteDateTime(span.to)}`
    : PRESETS.find((r) => r.id === DEFAULT_RANGE)!.label
}

/** The short name a compact control shows. */
export function rangeShort(range: RangeId | undefined): string {
  if (!range || PRESETS.some((r) => r.id === range))
    return range ?? DEFAULT_RANGE
  return 'Custom'
}

/** Each route that reads the range, and the scope it reads it at. A pattern
 * matches a pathname segment by segment; `:name` matches any one segment. Every
 * other route is 'none': it reads no window, so the picker is not shown. */
/** The analysis results' lists in the window (apiary-dashboard#579). */
const RESULT_LISTS = [
  `${RESULTS}/all`,
  `${RESULTS}/performance`,
  ...RESULT_TABS.map((tab) => `${RESULTS}/${tab}`),
]

const TIME_SCOPES: Array<{
  pattern: string
  scope: Exclude<TimeScope, 'none'>
}> = [
  // The explorer and a source's events and timeline: one events read, which takes All time and a custom span.
  { pattern: '/events', scope: 'full' },
  { pattern: '/sources/:ip/events', scope: 'full' },
  { pattern: '/sources/:ip/timeline', scope: 'full' },
  // The payload inventory: one window read, newest first, paged by cursor (APIARY#4091).
  { pattern: '/payloads', scope: 'full' },
  // The overview's KPI strip follows the range (APIARY#426); its lists stay on the last 24 hours, and say so.
  { pattern: '/', scope: 'full' },
  // The alert list: cursor-paged, newest first, in the window (APIARY#426).
  { pattern: '/alerts', scope: 'full' },
  // The kill-chain analytics: rollups keep eight days of hours, so the page reads seven days at most.
  { pattern: '/kill-chain', scope: 'week' },
  // The analysis results: the workbench's runs and each result store's runs, in the window (APIARY#4091).
  { pattern: '/payload-workbench/results', scope: 'full' },
  // Its sub-pages (apiary-dashboard#579); the GPU queue is the queue as it stands, without a window.
  ...RESULT_LISTS.map((pattern) => ({ pattern, scope: 'full' as const })),
  // Sessions and entity timelines: their backend reads take the presets only (All time and a custom span read as 30 days).
  { pattern: '/sources/:ip/sessions', scope: 'presets' },
  { pattern: '/asn/:asn/timeline', scope: 'presets' },
  { pattern: '/campaigns/:cidr/timeline', scope: 'presets' },
  { pattern: '/clusters/:kind/:value/timeline', scope: 'presets' },
  { pattern: '/identities/:id/timeline', scope: 'presets' },
  { pattern: '/ioc/:kind/:value/timeline', scope: 'presets' },
  { pattern: '/networks/:cidr/timeline', scope: 'presets' },
  { pattern: '/payloads/:hash/timeline', scope: 'presets' },
  // Sigma detections (APIARY#4339): the backend keeps 90 days; 1h and 6h read the day.
  { pattern: '/detections', scope: 'presets' },
]

const matches = (pattern: string, pathname: string): boolean => {
  const want = pattern.split('/').filter(Boolean)
  const have = pathname.split('/').filter(Boolean)
  return (
    want.length === have.length &&
    want.every((segment, i) => segment.startsWith(':') || segment === have[i])
  )
}

/** Where a route's time control stands. */
export function timeScopeOf(pathname: string): TimeScope {
  return (
    TIME_SCOPES.find((entry) => matches(entry.pattern, pathname))?.scope ??
    'none'
  )
}

/** The range a route shows when the URL names none: All time where the page's
 * own question is the whole history (the results), the day everywhere else. */
const DEFAULT_RANGES: Array<{ pattern: string; range: PresetId }> = [
  { pattern: '/payload-workbench/results', range: 'all' },
  ...RESULT_LISTS.map((pattern) => ({ pattern, range: 'all' as const })),
  // The alert list was the newest alerts of every age: All time keeps that, the day would hide the older ones.
  { pattern: '/alerts', range: 'all' },
]

export function defaultRangeOf(pathname: string): PresetId {
  return (
    DEFAULT_RANGES.find((entry) => matches(entry.pattern, pathname))?.range ??
    DEFAULT_RANGE
  )
}

/** The backend window for a range: a relative `since` for the presets, `all`
 * for every event, or absolute `from`/`to` for a custom span. */
export type WindowParams = { since: string } | { from: string; to: string }

/** The window a range reads through the events endpoint, which takes all three. */
export function eventWindow(range: string | undefined): WindowParams {
  const span = customSpan(range)
  // The backend reads RFC 3339 (with seconds): the span's minute form is widened here.
  if (span)
    return {
      from: new Date(span.from).toISOString(),
      to: new Date(span.to).toISOString(),
    }
  if (range === 'all') return { since: 'all' }
  return { since: range && WINDOWED.has(range) ? range : DEFAULT_RANGE }
}

/** The presets a 'week' page offers, and the window it reads for a range. */
const WEEK_PRESETS: ReadonlySet<string> = new Set(['1h', '6h', '24h', '7d'])

/** The range a 'week' page shows: its presets as they are, and seven days for
 * All time, 30 days and a custom span (the picker says so). */
export function weekRangeOf(range: string | undefined): PresetId {
  if (range === undefined) return DEFAULT_RANGE
  return WEEK_PRESETS.has(range) ? (range as PresetId) : '7d'
}

/** Whether a 'week' page reads less than the range asks for. */
export function weekCapped(range: string | undefined): boolean {
  return range === 'all' || range === '30d' || customSpan(range) !== undefined
}

/** The window a range reads through an endpoint that only knows the relative
 * presets: All time and a custom span fall back to the widest preset. */
export function presetRange(range: string | undefined): PresetId {
  if (range && WINDOWED.has(range)) return range as PresetId
  return range === 'all' || customSpan(range) ? '30d' : DEFAULT_RANGE
}
