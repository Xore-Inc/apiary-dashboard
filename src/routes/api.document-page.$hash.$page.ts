// GET /api/document-page/$hash/$page — the picture of one page of a captured
// PDF file (APIARY#4726), handed through from the backend
// (document_preview.rs). Admin only, like the file itself.
import { createFileRoute } from '@tanstack/react-router'
import { resolveUser, isAdmin } from '#/server/identity'
import { asApiError } from '#/data/errors'

const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })

export async function serveDocumentPage(
  request: Request,
  hash: string,
  page: string,
): Promise<Response> {
  const user = await resolveUser(request)
  if (!user) return text(401, 'unauthorized')
  if (!isAdmin(user)) return text(403, 'document pages are admin only')
  if (!/^([0-9a-f]{32}|[0-9a-f]{64})$/.test(hash) || !/^\d{1,5}$/.test(page))
    return text(404, 'no such page')
  const { streamDocumentPage } = await import('#/data/api')
  let upstream: Response
  try {
    upstream = await streamDocumentPage(hash, page, user, request.signal)
  } catch (error) {
    const api = asApiError(error)
    if (api) return text(api.status, `${api.endpoint}: ${api.kind}`)
    throw error
  }
  if (upstream.status === 404) return text(404, 'no such page')
  if (upstream.status !== 200) return text(502, 'picture unavailable')
  return new Response(upstream.body, {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

export const Route = createFileRoute('/api/document-page/$hash/$page')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveDocumentPage(request, params.hash, params.page),
    },
  },
})
