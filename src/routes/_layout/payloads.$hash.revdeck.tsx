import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { RouteReadiness } from '#/components/analyzers/RouteReadiness'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { RevDeckResult } from '#/components/analyzers/RevDeckResult'
import { DeferredRecord } from '#/components/Deferred'
import { revDeckRunQuery } from '#/data/resources'
import { startQuery } from '#/lib/query'

const parent = getRouteApi('/_layout/payloads/$hash')

export const Route = createFileRoute('/_layout/payloads/$hash/revdeck')({
  ssr: pageSsr,
  // This tab's own record, not the payload shell's (#579).
  loader: ({ params, context }) =>
    startQuery(context, revDeckRunQuery(params.hash)),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { hash } = parent.useParams()
  return (
    <VStack gap={3}>
      <RouteReadiness hash={hash} analyzers={['revdeck']} />
      <DeferredRecord
        query={revDeckRunQuery(hash)}
        empty="RevDeck has not analyzed this sample."
      >
        {(run) => <RevDeckResult run={run} />}
      </DeferredRecord>
    </VStack>
  )
}
