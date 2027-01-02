import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Panel } from '#/components/DashboardBlocks'
import { SourcesTable } from '#/components/EntityBlocks'
import { usePageQuery } from '#/lib/query'
import { iocMembersQuery } from '#/data/resources'

const parent = getRouteApi('/_layout/ioc/$kind/$value')

export const Route = createFileRoute('/_layout/ioc/$kind/$value/sources')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const data = usePageQuery(
    iocMembersQuery(parent.useParams().kind, parent.useParams().value),
  )
  // A name only sandbox runs recorded has no addresses: the backend says so.
  if (data?.recordedByRuns)
    return <Banner status="info" title={data.recordedByRuns} />
  return (
    <Panel title="Addresses that used it">
      <SourcesTable sources={data?.members} />
    </Panel>
  )
}
