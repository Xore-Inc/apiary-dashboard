// GET /api/run-recording/$runId/$analyzerId — one sandbox child's screen
// recording (APIARY#4220), streamed from the mounted backend with the
// browser's Range header passed through, so the report's player can seek.
// Admin only, like the run's other artifacts (APIARY#3976). Nothing is
// buffered: the upstream body is handed to the browser as it arrives.
import { createFileRoute } from '@tanstack/react-router'
import { resolveUser, isAdmin } from '#/server/identity'
import { asApiError } from '#/data/errors'

const RUN = /^run_[0-9a-f]{8,64}$/
const ANALYZERS = new Set(['windows-sandbox', 'linux-sandbox', 'cape'])
const PASSED = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges',
]

const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })

export async function serveRunRecording(
  request: Request,
  runId: string,
  analyzerId: string,
): Promise<Response> {
  // Who asks comes first: without a session or the admin role the answer is the
  // same whatever the path names, so the path's shape tells a stranger nothing.
  const user = await resolveUser(request)
  if (!user) return text(401, 'unauthorized')
  if (!isAdmin(user)) return text(403, 'recordings are admin only')
  if (!RUN.test(runId) || !ANALYZERS.has(analyzerId))
    return text(404, 'no such recording')
  const { streamRunRecording } = await import('#/data/api')
  let upstream: Response
  try {
    upstream = await streamRunRecording(
      runId,
      analyzerId,
      request.headers.get('range'),
      user,
      request.signal,
    )
  } catch (error) {
    const api = asApiError(error)
    if (api) return text(api.status, `${api.endpoint}: ${api.kind}`)
    throw error
  }
  if (upstream.status === 404) return text(404, 'no recording for this run')
  if (upstream.status === 416)
    return new Response(null, {
      status: 416,
      headers: { 'content-range': upstream.headers.get('content-range') ?? '' },
    })
  if (upstream.status !== 200 && upstream.status !== 206)
    return text(502, 'recording unavailable')
  const headers = new Headers({
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    'content-disposition': `inline; filename="${runId}-${analyzerId}.webm"`,
  })
  for (const name of PASSED) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name, value)
  }
  if (headers.get('content-type') !== 'video/webm')
    headers.set('content-type', 'video/webm')
  return new Response(upstream.body, { status: upstream.status, headers })
}

export const Route = createFileRoute('/api/run-recording/$runId/$analyzerId')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveRunRecording(request, params.runId, params.analyzerId),
    },
  },
})
