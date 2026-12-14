// GET /api/live-feed/$runId/$analyzerId — the live workspace's data feed
// (APIARY#4338) as Server-Sent Events.
//
// The backend mints a feed token for the signed-in caller (live_view.rs
// `create_feed_session`: anyone who may read the run, a viewer only their own
// runs); the sandbox host's live bridge checks it and streams the run's live
// events (sandbox/live/live_feed.py); src/server/liveSocket.ts relays them
// with backpressure. The first frame is `event: grant` (what the caller may
// do: control mode, add-time cap, whether they may control); then one `data:`
// frame per host event. When the run ends the host says `{"k":"end"}` and
// closes. EventSource reopens a dropped stream; the host replays the run from
// its start, and the page resets on the host's `hello`.
//
// THE GATE: the same admission as /api/live (a global cap plus per-session
// and per-address caps), since a feed holds its slot for the page's life.
import { createFileRoute } from '@tanstack/react-router'
import { admissionGate, envInt } from '#/server/admission'
import type { Holder } from '#/server/admission'
import { resolveUser } from '#/server/identity'
import { sameAccess, watchSession } from '#/server/sessionWatch'
import { clientIp } from '#/server/loginLimits'
import { sidFrom } from '#/server/session'
import { asApiError } from '#/data/errors'

const RUN = /^run_[0-9a-f]{8,64}$/
const ROUTES = new Set(['windows-sandbox', 'linux-sandbox', 'cape'])
const feeds = admissionGate(envInt('LIVE_FEED_MAX_STREAMS', 32))
const PER_SESSION = envInt('LIVE_FEED_MAX_STREAMS_PER_SESSION', 4)
const SSE = {
  'content-type': 'text/event-stream',
  'cache-control': 'no-store',
  connection: 'keep-alive',
  'x-accel-buffering': 'no',
}
const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })

function holders(request: Request): Holder[] {
  const out: Holder[] = []
  const sid = sidFrom(request)
  if (sid)
    out.push({
      key: `feed-session:${sid}`,
      limit: PER_SESSION,
      reason: 'stream-per-session',
    })
  const ip = clientIp(request)
  if (ip !== 'unknown')
    out.push({
      key: `feed-ip:${ip}`,
      limit: PER_SESSION * 4,
      reason: 'stream-per-ip',
    })
  return out
}

export async function serveLiveFeed(
  request: Request,
  runId: string,
  analyzerId: string,
): Promise<Response> {
  const user = await resolveUser(request)
  if (!user) return text(401, 'sign in to open the live workspace')
  if (!RUN.test(runId) || !ROUTES.has(analyzerId))
    return text(404, 'no such live run')
  const release = feeds.admit(holders(request))
  if (release instanceof Response) return release
  request.signal.addEventListener('abort', release, { once: true })
  try {
    const { liveFeedGrant } = await import('#/data/api')
    const grant = await liveFeedGrant(runId, analyzerId, user)
    const { openFeed } = await import('#/server/liveSocket')
    const facts = {
      run_id: grant.run_id,
      analyzer_id: grant.analyzer_id,
      control_mode: grant.control_mode,
      may_control: grant.may_control,
      extend_max_seconds: grant.extend_max_seconds,
      idle_fallback_seconds: grant.idle_fallback_seconds,
      duration_seconds: grant.duration_seconds,
      session_ends_at: grant.session_ends_at,
      automation_profile: grant.automation_profile,
    }
    const body = await openFeed(
      grant.token,
      [`event: grant\ndata: ${JSON.stringify(facts)}\n\n`],
      request.signal,
    )
    const reader = body.getReader()
    let ended = false
    let unwatch = () => {}
    const relayed = new ReadableStream<Uint8Array>({
      start(controller) {
        // dash#650: the feed ends once the session does, or its role changes.
        unwatch = watchSession(
          async () => sameAccess(user, await resolveUser(request)),
          () => {
            if (ended) return
            ended = true
            release()
            void reader.cancel().catch(() => {})
            try {
              controller.close()
            } catch {
              /* already closed */
            }
          },
        )
      },
      async pull(controller) {
        const { done, value } = await reader.read()
        if (ended) return
        if (done) {
          ended = true
          unwatch()
          release()
          controller.close()
          return
        }
        controller.enqueue(value)
      },
      cancel() {
        ended = true
        unwatch()
        release()
        void reader.cancel()
      },
    })
    return new Response(relayed, { headers: SSE })
  } catch (error) {
    release()
    if (request.signal.aborted) return new Response(null, { status: 499 })
    const api = asApiError(error)
    if (api) return text(api.status, api.message)
    const reason =
      error instanceof Error ? error.message : 'the live feed is unavailable'
    // A refusal from the host (run over, kill switch, busy) is not a server fault.
    return text(409, reason)
  }
}

export const Route = createFileRoute('/api/live-feed/$runId/$analyzerId')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveLiveFeed(request, params.runId, params.analyzerId),
    },
  },
})
