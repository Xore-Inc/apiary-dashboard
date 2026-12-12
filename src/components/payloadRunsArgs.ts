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

/** The run viewer's place in the URL (apiary-dashboard#612): the analyzer
 * (`?analyzer=`), the tab (`?tab=`), the bottom panel's view (`?view=`) and
 * the "only important" switch (`?important=1`), the picked process
 * (`?pid=`), its full-screen detail's section (`?detail=`) and the behaviour
 * and event its dialog shows (`?behaviour=&event=`). Unknown values are
 * dropped. */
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
  pid: Number.isSafeInteger(Number(search.pid))
    ? Number(search.pid)
    : undefined,
  detail: DETAIL_SECTIONS.find((section) => section === search.detail),
  behaviour:
    typeof search.behaviour === 'string' &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(search.behaviour)
      ? search.behaviour
      : undefined,
  event:
    Number.isSafeInteger(Number(search.event)) && Number(search.event) >= 1
      ? Number(search.event)
      : undefined,
})
