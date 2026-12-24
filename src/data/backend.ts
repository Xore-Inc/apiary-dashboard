// The one funnel every server function (src/data/queries.ts) calls: the
// request's signed-in user, then the live adapter that answers the query
// (src/data/api.ts), behind the same authorization decision for every one.
// Server-only; the browser never loads it.
import { ApiError } from './errors'
import { liveQuery, liveQueryNames } from './api'
import type { Queries } from './queries.contract'
import type { SessionUser } from './types'

/** The queries, by name. */
export type QueryName = keyof Queries
/** What answers every query: the live adapters. */
export type Backend = Queries

/** Every query the pages can make. */
export const queryNames = (): QueryName[] => liveQueryNames() as QueryName[]

/** The caller: a signed-in user, nobody (null), or the trusted internal
 * caller (undefined: a route that checks its own token), which is not
 * checked. */
export type Caller = SessionUser | null | undefined

/** One call from a server function: by name, with its arguments, for the
 * request's signed-in user. */
/** A browser's server-function call, as opposed to a page's server render. */
const isServerFnCall = (request: Request) =>
  new URL(request.url).pathname.startsWith('/_serverFn/')

export async function runForRequest(
  name: string,
  args: unknown[],
): Promise<unknown> {
  const [
    { getRequest, getResponseStatus, setResponseStatus },
    { resolveUser },
  ] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('#/server/identity'),
  ])
  const request = getRequest()
  const user = await resolveUser(request)
  const live = liveQuery(
    name,
    user,
    request.headers.get('x-request-id') || undefined,
  )
  if (!live) throw new Error(`unknown query ${name}`)
  try {
    return await live(...args)
  } catch (error) {
    // The refusal is the response's status too (401, 403, 502, …), as the
    // real backend answers it, not only a message in the payload. Two
    // exceptions, both only for a page's server render (a server-function
    // call keeps the status):
    // - a missing session: the call is the shell's own read (who is signed
    //   in, which preferences), the shell reads the refusal as "signed out",
    //   and the page answers its own status (the guard's 307 to sign-in, the
    //   sign-in pages' 200), not a 401;
    // - a role refusal: a viewer's admin-only read on a page. The page is
    //   allowed to a viewer (docs/migration/authorization-matrix.md: a page is
    //   navigation, the refusal belongs to the query), so it answers the
    //   page with its "needs the admin role" state at 200, not a 403 link.
    //   The 200 is set, not left unset: the read's error fails the route's
    //   match, which the router alone answers with a 500 (v0.1.76 did). A
    //   status an earlier read of the same render already set (a 502) stands.
    if (error instanceof ApiError) {
      const pageRender = !isServerFnCall(request)
      if (pageRender && error.kind === 'forbidden') {
        if (getResponseStatus() === 200) setResponseStatus(200)
      } else if (!(pageRender && error.kind === 'expired'))
        setResponseStatus(error.status)
    } else if (!user && isServerFnCall(request)) {
      // A stranger's call that broke: a failure by its status, so the gate
      // answers it with that alone (server/serverFnGate.ts).
      setResponseStatus(500)
    }
    throw error
  }
}
