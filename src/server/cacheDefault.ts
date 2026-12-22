// What a response may be cached as when its route says nothing (dash#721).
// Everything this tier answers from a session is personal: a page, a server
// function, an error, a redirect. A route or a static file that may be kept
// says so itself; all else is private and never stored.
export const PRIVATE_CACHE = 'private, no-store'

export function privateByDefault(response: Response): Response {
  if (response.headers.has('cache-control')) return response
  const headers = new Headers(response.headers)
  headers.set('cache-control', PRIVATE_CACHE)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
