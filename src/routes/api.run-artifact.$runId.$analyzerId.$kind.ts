// GET /api/run-artifact/$runId/$analyzerId/$kind — a sandbox child's PCAP or
// TLS key log (APIARY#4338), streamed from the mounted backend (live_view.rs
// `artifact`, ServeFile). Admin only, like the run's other artifacts
// (APIARY#3976). Nothing is buffered here.
import { createFileRoute } from '@tanstack/react-router'
import { resolveUser, isAdmin } from '#/server/identity'
import { asApiError } from '#/data/errors'

const RUN = /^run_[0-9a-f]{8,64}$/
const ANALYZERS = new Set(['windows-sandbox', 'linux-sandbox'])
const KINDS: Record<string, { type: string; ext: string } | undefined> = { pcap: { type: 'application/vnd.tcpdump.pcap', ext: 'pcap' }, sslkeys: { type: 'text/plain; charset=utf-8', ext: 'sslkeys.log' } }
const text = (status: number, message: string) => new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })

export async function serveRunArtifact(request: Request, runId: string, analyzerId: string, kind: string): Promise<Response> {
  const user = await resolveUser(request)
  if (!user) return text(401, 'unauthorized')
  if (!isAdmin(user)) return text(403, 'captures are admin only')
  const meta = KINDS[kind]
  if (!RUN.test(runId) || !ANALYZERS.has(analyzerId) || !meta) return text(404, 'no such file')
  const { streamRunArtifact } = await import('#/data/api')
  let upstream: Response
  try {
    upstream = await streamRunArtifact(runId, analyzerId, kind, user, request.signal)
  } catch (error) {
    const api = asApiError(error)
    if (api) return text(api.status, `${api.endpoint}: ${api.kind}`)
    throw error
  }
  if (upstream.status === 404) return text(404, (await upstream.text().catch(() => '')).includes('yet') ? 'not kept yet: it is written when the run ends' : 'this run kept no such file')
  if (upstream.status !== 200) return text(502, 'file unavailable')
  const headers = new Headers({
    'content-type': meta.type,
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    'content-disposition': `attachment; filename="${runId}-${analyzerId}.${meta.ext}"`,
  })
  const length = upstream.headers.get('content-length')
  if (length) headers.set('content-length', length)
  return new Response(upstream.body, { status: 200, headers })
}

export const Route = createFileRoute('/api/run-artifact/$runId/$analyzerId/$kind')({
  server: { handlers: { GET: ({ request, params }) => serveRunArtifact(request, params.runId, params.analyzerId, params.kind) } },
})
