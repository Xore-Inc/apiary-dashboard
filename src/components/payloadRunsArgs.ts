// The payload runs view's URL and query arguments, in their own module
// (#578 PR 6): the Sandbox and Analysis runs routes read them in
// validateSearch and their loaders, which are in the entry every page loads.
import type { PayloadRunsQuery } from '#/data/types'
import { browserTimeZone } from '#/lib/browserZone'

/** The `?run=` search parameter: a run id, or nothing. */
export const runParam = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[\w-]{1,200}$/.test(value) ? value : undefined

/** What the view asks the backend for: the run, the kind, the browser's zone. */
export const payloadRunsArgs = (
  search: { run?: string },
  kind?: 'sandbox',
): PayloadRunsQuery => ({
  run: search.run,
  ...(kind && { kind }),
  tz: browserTimeZone(),
})

const VIEWER_TABS = ['processes', 'browser', 'actions'] as const
const VIEWER_VIEWS = [
  'http',
  'connections',
  'dns',
  'threats',
  'files',
  'debug',
] as const

const DETAIL_SECTIONS = [
  'main',
  'signing',
  'dump',
  'files',
  'registry',
  'sync',
  'http',
  'connections',
  'threats',
  'modules',
  'debug',
] as const

/** A whole number from `min` up, or nothing. */
const count = (value: unknown, min: number): number | undefined =>
  (typeof value === 'number' || typeof value === 'string') &&
  value !== '' &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) >= min
    ? Number(value)
    : undefined

/** What was typed in a table's search. */
const typed = (value: unknown): string | undefined =>
  (typeof value === 'string' || typeof value === 'number') && value !== ''
    ? String(value).slice(0, 200)
    : undefined

/** The run viewer's place in the URL (apiary-dashboard#612): the analyzer
 * (`?analyzer=`), the tab (`?tab=`), the bottom panel's view (`?view=`) and
 * the "only important" switch (`?important=1`), the picked process
 * (`?pid=`), its detail's section (`?detail=`) and the behaviour and event
 * shown there (`?behaviour=&event=`); the tab's and the panel's search and
 * page (`?tq=&tp=`, `?vq=&vp=`); the panel's open row, its stream and the
 * threat it was opened from (`?row=&stream=&via=`); the Browser data tab's
 * view of the steps between pages and the picked step (`?nav=&visit=`).
 * Unknown values are dropped. */
export const viewerSearch = (
  search: Record<string, unknown>,
): {
  analyzer?: string
  tab?: (typeof VIEWER_TABS)[number]
  view?: (typeof VIEWER_VIEWS)[number]
  important?: boolean
  pid?: number
  detail?: (typeof DETAIL_SECTIONS)[number]
  behaviour?: string
  event?: number
  tq?: string
  tp?: number
  vq?: string
  vp?: number
  row?: number
  stream?: number
  via?: number
  nav?: 'tree' | 'time'
  visit?: string
} => ({
  analyzer:
    typeof search.analyzer === 'string' &&
    /^[a-z][a-z0-9-]{0,63}$/.test(search.analyzer)
      ? search.analyzer
      : undefined,
  tab: VIEWER_TABS.find((tab) => tab === search.tab),
  view: VIEWER_VIEWS.find((view) => view === search.view),
  important:
    search.important === true ||
    search.important === 1 ||
    search.important === '1'
      ? true
      : undefined,
  pid: count(search.pid, 0),
  detail: DETAIL_SECTIONS.find((section) => section === search.detail),
  behaviour:
    typeof search.behaviour === 'string' &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(search.behaviour)
      ? search.behaviour
      : undefined,
  event: count(search.event, 1),
  tq: typed(search.tq),
  tp: count(search.tp, 1),
  vq: typed(search.vq),
  vp: count(search.vp, 1),
  row: count(search.row, 0),
  stream: count(search.stream, 1),
  via: count(search.via, 0),
  nav: search.nav === 'tree' || search.nav === 'time' ? search.nav : undefined,
  visit:
    typeof search.visit === 'string' && /^n[1-9]\d{0,5}$/.test(search.visit)
      ? search.visit
      : undefined,
})
