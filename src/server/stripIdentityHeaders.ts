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
// Not stripped, on purpose: `x-service-token` and `x-export-token` (secrets
// compared in constant time by /metrics and the VPS blocklist route; neither
// is ever forwarded to the backend), `x-export-assertion` (the VPS pull's
// signed identity, APIARY#4432: verified by the blocklist route only, read by
// no other route and never forwarded), `x-live-internal` (a per-process
// random value only server.ts's in-process call knows), `x-forwarded-for`
// (Traefik appends the peer; loginLimits reads only its last hop, never as an
// identity) and `cookie` (the session).

/** Exact header names stripped from every browser request. */
export const STRIPPED_IDENTITY_HEADERS: readonly string[] = [
  'x-service-assertion',
  'x-user',
  'x-auth-user',
  'x-webauth-user',
  'x-remote-user',
  'x-remote-email',
  'x-remote-groups',
  'remote-user',
  'x-forwarded-user',
  'x-forwarded-email',
  'x-forwarded-groups',
  'x-forwarded-preferred-username',
  'x-forwarded-access-token',
  'x-internal',
  'x-apiary-internal',
]

/** Header name prefixes stripped from every browser request: the backend's
 * actor headers and the user headers of common auth proxies (oauth2-proxy,
 * Authentik, Cloudflare Access, AWS ALB, Azure App Service, Google IAP). */
export const STRIPPED_IDENTITY_PREFIXES: readonly string[] = [
  'x-actor-',
  'x-auth-request-',
  'x-authentik-',
  'cf-access-',
  'x-amzn-oidc-',
  'x-ms-client-principal',
  'x-goog-authenticated-user-',
]

const isIdentityHeader = (name: string): boolean => {
  const lower = name.toLowerCase()
  return (
    STRIPPED_IDENTITY_HEADERS.includes(lower) ||
    STRIPPED_IDENTITY_PREFIXES.some((prefix) => lower.startsWith(prefix))
  )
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

/** What a log line may say about one stripped request: at most 20 names of
 * at most 64 characters each (the names are attacker-chosen text), and the
 * path with a share link's token cut off. */
export function strippedEventFields(
  stripped: readonly string[],
  path: string,
): Record<string, unknown> {
  const safePath = path.startsWith('/shared/')
    ? '/shared/[token]'
    : path.slice(0, 256)
  return {
    'http.request.headers': stripped
      .slice(0, 20)
      .map((name) => name.slice(0, 64)),
    'http.request.headers_count': stripped.length,
    'url.path': safePath,
  }
}
