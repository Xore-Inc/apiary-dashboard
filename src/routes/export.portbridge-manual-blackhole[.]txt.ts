// GET /export/portbridge-manual-blackhole.txt — the manual blackhole list the
// VPS firewall puller reads (every five minutes; the body must stay
// byte-identical across the cutover).
//
// Who may read it, and nobody else:
// - the VPS pull, signed with its own Ed25519 service identity
//   (`X-Export-Assertion`, APIARY#4432, src/server/exportIdentity.ts): verified
//   against the registry, bound to this method and path, used once;
// - a signed-in session whose role the query policy allows for `getBlockedIps`;
// - until EXPORT_IDENTITY_MODE=enforce, the retired unsigned bearer
//   (`X-Export-Token` equal to EXPORT_TOKEN), which is logged as a pull
//   enforce would refuse. SERVICE_TOKEN is never accepted here.
// An assertion that does not verify, or one sent with a bearer, is 401 and is
// not retried as anything else. Anything else is 401 (no credentials) or 403
// (signed in, role refused). Every refusal of a machine credential is logged
// with a fixed reason, never the token.
import { createFileRoute } from '@tanstack/react-router'
import { blackholeExport, serveDownload } from '#/data/downloads'
import { authorize } from '#/server/authorize'
import { resolveUser } from '#/server/identity'
import { hasExportToken } from '#/server/exportToken'
import {
  EXPORT_ASSERTION_HEADER,
  exportIdentityMode,
  liveStore,
  looksCompact,
  verifyExportAssertion,
} from '#/server/exportIdentity'
import type { Verdict } from '#/server/exportIdentity'
import { recordNamedEvent } from '#/server/obs'

const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })

const PATH = '/export/portbridge-manual-blackhole.txt'

/** One log line about a machine credential: the reason is one of this tier's
 * fixed texts, the kid only when the registry knows it. */
const logIdentity = (
  request: Request,
  event:
    | 'export_identity_refused'
    | 'export_identity_would_refuse'
    | 'export_identity_ok',
  fields: { reason?: string; kid?: string; credential: string; mode: string },
) =>
  recordNamedEvent(event, {
    ...fields,
    'http.request.method': request.method === 'HEAD' ? 'HEAD' : 'GET',
    'url.path': PATH,
  })

export const Route = createFileRoute('/export/portbridge-manual-blackhole.txt')(
  {
    server: {
      handlers: {
        GET: async ({ request }) => {
          const mode = exportIdentityMode()
          const assertion = request.headers.get(EXPORT_ASSERTION_HEADER)
          const bearer = request.headers.get('x-export-token')
          if (assertion !== null) {
            if (bearer !== null) {
              logIdentity(request, 'export_identity_refused', {
                reason: 'an export assertion sent with a bearer',
                credential: 'assertion+bearer',
                mode,
              })
              return text(401, 'unauthorized')
            }
            // The method is the request's own: Start routes a HEAD to this GET
            // handler, and an assertion for GET must not open it.
            const token = assertion.trim()
            const verdict: Verdict = looksCompact(token)
              ? verifyExportAssertion(
                  token,
                  request.method === 'HEAD' ? 'HEAD' : 'GET',
                  new URL(request.url).pathname,
                  Math.floor(Date.now() / 1000),
                  liveStore(process.env, Date.now(), (variable, problem) =>
                    recordNamedEvent('export_identity_config_invalid', {
                      variable,
                      problem,
                    }),
                  ),
                )
              : { ok: false, reason: 'not a compact JWS' }
            if (!verdict.ok) {
              logIdentity(request, 'export_identity_refused', {
                reason: verdict.reason,
                ...(verdict.kid ? { kid: verdict.kid } : {}),
                credential: 'assertion',
                mode,
              })
              return text(401, 'unauthorized')
            }
            logIdentity(request, 'export_identity_ok', {
              kid: verdict.kid,
              credential: `service:${verdict.caller}`,
              mode,
            })
            return serveDownload(request, blackholeExport(), { session: false })
          }
          if (bearer !== null) {
            if (mode === 'enforce') {
              // Refused as a credential and logged; a signed-in session on the
              // same request is still checked below, as in observe.
              logIdentity(request, 'export_identity_refused', {
                reason: 'bearer-only export pull',
                credential: 'bearer',
                mode,
              })
            } else if (hasExportToken(request)) {
              logIdentity(request, 'export_identity_would_refuse', {
                reason: 'bearer-only export pull',
                credential: 'bearer',
                mode,
              })
              return serveDownload(request, blackholeExport(), {
                session: false,
              })
            }
          }
          const user = await resolveUser(request)
          if (!user) return text(401, 'unauthorized')
          if (authorize('getBlockedIps', user) !== 'allowed')
            return text(403, 'forbidden')
          return serveDownload(request, blackholeExport(), { session: false })
        },
      },
    },
  },
)
