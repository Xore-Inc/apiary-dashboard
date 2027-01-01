// The analysis results' sub-pages (apiary-dashboard#579) and what each reads
// from its URL. The results were one page whose `?tab=` switched the view
// and whose workbench view read three lists at once; each list is its own
// page now, and the old links land on the page that shows what they named.
export const RESULTS = '/payload-workbench/results'

/** The analyzer tabs, each a page of the paths' runs. */
export const RESULT_TABS = [
  'static',
  'yara',
  'sandbox',
  'ghidra',
  'cape',
  'revdeck',
  'github',
] as const
export type ResultTab = (typeof RESULT_TABS)[number]

export const isResultTab = (value: unknown): value is ResultTab =>
  RESULT_TABS.includes(value as ResultTab)

/** A filter value, `all` (and empty) being no filter. */
export const word = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' && value !== 'all'
    ? value
    : undefined

const pageOf = (value: unknown): number | undefined => {
  const page = Number(value)
  return Number.isInteger(page) && page > 1 ? page : undefined
}

const cursorOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' && value.length <= 2048
    ? value
    : undefined

const flag = (value: unknown): true | undefined =>
  value === true || value === 'true' ? true : undefined

/** An old link that opened the new-run dialog; the pages send it on to the
 * run editor (NewRunAction). */
export type OldNewRunSearch = { new?: true }

/** A runs list's filters and page: the page number, and the backend's
 * cursor when the operator stepped to the page before or after. */
export type RunsListSearch = OldNewRunSearch & {
  path?: string
  status?: string
  page?: number
  cursor?: string
}

export function validateRunsList(
  search: Record<string, unknown>,
): RunsListSearch {
  return {
    path: word(search.path),
    status: word(search.status),
    page: pageOf(search.page),
    cursor: cursorOf(search.cursor),
    new: flag(search.new),
  }
}

/** The GPU queue's status filter and page. */
export type QueueSearch = { status?: string; page?: number; cursor?: string }

export function validateQueue(search: Record<string, unknown>): QueueSearch {
  return {
    status: word(search.status),
    page: pageOf(search.page),
    cursor: cursorOf(search.cursor),
  }
}

/** What the performance page splits each analyzer by (#729). */
export type PerformanceSearch = { by?: 'recipe' | 'kind' | 'size' }

export const validatePerformance = (
  search: Record<string, unknown>,
): PerformanceSearch => ({
  by:
    search.by === 'recipe' || search.by === 'kind' || search.by === 'size'
      ? search.by
      : undefined,
})

/** The operator's own run list (apiary-dashboard#607): archived or every run
 * instead of the active ones, oldest first, only the caller's own, how many,
 * and every listed run selected (the run limit's link). */
export type MyRunsSearch = OldNewRunSearch & {
  runs?: 'archived' | 'all'
  order?: 'oldest'
  mine?: true
  count?: number
  select?: 'all'
}

export function validateMyRuns(search: Record<string, unknown>): MyRunsSearch {
  const count = Number(search.count)
  return {
    new: flag(search.new),
    runs:
      search.runs === 'archived' || search.runs === 'all'
        ? search.runs
        : undefined,
    order: search.order === 'oldest' ? 'oldest' : undefined,
    mine: flag(search.mine),
    count:
      Number.isInteger(count) && count >= 1 && count <= 100 ? count : undefined,
    select: search.select === 'all' ? 'all' : undefined,
  }
}

/** Where a link to the old one-page results goes now: `?tab=<analyzer>` to
 * that analyzer's page, the GPU queue's `queue_status`/`queue_page` to the
 * queue's page, the merged list's `path`/`status`/`page` to every path's
 * runs. Null when the URL already is the operator's run list. */
export type LegacyResultsTarget =
  | { page: 'tab'; tab: ResultTab; search: Record<string, unknown> }
  | { page: 'all' | 'queue' | 'mine'; search: Record<string, unknown> }

export function legacyResultsTarget(
  search: Record<string, unknown>,
): LegacyResultsTarget | null {
  const range = search.range === undefined ? {} : { range: search.range }
  const list = {
    path: word(search.path),
    status: word(search.status),
    page: pageOf(search.page),
  }
  const newRun = flag(search.new) ? { new: true } : {}
  if (isResultTab(search.tab))
    return {
      page: 'tab',
      tab: search.tab,
      search: { ...range, ...list, ...newRun },
    }
  if (list.path || list.status || list.page)
    return { page: 'all', search: { ...range, ...list, ...newRun } }
  if (word(search.queue_status) || pageOf(search.queue_page))
    return {
      page: 'queue',
      search: {
        ...range,
        status: word(search.queue_status),
        page: pageOf(search.queue_page),
      },
    }
  if (search.tab !== undefined)
    return { page: 'mine', search: { ...search, tab: undefined } }
  return null
}
