// /reports/cape/{sha}/process/{pid}: one process of a CAPE run (APIARY #4102, slice 3).
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { capeRawQuery } from '#/data/resources'
import { capeReportModel } from '#/lib/runReportModel'
import { flattenProcesses } from '#/lib/runReport'
import { ProcessPage } from '#/components/report/ProcessPage'
import { Text } from '@astryxdesign/core/Text'

export const Route = createFileRoute(
  '/_layout/reports/cape/$sha_/process/$pid',
)({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const raw = await ensure(context, capeRawQuery(params.sha))
    if (!raw) throw notFound()
    return raw
  },
  component: CapeProcessRoute,
  pendingComponent: CapeProcessRoute,
})

function CapeProcessRoute() {
  const { sha, pid } = Route.useParams()
  const raw = usePageQuery(capeRawQuery(sha))
  if (!raw) return null
  const model = capeReportModel(raw, sha)
  const process = flattenProcesses(model.processes).find(
    (p) => String(p.pid) === pid,
  )
  if (!process)
    return <Text type="supporting">This run has no process with that pid.</Text>
  return <ProcessPage model={model} process={process} />
}
