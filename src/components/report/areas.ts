// The run report's areas, in their own module (#578 PR 6): the area routes'
// loaders check them, and a loader is in the entry every page loads, so
// importing them from RunReport.tsx pulled the whole report into it.

/** The report's areas (APIARY#4338 addendum 2): one page each, linked from the summary. */
export const REPORT_AREAS = [
  'summary',
  'processes',
  'network',
  'iocs',
  'attack',
  'graph',
  'config',
  'sigma',
  'actions',
  'downloads',
] as const
export type ReportArea = (typeof REPORT_AREAS)[number]
