import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { DetectionsTable } from '#/components/Detections'
import { DetectionTrails } from '#/components/finding/DetectionTrails'
import { usePageQuery } from '#/lib/query'
import { detectionsQuery } from '#/data/resources'

const parent = getRouteApi('/_layout/sessions/$id')

export const Route = createFileRoute('/_layout/sessions/$id/detections')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

/** APIARY#4339: every upstream Sigma rule that matched an event of this session. */
function TabView() {
  const data = usePageQuery(
    detectionsQuery({
      sessionId: parent.useParams().id,
      range: '90d',
      size: 500,
    }),
  )
  return (
    <VStack gap={4}>
      <Panel title="Sigma detections">
        <DetectionsTable
          rows={data?.detections}
          withSession={false}
          label="Sigma detections of this session"
        />
      </Panel>
      <DetectionTrails rows={data?.detections} />
    </VStack>
  )
}
