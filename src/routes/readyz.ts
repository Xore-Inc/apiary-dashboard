// GET /readyz — can this dashboard serve, given the backend it is deployed
// against? 200 when every configured listener publishes a supported
// contract version, 503 otherwise (src/server/backendContract.ts). Everyone
// gets that yes or no; which listener and why is for a caller with the
// service token in `x-service-token`, and goes to the log when not ready.
//
// Distinct from /healthz on purpose: that is liveness, constant, and never
// touches the upstream, so a backend outage or an incompatible backend
// release cannot get a healthy dashboard container restarted. Wire this to
// a deploy gate or an operator, not to a restart policy. Unauthenticated
// like /healthz; no answer ever carries a backend URL.
import { createFileRoute } from '@tanstack/react-router'
import { checkBackendContract } from '#/server/backendContract'
import { warnThrottled } from '#/server/faults'
import { hasServiceToken } from '#/server/serviceTokenHeader'

export const Route = createFileRoute('/readyz')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const status = await checkBackendContract()
        if (!status.ok)
          warnThrottled('[readyz] not ready:', JSON.stringify(status))
        return Response.json(
          hasServiceToken(request) ? status : { ok: status.ok },
          {
            status: status.ok ? 200 : 503,
            headers: { 'cache-control': 'no-store' },
          },
        )
      },
    },
  },
})
