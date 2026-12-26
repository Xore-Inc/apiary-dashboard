import { VStack } from '@astryxdesign/core/Stack'
import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { GithubResult } from '#/components/analyzers/GithubResult'
import { DeferredRecord } from '#/components/Deferred'
import { githubAnalysisQuery } from '#/data/resources'
import { startQuery } from '#/lib/query'
import { TrailRegion } from '#/components/finding/TrailRegion'

const parent = getRouteApi('/_layout/payloads/$hash')

export const Route = createFileRoute('/_layout/payloads/$hash/github')({
  ssr: pageSsr,
  // This tab's own record, not the payload shell's (#579).
  loader: ({ params, context }) =>
    startQuery(context, githubAnalysisQuery(params.hash)),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { hash } = parent.useParams()
  return (
    <VStack gap={3}>
      <TrailRegion kind="file" id={hash} />
      <DeferredRecord
        query={githubAnalysisQuery(hash)}
        empty="This sample has not been published to GitHub."
      >
        {(g) => <GithubResult g={g} />}
      </DeferredRecord>
    </VStack>
  )
}
