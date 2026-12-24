import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { AlertMembers } from '#/components/finding/AlertMembers'
import { usePageQuery } from '#/lib/query'
import { alertDetailQuery } from '#/data/resources'
import { useShownAcknowledged } from '#/lib/alertIntent'

const parent = getRouteApi('/_layout/alerts/$key')

export const Route = createFileRoute('/_layout/alerts/$key/members')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const alert = usePageQuery(alertDetailQuery(parent.useParams().key))
  const shown = useShownAcknowledged()
  return alert ? (
    <AlertMembers
      alert={{
        ...alert,
        acknowledged: shown(alert.key, alert.acknowledged),
      }}
    />
  ) : (
    <SkeletonPanels />
  )
}
