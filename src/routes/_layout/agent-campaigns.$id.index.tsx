import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { AgentCampaignFacts } from '#/components/details/AgentCampaign'
import { usePageQuery, startQuery } from '#/lib/query'
import { agentCampaignQuery, trailQuery } from '#/data/resources'
import { TrailRegion } from '#/components/finding/TrailRegion'
import { browserTimeZone } from '#/lib/browserZone'

const parent = getRouteApi('/_layout/agent-campaigns/$id')

export const Route = createFileRoute('/_layout/agent-campaigns/$id/')({
  ssr: pageSsr,
  loader: ({ params, context }) =>
    startQuery(
      context,
      trailQuery('agent-campaign', params.id, browserTimeZone()),
    ),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { id } = parent.useParams()
  const rec = usePageQuery(agentCampaignQuery(id))?.campaign
  return (
    <VStack gap={4}>
      <TrailRegion kind="agent-campaign" id={id} />
      {rec ? <AgentCampaignFacts campaign={rec} /> : <SkeletonPanels />}
    </VStack>
  )
}
