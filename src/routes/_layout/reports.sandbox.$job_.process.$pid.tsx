// /reports/sandbox/{job}/process/{pid}: one process of a Linux sandbox run (APIARY #4102, slice 3).
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { sandboxRunQuery } from '#/data/resources'
import { sandboxReportModel } from '#/lib/runReportModel'
import { flattenProcesses } from '#/lib/runReport'
import { ProcessPage } from '#/components/report/ProcessPage'
import { Text } from '@astryxdesign/core/Text'

export const Route = createFileRoute(
  '/_layout/reports/sandbox/$job_/process/$pid',
)({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const run = await ensure(context, sandboxRunQuery(params.job))
    if (!run) throw notFound()
    return run
  },
  component: SandboxProcessRoute,
  pendingComponent: SandboxProcessRoute,
})

function SandboxProcessRoute() {
  const { job, pid } = Route.useParams()
  const run = usePageQuery(sandboxRunQuery(job))
  if (!run) return null
  const model = sandboxReportModel(run)
  const process = flattenProcesses(model.processes).find(
    (p) => String(p.pid) === pid,
  )
  if (!process)
    return <Text type="supporting">This run has no process with that pid.</Text>
  return <ProcessPage model={model} process={process} />
}
