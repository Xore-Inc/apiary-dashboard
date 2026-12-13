import { pageSsr } from '#/lib/pageSsr'
import { GroupBreakdown, SkeletonPanels } from '#/components/EntityBlocks'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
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
  const rec = usePageQuery(iocQuery(kind, value))?.group
  const members = usePageQuery(iocMembersQuery(kind, value))
  return rec ? (
    <GroupBreakdown group={rec} networks={{ rows: members?.networks }} />
  ) : (
    <SkeletonPanels />
  )
}
