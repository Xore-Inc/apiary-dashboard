// GET /api/live-view/authorize — the session check behind the live view's
// WebSocket (APIARY#4220). server.ts calls it in-process, with the
// per-process LIVE_RELAY_INTERNAL value, before it upgrades a browser's
// socket to the sandbox host's live bridge; from outside it answers 404.
//
// What it decides: a signed-in admin (viewers have no live view), and a token
// the backend minted for this same user that is still inside its connect
// window. The token's signature is the sandbox host's to check (it holds the
// key); this tier only refuses a token that is plainly someone else's.
//
// With `x-live-recheck: 1` (dash#650) it answers only the first part, for a
// socket already open: is this cookie's session still a signed-in admin.
import { createHash } from 'node:crypto'
import { createFileRoute } from '@tanstack/react-router'
import { isAdmin, resolveUser } from '#/server/identity'
import { actorOf } from '#/server/actorAssertion'
import { sidFrom } from '#/server/session'
import { livePayloadOf } from '#/server/liveRelay'

const deny = (status: number, reason: string) =>
  Response.json({ ok: false, reason }, { status })

export async function authorizeLive(request: Request): Promise<Response> {
  const internal = process.env.LIVE_RELAY_INTERNAL
  if (!internal || request.headers.get('x-live-internal') !== internal)
    return new Response('Not Found', { status: 404 })
  const user = await resolveUser(request)
  if (!user) return deny(401, 'sign in to watch a run live')
  if (!isAdmin(user)) return deny(403, 'viewers have no live view access')
  // dash#650: the open socket's periodic question needs only the session;
  // its token was checked when it opened and has expired since.
  if (request.headers.get('x-live-recheck') === '1')
    return Response.json({ ok: true })
  const payload = livePayloadOf(request.headers.get('x-live-token') ?? '')
  if (!payload) return deny(400, 'malformed live view token')
  const username = actorOf(user)?.username ?? user.name
  if (payload.actor !== username)
    return deny(403, 'this live view token was issued to another user')
  if (payload.exp + 30 < Date.now() / 1000)
    return deny(403, 'the live view token has expired; open the view again')
  const session = createHash('sha256')
    .update(sidFrom(request) ?? `user:${username}`)
    .digest('hex')
    .slice(0, 16)
  return Response.json({
    ok: true,
    session,
    run: payload.run,
    route: payload.route,
    mode: payload.mode,
  })
}

export const Route = createFileRoute('/api/live-view/authorize')({
  server: { handlers: { GET: ({ request }) => authorizeLive(request) } },
})
