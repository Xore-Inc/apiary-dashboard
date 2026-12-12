// /reports/sandbox/{job}/area/{area}: one area of a Linux sandbox run report
// (APIARY#4338 addendum 2: the summary links to one page per area).
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { sandboxRunQuery } from '#/data/resources'
import { sandboxReportModel } from '#/lib/runReportModel'
import { RunReportArea } from '#/components/report/RunReport'
import { REPORT_AREAS } from '#/components/report/areas'
import type { ReportArea } from '#/components/report/areas'

export const Route = createFileRoute(
  '/_layout/reports/sandbox/$job_/area/$area',
)({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    if (!(REPORT_AREAS as readonly string[]).includes(params.area))
      throw notFound()
    const run = await ensure(context, sandboxRunQuery(params.job))
    if (!run) throw notFound()
    return run
  },
  component: SandboxReportArea,
  pendingComponent: SandboxReportArea,
})

function SandboxReportArea() {
  const { job, area } = Route.useParams()
  const run = usePageQuery(sandboxRunQuery(job))
  if (!run) return null
  return (
    <RunReportArea model={sandboxReportModel(run)} area={area as ReportArea} />
  )
}
