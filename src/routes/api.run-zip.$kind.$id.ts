// GET /api/run-zip/$kind/$id — a run report's data as one zip (APIARY#4146):
// the report, the local-LLM output and the dropped-file metadata for any
// signed-in user, the captures for administrators, and with `?token=` (a
// one-time grant from prepareRunZip) the sample too, AES-256 encrypted.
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
