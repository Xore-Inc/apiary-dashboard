import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { DetectionsTable } from '#/components/Detections'
import { DetectionTrails } from '#/components/finding/DetectionTrails'
import { usePageQuery } from '#/lib/query'
import { detectionsQuery } from '#/data/resources'

const parent = getRouteApi('/_layout/events/$id')

export const Route = createFileRoute('/_layout/events/$id/detections')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

/** APIARY#4339: the upstream Sigma rules that matched this event. */
function TabView() {
  const data = usePageQuery(
    detectionsQuery({
      eventId: parent.useParams().id,
      range: '90d',
      size: 100,
    }),
  )
  return (
    <VStack gap={4}>
      <Panel title="Sigma detections">
        <DetectionsTable
          rows={data?.detections}
          label="Sigma detections of this event"
        />
      </Panel>
      <DetectionTrails rows={data?.detections} />
    </VStack>
  )
}
