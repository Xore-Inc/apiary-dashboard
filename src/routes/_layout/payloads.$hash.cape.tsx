import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { RouteReadiness } from '#/components/analyzers/RouteReadiness'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { CapeResult } from '#/components/analyzers/CapeResult'
import { DeferredRecord } from '#/components/Deferred'
import { capeRunQuery } from '#/data/resources'
import { startQuery } from '#/lib/query'
import { TrailRegion } from '#/components/finding/TrailRegion'

const parent = getRouteApi('/_layout/payloads/$hash')

export const Route = createFileRoute('/_layout/payloads/$hash/cape')({
  ssr: pageSsr,
  // This tab's own record, not the payload shell's (#579).
  loader: ({ params, context }) =>
    startQuery(context, capeRunQuery(params.hash)),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { hash } = parent.useParams()
  return (
    <VStack gap={3}>
      <RouteReadiness hash={hash} analyzers={['cape']} />
      <TrailRegion kind="file" id={hash} />
      <DeferredRecord
        query={capeRunQuery(hash)}
        empty="CAPE has not detonated this sample."
      >
        {(run) => <CapeResult run={run} />}
      </DeferredRecord>
    </VStack>
  )
}
