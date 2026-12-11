// Whether a page's deferred reads of an indicator may start. A viewer's
// credential or password indicator page is the admin-only state (its own
// read is refused, APIARY#3976); its deferred panels (related entities, the
// timeline) are refused too, and a deferred read that fails on the server is
// streamed to the browser as a rejected promise with nothing to catch it
// (an uncaught "redacted" error on the page). So they are not started: not by
// the loaders (a full server render) and not by the pages' deferred panels,
// which a browser's first load renders on the server without the loaders
// (lib/pageSsr).
import { sessionUserQuery } from '#/data/resources'
import { isAdminOnlyIocKind } from '#/lib/entities'
import { ensure } from '#/lib/query'
import type { LoaderCache } from '#/lib/query'

export async function mayReadIoc(
  cache: LoaderCache,
  kind: string,
): Promise<boolean> {
  if (!isAdminOnlyIocKind(kind)) return true
  const user = await ensure(cache, sessionUserQuery())
  return !!user?.roles.includes('admin')
}
