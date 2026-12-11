import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { ensure } from '#/lib/query'
import { sandboxRunQuery } from '#/data/resources'

// A sandbox result link names the sandbox job, not the payload. The job's
// run says which payload it ran, and that payload's page shows it (epic #25).
export const Route = createFileRoute('/_layout/sandbox/$job')({
  beforeLoad: async ({ params, context }) => {
    const run = await ensure(context, sandboxRunQuery(params.job))
    if (!run?.hash) throw notFound()
    throw redirect({
      href: `/payloads/${encodeURIComponent(run.hash)}/sandbox`,
      statusCode: 301,
    })
  },
})
