import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { LlmSummary } from '#/components/details/LlmAnalysis'
import { usePageQuery, startQuery } from '#/lib/query'
import { llmAnalysisQuery, trailQuery } from '#/data/resources'
import { TrailRegion } from '#/components/finding/TrailRegion'
import { browserTimeZone } from '#/lib/browserZone'

const parent = getRouteApi('/_layout/llm-analysis/$id')

export const Route = createFileRoute('/_layout/llm-analysis/$id/')({
  ssr: pageSsr,
  loader: ({ params, context }) =>
    startQuery(
      context,
      trailQuery('llm-analysis', params.id, browserTimeZone()),
    ),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { id } = parent.useParams()
  const rec = usePageQuery(llmAnalysisQuery(id))?.analysis
  return (
    <VStack gap={4}>
      <TrailRegion kind="llm-analysis" id={id} />
      {rec ? <LlmSummary row={rec} /> : <SkeletonPanels />}
    </VStack>
  )
}
