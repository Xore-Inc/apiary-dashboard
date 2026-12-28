// GET /api/run-export/$kind/$id/$name — a run's STIX bundle, MISP event or
// ATT&CK Navigator layer, built by the backend (apiary-dashboard#727) and
// handed on. Any signed-in reader: what the report page shows.
import { createFileRoute } from '@tanstack/react-router'
import { runExportFile, serveDownload } from '#/data/downloads'

export const Route = createFileRoute('/api/run-export/$kind/$id/$name')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveDownload(
          request,
          runExportFile(params.kind, params.id, params.name),
        ),
    },
  },
})
