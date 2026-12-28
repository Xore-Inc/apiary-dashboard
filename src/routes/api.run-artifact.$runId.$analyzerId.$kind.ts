// GET /api/run-artifact/$runId/$analyzerId/$kind — a sandbox child's PCAP or
// TLS key log (APIARY#4338), streamed from the mounted backend (live_view.rs
// `artifact`, ServeFile). Admin only, like the run's other artifacts
// (APIARY#3976). Nothing is buffered here. A file the run did not keep
// answers the backend's 404 as it is: `{error, state}` (dash#619).
//
// Addendum 2: the recorded replay (`feed`, `stream-<conn>`), the web-page
// analysis (`webpages`, `bodies` with the browser's Range passed through, so
// one body is read out of the run's bodies file) and screen frames (`shot-NN`).
import { createFileRoute } from '@tanstack/react-router'
import { resolveUser, isAdmin } from '#/server/identity'
import { asApiError } from '#/data/errors'

const RUN = /^run_[0-9a-f]{8,64}$/
// CAPE serves its recorded replay (`feed`, `stream-<conn>`, APIARY#4429); the
// backend answers its 404 for the kinds a CAPE run does not keep here.
const ANALYZERS = new Set(['windows-sandbox', 'linux-sandbox', 'cape'])
const KINDS: Record<
  string,
  { type: string; ext: string; inline?: boolean } | undefined
> = {
  pcap: { type: 'application/vnd.tcpdump.pcap', ext: 'pcap' },
  sslkeys: { type: 'text/plain; charset=utf-8', ext: 'sslkeys.log' },
  feed: { type: 'application/x-ndjson', ext: 'feed.jsonl', inline: true },
  webpages: { type: 'application/json', ext: 'webpages.json', inline: true },
  bodies: { type: 'application/octet-stream', ext: 'bodies.bin' },
}

/** The kind's served form, or undefined for anything else. */
export function kindOf(
  kind: string,
): { type: string; ext: string; inline?: boolean } | undefined {
  if (KINDS[kind]) return KINDS[kind]
  if (/^stream-(tcp|udp)-[0-9a-f]{14}$/.test(kind))
    return { type: 'application/json', ext: `${kind}.json`, inline: true }
  if (/^shot-\d{2}$/.test(kind))
    return { type: 'image/png', ext: `${kind}.png`, inline: true }
  return undefined
}
const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })

export async function serveRunArtifact(
  request: Request,
  runId: string,
  analyzerId: string,
  kind: string,
): Promise<Response> {
  const user = await resolveUser(request)
  if (!user) return text(401, 'unauthorized')
  if (!isAdmin(user)) return text(403, 'captures are admin only')
  const meta = kindOf(kind)
  if (!RUN.test(runId) || !ANALYZERS.has(analyzerId) || !meta)
    return text(404, 'no such file')
  const { streamRunArtifact } = await import('#/data/api')
  let upstream: Response
  try {
    upstream = await streamRunArtifact(
      runId,
      analyzerId,
      kind,
      user,
      request.signal,
      request.headers.get('range'),
    )
  } catch (error) {
    const api = asApiError(error)
    if (api) return text(api.status, `${api.endpoint}: ${api.kind}`)
    throw error
  }
  // The backend's reason ({error, state}: not_captured or pending), handed on
  // unchanged for the page to show (dash#619).
  if (upstream.status === 404)
    return new Response(upstream.body, {
      status: 404,
      headers: {
        'content-type':
          upstream.headers.get('content-type') ?? 'application/json',
        'cache-control': 'private, no-store',
      },
    })
  if (upstream.status === 416)
    return new Response(null, {
      status: 416,
      headers: { 'content-range': upstream.headers.get('content-range') ?? '' },
    })
  if (upstream.status !== 200 && upstream.status !== 206)
    return text(502, 'file unavailable')
  const headers = new Headers({
    'content-type': meta.type,
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    'content-disposition': `${meta.inline ? 'inline' : 'attachment'}; filename="${runId}-${analyzerId}.${meta.ext}"`,
  })
  for (const name of [
    'content-length',
    'content-range',
    'accept-ranges',
    // What a note on this file is written on (APIARY#4666).
    'x-artifact-revision',
  ]) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(upstream.body, { status: upstream.status, headers })
}

export const Route = createFileRoute(
  '/api/run-artifact/$runId/$analyzerId/$kind',
)({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveRunArtifact(request, params.runId, params.analyzerId, params.kind),
    },
  },
})
