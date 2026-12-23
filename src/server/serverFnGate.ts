// The gate in front of the server function handler: who the caller is, is
// settled before a byte of the request is decoded. Without a session only the
// public queries (authorize.ts) may be reached, by POST with a JSON body;
// everything else gets one short answer. A write from another origin is
// refused first (origin.ts). Server-only.
import type { SessionUser } from '#/data/types'
import { warnThrottled } from './faults'
import { crossOriginResponse, isSameOriginRequest } from './origin'

/** Where Start serves server functions; the id is the next path segment. */
export const SERVER_FN_PATH = '/_serverFn/'

const short = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })

/** The refusal of a caller without a session. Its text is an `ApiError`
 * message, so the browser reads it as "signed out" (data/errors.ts). */
export const signInRefusal = () => short(401, 'request: 401 expired')

export type Gate =
  /** A signed-in caller: the handler answers as it always did. */
  | { kind: 'signed-in' }
  /** A stranger calling a public query: answered, but never with an error's
   * own text (publicAnswer). */
  | { kind: 'public' }
  | { kind: 'refuse'; response: Response }

export async function gateServerFn(
  request: Request,
  pathname: string,
  publicUrls: readonly string[],
  resolveUser: (request: Request) => Promise<SessionUser | null>,
): Promise<Gate> {
  if (!isSameOriginRequest(request))
    return { kind: 'refuse', response: crossOriginResponse() }
  if (await resolveUser(request)) return { kind: 'signed-in' }
  const [id] = pathname.slice(SERVER_FN_PATH.length).split('/')
  const isPublic =
    publicUrls.includes(SERVER_FN_PATH + id) &&
    request.method === 'POST' &&
    !!request.headers.get('content-type')?.startsWith('application/json')
  return isPublic
    ? { kind: 'public' }
    : { kind: 'refuse', response: signInRefusal() }
}

/** What a stranger gets from a public query: the answer, or for any failure
 * its status alone. What went wrong goes to the server log. */
export async function publicAnswer<T extends { response: Response }>(
  run: () => Promise<T>,
): Promise<T | Response> {
  let result: T
  try {
    result = await run()
  } catch (error) {
    warnThrottled('[serverFn] a public call failed:', error)
    return short(500, 'request failed')
  }
  const { status } = result.response
  if (status < 400) return result
  warnThrottled(
    `[serverFn] a public call answered ${status}:`,
    await result.response
      .clone()
      .text()
      .catch(() => ''),
  )
  return short(status, 'request failed')
}
