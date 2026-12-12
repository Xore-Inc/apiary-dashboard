// /reports/cape/{sha}/area/{area}: one area of a CAPE run report
// (APIARY#4338 addendum 2: the summary links to one page per area).
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { capeRawQuery } from '#/data/resources'
import { capeReportModel } from '#/lib/runReportModel'
import { RunReportArea } from '#/components/report/RunReport'
import { REPORT_AREAS } from '#/components/report/areas'
import type { ReportArea } from '#/components/report/areas'

export const Route = createFileRoute('/_layout/reports/cape/$sha_/area/$area')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    if (!(REPORT_AREAS as readonly string[]).includes(params.area))
      throw notFound()
    const raw = await ensure(context, capeRawQuery(params.sha))
    if (!raw) throw notFound()
    return raw
  },
  component: CapeReportArea,
  pendingComponent: CapeReportArea,
})

function CapeReportArea() {
  const { sha, area } = Route.useParams()
  const raw = usePageQuery(capeRawQuery(sha))
  if (!raw) return null
  return (
    <RunReportArea
      model={capeReportModel(raw, sha)}
      area={area as ReportArea}
    />
  )
}
