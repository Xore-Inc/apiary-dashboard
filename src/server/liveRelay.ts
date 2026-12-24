// The live view's WebSocket relay (APIARY#4220). server.ts serves
// GET /api/live-view as a WebSocket and relays it, byte for byte, to the
// sandbox host's live bridge over a unix socket mounted into this container
// (APIARY sandbox/live/live_bridge.py). The bridge is the one that checks the
// token's signature, the run and the kill switch and filters input; this tier
// adds the browser-facing gate in front of it: same origin, a signed-in admin
// whose own token it is (routes/api.live-view.authorize.ts), and caps on
// concurrent sessions.
//
// The token rides in the WebSocket subprotocol list (`apiary-live.v1, <token>`)
// so it never appears in a URL or an access log. The answer selects only
// `apiary-live.v1`.
//
// Imported by server.ts: no TanStack or app modules here (Dockerfile COPY list).
import { watchSession } from './sessionWatch'
import type { StillAllowed } from './sessionWatch'

export const LIVE_PATH = '/api/live-view'
export const LIVE_PROTOCOL = 'apiary-live.v1'
const TOKEN = /^[A-Za-z0-9_-]{16,1800}\.[A-Za-z0-9_-]{16,128}$/

/** The token's payload as the backend wrote it, unverified (the host verifies). */
export interface LivePayload {
  run: string
  route: string
  actor: string
  mode: string
  exp: number
}

export function livePayloadOf(token: string): LivePayload | null {
  if (!TOKEN.test(token)) return null
  try {
    const body = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const json = JSON.parse(
      Buffer.from(body, 'base64').toString('utf8'),
    ) as Record<string, unknown>
    if (
      typeof json.run !== 'string' ||
      typeof json.actor !== 'string' ||
      typeof json.exp !== 'number' ||
      typeof json.route !== 'string' ||
      typeof json.mode !== 'string'
    )
      return null
    return {
      run: json.run,
      route: json.route,
      actor: json.actor,
      mode: json.mode,
      exp: json.exp,
    }
  } catch {
    return null
  }
}

/** The token from `Sec-WebSocket-Protocol: apiary-live.v1, <token>`, or null. */
export function tokenFromProtocols(header: string | null): string | null {
  const parts = (header ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length !== 2 || parts[0] !== LIVE_PROTOCOL || !TOKEN.test(parts[1]))
    return null
  return parts[1]
}

/** The page's own origin: EXTERNAL_URL behind the proxy, else the request's host. */
export function sameOrigin(
  request: Request,
  external = process.env.EXTERNAL_URL,
): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    const from = new URL(origin)
    if (external && from.origin === new URL(external).origin) return true
    return from.host === new URL(request.url).host
  } catch {
    return false
  }
}

export type LiveAuth = (
  request: Request,
  token: string,
) => Promise<
  { ok: true; session: string } | { ok: false; status: number; reason: string }
>

type Upstream = {
  write: (data: Uint8Array | string) => number
  end: () => void
}

type Ws = {
  data: LiveData
  send: (data: Uint8Array) => number
  close: (code?: number, reason?: string) => void
}

export interface LiveData {
  token: string
  session: string
  /** Asked while the socket is open (dash#650): no ends it. */
  stillAllowed?: StillAllowed
  unwatch?: () => void
  upstream?: Upstream
  ready: boolean
  closed: boolean
  hello: Uint8Array
  toBridge: Uint8Array[]
  /** Taken only to say why there is no picture, then closed. */
  turnedAway?: string
}

const MAX_TOTAL = Number(process.env.LIVE_MAX_SESSIONS ?? 8)
const MAX_PER_SESSION = Number(process.env.LIVE_MAX_SESSIONS_PER_SESSION ?? 2)
const MAX_EARLY_BYTES = 64 * 1024
const open = new Map<string, number>()
let total = 0

const take = (session: string) => {
  total += 1
  open.set(session, (open.get(session) ?? 0) + 1)
}
const give = (session: string) => {
  total = Math.max(0, total - 1)
  const left = (open.get(session) ?? 1) - 1
  if (left > 0) open.set(session, left)
  else open.delete(session)
}

/** WebSocket close code for a session that ended or lost its live view
 * access while the socket was open (dash#650). Final: the page does not
 * reconnect (lib/liveView.ts). */
export const CLOSE_SIGNED_OUT = 4401

/** WebSocket close code for one view more than allowed (dash#814). Final; the
 * reason is shown to the person. A refused upgrade could not say it: the
 * browser only sees a socket that never opened. */
export const CLOSE_TOO_MANY = 4429

/** WebSocket close code the browser reads as "the server is restarting, try again" (RFC 6455 1012). */
export const CLOSE_RESTARTING = 1012
const sockets = new Set<Ws>()
let draining = false

/**
 * The process was told to stop (a redeploy, SIGTERM): no new live views, and
 * every open one is closed with 1012 so the page reconnects with a fresh
 * grant instead of watching a dead socket (APIARY#4324: a recreate of this
 * container ended a live view 9 s after it began, with no close frame, while
 * PID 1 sat out docker's 10 s stop grace). Returns how many were closed.
 */
export function drainLive(): number {
  draining = true
  const live = [...sockets]
  for (const ws of live) {
    ws.data.closed = true
    try {
      ws.data.upstream?.end()
    } catch {
      /* already gone */
    }
    try {
      ws.close(CLOSE_RESTARTING, 'dashboard restarting')
    } catch {
      /* already closed */
    }
  }
  return live.length
}

const refuse = (status: number, reason: string) =>
  new Response(reason, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })

/** The upgrade: undefined when the socket was taken over, else the refusal. */
export async function upgradeLive(
  request: Request,
  server: {
    upgrade: (
      request: Request,
      options: { data: LiveData; headers: Record<string, string> },
    ) => boolean
  },
  authorize: LiveAuth,
  /** dash#650: is the session behind this request still allowed to watch?
   * Asked every WATCH_INTERVAL_MS while the socket is open. */
  recheck?: (request: Request) => Promise<boolean>,
): Promise<Response | undefined> {
  if (
    request.method !== 'GET' ||
    request.headers.get('upgrade')?.toLowerCase() !== 'websocket'
  )
    return refuse(426, 'the live view is a WebSocket')
  if (!sameOrigin(request)) return refuse(403, 'cross-origin live view refused')
  const token = tokenFromProtocols(
    request.headers.get('sec-websocket-protocol'),
  )
  if (!token) return refuse(400, 'no live view token')
  const auth = await authorize(request, token)
  if (!auth.ok) return refuse(auth.status, auth.reason)
  if (draining)
    return refuse(
      503,
      'this dashboard instance is restarting; try again in a moment',
    )
  const turnedAway =
    total >= MAX_TOTAL
      ? `This server already shows ${MAX_TOTAL} live views, its most. Close one, then open this page again.`
      : (open.get(auth.session) ?? 0) >= MAX_PER_SESSION
        ? `You already have ${MAX_PER_SESSION} live views open, the most for one sign-in. Close one, then reload.`
        : undefined
  const data: LiveData = {
    token,
    session: auth.session,
    ...(recheck ? { stillAllowed: () => recheck(request) } : {}),
    ...(turnedAway ? { turnedAway } : {}),
    ready: false,
    closed: false,
    hello: new Uint8Array(),
    toBridge: [],
  }
  if (
    server.upgrade(request, {
      data,
      headers: {
        'Sec-WebSocket-Protocol': LIVE_PROTOCOL,
        'Cache-Control': 'no-store',
      },
    })
  ) {
    // One turned away holds no place.
    if (!turnedAway) take(auth.session)
    return undefined
  }
  return refuse(400, 'WebSocket upgrade failed')
}

const concat = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** Writes what the bridge has not taken yet; keeps the rest for drain. */
function pump(d: LiveData) {
  const up = d.upstream
  if (!up) return
  while (d.toBridge.length) {
    const chunk = d.toBridge[0]
    const n = up.write(chunk)
    if (n >= chunk.length) d.toBridge.shift()
    else {
      d.toBridge[0] = chunk.subarray(Math.max(0, n))
      return
    }
  }
}

/** The bridge's first line: "OK <mode> <seconds>" or "ERR <code> <reason>". */
export function parseHello(
  line: string,
): { ok: true; mode: string } | { ok: false; reason: string } {
  const [word, code = '', ...rest] = line.trim().split(' ') as [
    string,
    string | undefined,
    ...string[],
  ]
  if (word === 'OK') return { ok: true, mode: code || 'view' }
  return {
    ok: false,
    reason: `${code || 'refused'}: ${rest.join(' ') || 'refused by the live bridge'}`,
  }
}

export function liveWebSocket(
  socketPath = process.env.APIARY_LIVE_SOCKET ?? '/run/apiary-live/bridge.sock',
) {
  const finish = (ws: Ws, code: number, reason: string) => {
    ws.data.unwatch?.()
    if (ws.data.closed) return
    ws.data.closed = true
    try {
      ws.data.upstream?.end()
    } catch {
      /* already gone */
    }
    ws.close(code, reason.slice(0, 120))
  }
  return {
    maxPayloadLength: 64 * 1024,
    idleTimeout: 120,
    backpressureLimit: 8 * 1024 * 1024,
    open(ws: Ws) {
      if (ws.data.turnedAway) {
        ws.data.closed = true
        ws.close(CLOSE_TOO_MANY, ws.data.turnedAway)
        return
      }
      sockets.add(ws)
      if (ws.data.stillAllowed)
        ws.data.unwatch = watchSession(ws.data.stillAllowed, () =>
          finish(
            ws,
            CLOSE_SIGNED_OUT,
            'the session ended or lost live view access',
          ),
        )
      Bun.connect({
        unix: socketPath,
        socket: {
          open(sock) {
            ws.data.upstream = sock
            sock.write(`APIARY-LIVE/1 ${ws.data.token}\n`)
          },
          data(_sock, chunk: Uint8Array) {
            if (ws.data.closed) return
            if (ws.data.ready) {
              ws.send(chunk)
              return
            }
            const buf = concat(ws.data.hello, chunk)
            const nl = buf.indexOf(10)
            if (nl < 0) {
              if (buf.length > 4096)
                finish(ws, 1011, 'live bridge answered garbage')
              else ws.data.hello = buf
              return
            }
            const hello = parseHello(
              new TextDecoder().decode(buf.subarray(0, nl)),
            )
            if (!hello.ok) return finish(ws, 4403, hello.reason)
            ws.data.ready = true
            ws.data.hello = new Uint8Array()
            const rest = buf.subarray(nl + 1)
            if (rest.length) ws.send(rest)
            pump(ws.data)
          },
          drain() {
            pump(ws.data)
          },
          close() {
            finish(ws, 1000, 'live session ended')
          },
          error() {
            finish(ws, 1011, 'live bridge error')
          },
          connectError() {
            finish(ws, 1011, 'live view bridge unreachable')
          },
        },
      }).catch(() => finish(ws, 1011, 'live view bridge unreachable'))
    },
    message(ws: Ws, message: string | Uint8Array) {
      if (ws.data.closed) return
      const bytes =
        typeof message === 'string'
          ? new TextEncoder().encode(message)
          : message
      ws.data.toBridge.push(bytes)
      if (!ws.data.ready) {
        if (
          ws.data.toBridge.reduce((n, c) => n + c.length, 0) > MAX_EARLY_BYTES
        )
          finish(ws, 1008, 'too much input before the session opened')
        return
      }
      pump(ws.data)
    },
    close(ws: Ws) {
      sockets.delete(ws)
      ws.data.unwatch?.()
      if (!ws.data.closed) {
        ws.data.closed = true
        try {
          ws.data.upstream?.end()
        } catch {
          /* already gone */
        }
      }
      if (!ws.data.turnedAway) give(ws.data.session)
    },
  }
}
