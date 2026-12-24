import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { AlertOverview } from '#/components/finding/AlertOverview'
import { usePageQuery } from '#/lib/query'
import { alertDetailQuery } from '#/data/resources'

const parent = getRouteApi('/_layout/alerts/$key')

export const Route = createFileRoute('/_layout/alerts/$key/')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const alert = usePageQuery(alertDetailQuery(parent.useParams().key))
  return alert ? <AlertOverview alert={alert} /> : <SkeletonPanels count={3} />
}
