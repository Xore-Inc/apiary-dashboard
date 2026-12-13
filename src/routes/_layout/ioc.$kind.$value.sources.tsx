import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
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
  return (
    <Panel title="Addresses that used it">
      <SourcesTable
        sources={
          usePageQuery(
            iocMembersQuery(parent.useParams().kind, parent.useParams().value),
          )?.members
        }
      />
    </Panel>
  )
}
