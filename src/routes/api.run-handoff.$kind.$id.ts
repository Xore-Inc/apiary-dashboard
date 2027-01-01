// GET /api/run-handoff/$kind/$id?plan= — a run's small bundle, exactly as the
// previewed plan says (APIARY#4700), built by the backend and handed on.
// Administrators only. A plan that changed answers 409, never another bundle.
import { createFileRoute } from '@tanstack/react-router'
import { runHandoffFile, serveDownload } from '#/data/downloads'

export const Route = createFileRoute('/api/run-handoff/$kind/$id')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveDownload(request, runHandoffFile(params.kind, params.id)),
    },
  },
})
