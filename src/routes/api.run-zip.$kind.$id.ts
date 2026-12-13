// GET /api/run-zip/$kind/$id — a run's whole data as one zip, built by the
// backend (APIARY#4560) and handed on: the record, the AI output, every
// capture and the sample, with a manifest; malicious content encrypted with
// the password `infected`. Administrators only.
import { createFileRoute } from '@tanstack/react-router'
import { runZipFile, serveDownload } from '#/data/downloads'

export const Route = createFileRoute('/api/run-zip/$kind/$id')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serveDownload(request, runZipFile(params.kind, params.id)),
    },
  },
})
