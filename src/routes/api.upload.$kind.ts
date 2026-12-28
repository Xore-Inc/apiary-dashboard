// POST /api/upload/sample and /api/upload/tool (APIARY#4222, #4223): an
// operator upload, streamed to the mounted backend as it arrives. Admin only,
// same-origin only (Sec-Fetch-Site or Origin, plus the x-apiary-upload header
// a cross-site form cannot set without a preflight), with the size checked
// from Content-Length and again while the body passes through. The backend
// checks the verified actor, the size and the rate once more and stores the
// file under its SHA-256; nothing is kept here.
import { createFileRoute } from '@tanstack/react-router'
import { resolveUser, isAdmin } from '#/server/identity'
import { asApiError } from '#/data/errors'

const LIMITS: Record<string, number> = {
  sample: 256 * 1024 ** 2,
  tool: 32 * 1024 ** 2,
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  })

export function sameOrigin(request: Request): boolean {
  if (request.headers.get('x-apiary-upload') !== '1') return false
  const site = request.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin'
  const origin = request.headers.get('origin')
  if (!origin) return false
  const host =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** The body, refused past `limit` bytes while it streams. */
function capped(
  body: ReadableStream<Uint8Array>,
  limit: number,
): ReadableStream<Uint8Array> {
  let seen = 0
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength
        if (seen > limit)
          controller.error(new Error('upload larger than its limit'))
        else controller.enqueue(chunk)
      },
    }),
  )
}

export async function serveUpload(
  request: Request,
  kind: string,
): Promise<Response> {
  const limit = LIMITS[kind]
  if (!limit) return json(404, { error: 'no such upload' })
  if (!sameOrigin(request))
    return json(403, { error: 'uploads come from the dashboard itself' })
  const user = await resolveUser(request)
  if (!user) return json(401, { error: 'sign in first' })
  if (!isAdmin(user))
    return json(403, { error: 'uploads are for administrators only' })
  const length = Number(request.headers.get('content-length') ?? 'NaN')
  if (!Number.isInteger(length) || length <= 0)
    return json(411, { error: 'the upload needs a Content-Length' })
  if (length > limit)
    return json(413, {
      error: `the file is larger than ${Math.round(limit / 1024 ** 2)} MiB`,
    })
  if (!request.body) return json(400, { error: 'empty upload' })
  const params = new URL(request.url).searchParams
  const filename = (params.get('filename') ?? '').slice(0, 255)
  const { streamUpload } = await import('#/data/api')
  let upstream: Response
  try {
    upstream = await streamUpload(
      kind === 'sample' ? 'sample' : 'tool',
      filename,
      params.get('submission') ?? '',
      capped(request.body, limit),
      length,
      user,
      request.signal,
    )
  } catch (error) {
    const api = asApiError(error)
    if (api) return json(api.status, { error: `${api.endpoint}: ${api.kind}` })
    throw error
  }
  const body = (await upstream
    .json()
    .catch(() => ({ error: 'the backend answered without JSON' }))) as unknown
  return json(upstream.status, body)
}

/** Any other method: the same session and role answers as an upload (401
 * signed out, 403 for a viewer), then 405 for an administrator. Without it a
 * GET fell through to the app shell (APIARY#4323). */
export async function refuseMethod(request: Request): Promise<Response> {
  const user = await resolveUser(request)
  if (!user) return json(401, { error: 'sign in first' })
  if (!isAdmin(user))
    return json(403, { error: 'uploads are for administrators only' })
  const response = json(405, { error: 'uploads are POST only' })
  response.headers.set('allow', 'POST')
  return response
}

export const Route = createFileRoute('/api/upload/$kind')({
  server: {
    handlers: {
      POST: ({ request, params }) => serveUpload(request, params.kind),
      GET: ({ request }) => refuseMethod(request),
    },
  },
})
