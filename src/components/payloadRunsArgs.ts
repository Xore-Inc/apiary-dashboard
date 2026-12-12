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
