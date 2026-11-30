// /reports/sandbox/{job}: the interactive run report for a Linux sandbox run (APIARY #4102).
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { sandboxRunQuery } from '#/data/resources'
import { sandboxReportModel } from '#/lib/runReportModel'
import { RunReport } from '#/components/report/RunReport'

export const Route = createFileRoute('/_layout/reports/sandbox/$job')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const run = await ensure(context, sandboxRunQuery(params.job))
    if (!run) throw notFound()
    return run
  },
  component: SandboxReportPage,
  pendingComponent: SandboxReportPage,
})

function SandboxReportPage() {
  const { job } = Route.useParams()
  const run = usePageQuery(sandboxRunQuery(job))
  if (!run) return null
  return <RunReport model={sandboxReportModel(run)} />
}
