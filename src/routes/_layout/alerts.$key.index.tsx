import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { AlertOverview } from '#/components/details/Alert'
import { usePageQuery } from '#/lib/query'
import { alertDetailQuery } from '#/data/resources'
import { useShownAlert } from '#/lib/alertIntent'

const parent = getRouteApi('/_layout/alerts/$key')

export const Route = createFileRoute('/_layout/alerts/$key/')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const rec = usePageQuery(alertDetailQuery(parent.useParams().key))?.group
  const shown = useShownAlert()
  return rec ? <AlertOverview group={shown(rec)} /> : <SkeletonPanels />
}
