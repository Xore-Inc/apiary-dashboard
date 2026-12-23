// GET /metrics: this tier's Prometheus series (src/server/obs.ts). The
// tier faces the internet through Traefik, so the exposition needs the
// shared service token in `x-service-token`; only an instance that booted
// with the explicit development override (no token at all) serves it open.
import { createFileRoute } from '@tanstack/react-router'
import { hasServiceToken } from '#/server/serviceTokenHeader'

export const Route = createFileRoute('/metrics')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!hasServiceToken(request))
          return new Response('unauthorized', { status: 401 })
        const { renderMetrics } = await import('#/server/obs')
        return new Response(renderMetrics(), {
          headers: {
            'content-type': 'text/plain; version=0.0.4',
            'cache-control': 'no-store',
          },
        })
      },
    },
  },
})
