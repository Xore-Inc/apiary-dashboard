import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { AnomalyFacts } from '#/components/details/Anomaly'
import { usePageQuery, startQuery } from '#/lib/query'
import { anomalyQuery, trailQuery } from '#/data/resources'
import { TrailRegion } from '#/components/finding/TrailRegion'
import { browserTimeZone } from '#/lib/browserZone'

const parent = getRouteApi('/_layout/ml-anomalies/$id')

export const Route = createFileRoute('/_layout/ml-anomalies/$id/')({
  ssr: pageSsr,
  loader: ({ params, context }) =>
    startQuery(context, trailQuery('ml-anomaly', params.id, browserTimeZone())),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { id } = parent.useParams()
  const rec = usePageQuery(anomalyQuery(id))?.anomaly
  return (
    <VStack gap={4}>
      <TrailRegion kind="ml-anomaly" id={id} />
      {rec ? <AnomalyFacts anomaly={rec} /> : <SkeletonPanels />}
    </VStack>
  )
}
