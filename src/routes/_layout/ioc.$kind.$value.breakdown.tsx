import { pageSsr } from '#/lib/pageSsr'
import { GroupBreakdown, SkeletonPanels } from '#/components/EntityBlocks'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { usePageQuery } from '#/lib/query'
import { iocMembersQuery, iocQuery } from '#/data/resources'

const parent = getRouteApi('/_layout/ioc/$kind/$value')

export const Route = createFileRoute('/_layout/ioc/$kind/$value/breakdown')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { kind, value } = parent.useParams()
  const ioc = usePageQuery(iocQuery(kind, value))
  const members = usePageQuery(iocMembersQuery(kind, value))
  const rec = ioc?.group
  // A name only sandbox runs recorded has nothing to break down.
  if (ioc?.recordedByRuns)
    return <Banner status="info" title={ioc.recordedByRuns} />
  return rec ? (
    <GroupBreakdown group={rec} networks={{ rows: members?.networks }} />
  ) : (
    <SkeletonPanels />
  )
}
