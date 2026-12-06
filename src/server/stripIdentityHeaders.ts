// APIARY#4422: identity never comes from a browser's headers. The BFF names
// the operator to the backend with its own signed assertion, minted from the
// server-side session (actorAssertion.ts); nothing a browser sends is
// forwarded to the backend (api.ts builds every backend header itself).
// This strips the headers that look like an identity anyway, before any
// handler runs, so no code path (today's or a future one that forwards
// headers by mistake) can read one: the backend's actor and service headers,
// and the identity headers auth proxies set, which nothing in front of this
// dashboard sets. The names are logged (a forged one is an attack worth
// seeing), never the values.
//
// Not stripped, on purpose: `x-export-token` (the VPS blocklist pull's own
// credential, checked by its one route), `x-live-internal` (a per-process
// random value only server.ts's in-process call knows), `x-forwarded-for`
// (Traefik appends the peer; loginLimits reads only its last hop, never as an
// identity) and `cookie` (the session).

/** Exact header names stripped from every browser request. */
export const STRIPPED_IDENTITY_HEADERS: readonly string[] = [
  'x-service-token',
  'x-service-assertion',
  'x-user',
  'x-remote-user',
  'remote-user',
  'x-forwarded-user',
  'x-forwarded-email',
  'x-forwarded-groups',
  'x-forwarded-preferred-username',
  'x-internal',
  'x-apiary-internal',
]

/** Header name prefixes stripped from every browser request. */
export const STRIPPED_IDENTITY_PREFIXES: readonly string[] = ['x-actor-', 'x-auth-request-']

const isIdentityHeader = (name: string): boolean => {
  const lower = name.toLowerCase()
  return STRIPPED_IDENTITY_HEADERS.includes(lower) || STRIPPED_IDENTITY_PREFIXES.some((prefix) => lower.startsWith(prefix))
}

/** Removes every identity-looking header from `headers` in place and returns
 * the names removed (lower case, sorted), never their values. */
export function stripIdentityHeaders(headers: Headers): string[] {
  const found = new Set<string>()
  headers.forEach((_value, name) => {
    if (isIdentityHeader(name)) found.add(name.toLowerCase())
  })
  for (const name of found) headers.delete(name)
  return [...found].sort()
}

/** The request with its identity headers removed, and the names removed. A
 * request whose headers cannot be changed in place (an immutable guard) is
 * copied with clean headers instead. */
export function withoutIdentityHeaders(request: Request): { request: Request; stripped: string[] } {
  try {
    return { request, stripped: stripIdentityHeaders(request.headers) }
  } catch {
    const headers = new Headers(request.headers)
    const stripped = stripIdentityHeaders(headers)
    return { request: new Request(request, { headers }), stripped }
  }
}

/** One JSON line naming what was stripped and where, never a value. Written
 * to stdout like the BFF's other named events when no sink is configured;
 * self-contained, because server.ts loads this file outside the bundle. */
export function logStrippedIdentityHeaders(stripped: readonly string[], path: string): void {
  if (stripped.length === 0) return
  console.warn(JSON.stringify({ '@timestamp': new Date().toISOString(), 'event.category': 'dashboard_app', service: 'dashboard-bff', level: 'warn', 'event.action': 'identity_headers_stripped', 'http.request.headers': stripped, 'url.path': path.slice(0, 512) }))
}
