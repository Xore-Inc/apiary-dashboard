// /reports/cape/{sha}: the interactive run report for a CAPE detonation (APIARY #4102).
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { capeRawQuery } from '#/data/resources'
import { capeReportModel } from '#/lib/runReportModel'
import { RunReport } from '#/components/report/RunReport'

export const Route = createFileRoute('/_layout/reports/cape/$sha')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const raw = await ensure(context, capeRawQuery(params.sha))
    if (!raw) throw notFound()
    return raw
  },
  component: CapeReportPage,
  pendingComponent: CapeReportPage,
})

function CapeReportPage() {
  const { sha } = Route.useParams()
  const raw = usePageQuery(capeRawQuery(sha))
  if (!raw) return null
  return <RunReport model={capeReportModel(raw, sha)} />
}
