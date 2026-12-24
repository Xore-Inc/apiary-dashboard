// The Start instance: middleware every request and server function runs
// behind. A server function call is gated before its body is decoded
// (server/serverFnGate.ts): the same-origin rule first (CSRF), a call that
// can change state must come from a page of this dashboard, through its own
// fetch (lib/reauth.ts), which also sends an expired session back to
// sign-in; then the session. A query's own call
// fetch (data/serverFn.ts `guardedFetch`) replaces this one in Start's client,
// so it wraps the same fetch (#291). Who may run which query is decided
// per call on the server (src/data/backend.ts, src/server/authorize.ts),
// where the query's name is known.
import { createMiddleware, createStart } from '@tanstack/react-start'
import { sessionAwareFetch } from './lib/reauth'

const serverFnGate = createMiddleware({ type: 'request' }).server(
  async ({ next, request, pathname }) => {
    const { SERVER_FN_PATH, gateServerFn, publicAnswer } =
      await import('./server/serverFnGate')
    if (!pathname.startsWith(SERVER_FN_PATH)) return next()
    const [{ resolveUser }, { PUBLIC_SERVER_FN_URLS }] = await Promise.all([
      import('./server/identity'),
      import('./data/queries'),
    ])
    const gate = await gateServerFn(
      request,
      pathname,
      PUBLIC_SERVER_FN_URLS,
      resolveUser,
    )
    if (gate.kind === 'refuse') return gate.response
    return gate.kind === 'public' ? publicAnswer(async () => next()) : next()
  },
)

// APIARY#4422: no identity is ever read from a browser's headers. Anything
// that looks like one (the backend's actor headers, auth-proxy user headers)
// is removed in place before any other middleware or handler sees the
// request (page, server function or server route); the names, never the
// values, are logged as `identity_headers_stripped`. Headers that cannot be
// changed fail closed with a 400 rather than reaching a handler.
const identityHeaders = createMiddleware({ type: 'request' }).server(
  async ({ next, request, pathname }) => {
    const [
      { stripIdentityHeaders, strippedEventFields },
      { recordNamedEvent },
    ] = await Promise.all([
      import('./server/stripIdentityHeaders'),
      import('./server/obs'),
    ])
    let stripped: string[]
    try {
      stripped = stripIdentityHeaders(request.headers)
    } catch {
      throw new Response('bad request', { status: 400 })
    }
    if (stripped.length > 0)
      recordNamedEvent(
        'identity_headers_stripped',
        strippedEventFields(stripped, pathname),
      )
    return next()
  },
)

// Every HTTP request runs inside its Content-Security-Policy nonce's scope
// (lib/cspNonce.server.ts), before anything renders, and is counted and
// timed for /metrics.
const csp = createMiddleware({ type: 'request' }).server(async ({ next }) => {
  const started = performance.now()
  const [{ withCspScope }, { recordRequest }] = await Promise.all([
    import('./lib/cspNonce.server'),
    import('./server/obs'),
  ])
  return withCspScope(next).finally(() =>
    recordRequest(performance.now() - started),
  )
})

export const startInstance = createStart(() => ({
  requestMiddleware: [identityHeaders, csp, serverFnGate],
  serverFns: { fetch: sessionAwareFetch },
}))
