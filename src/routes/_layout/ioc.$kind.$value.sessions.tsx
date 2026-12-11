import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { SessionsTable } from '#/components/EntityBlocks'
import { usePageQuery } from '#/lib/query'
import { iocQuery } from '#/data/resources'
import { formatNumber } from '#/lib/format'

const parent = getRouteApi('/_layout/ioc/$kind/$value')

export const Route = createFileRoute('/_layout/ioc/$kind/$value/sessions')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const ioc = usePageQuery(
    iocQuery(parent.useParams().kind, parent.useParams().value),
  )
  // APIARY#4075: the list is the newest page; the title says how many there are.
  const title =
    ioc && ioc.sessionsTotal > ioc.sessions.length
      ? `Sessions it appeared in, newest ${formatNumber(ioc.sessions.length)} of ${formatNumber(ioc.sessionsTotal)}`
      : 'Sessions it appeared in'
  return (
    <Panel title={title}>
      <SessionsTable sessions={ioc?.sessions} />
    </Panel>
  )
}
