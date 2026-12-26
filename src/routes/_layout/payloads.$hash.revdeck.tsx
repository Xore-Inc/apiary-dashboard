import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { RouteReadiness } from '#/components/analyzers/RouteReadiness'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { RevDeckResult } from '#/components/analyzers/RevDeckResult'
import { REVDECK_SECTIONS } from '#/components/analyzers/sections'
import type { RevDeckSection } from '#/components/analyzers/sections'
import { sectionOf } from '#/components/ViewTabs'
import { DeferredRecord } from '#/components/Deferred'
import { revDeckRunQuery } from '#/data/resources'
import { startQuery } from '#/lib/query'
import { TrailRegion } from '#/components/finding/TrailRegion'

const parent = getRouteApi('/_layout/payloads/$hash')

export const Route = createFileRoute('/_layout/payloads/$hash/revdeck')({
  ssr: pageSsr,
  // ?section= picks the verdict, the follow-up steps or the conversation (the
  // top bar lists them under RevDeck); the verdict is the default.
  validateSearch: (
    search: Record<string, unknown>,
  ): { section?: RevDeckSection } => ({
    section: REVDECK_SECTIONS.slice(1).find((s) => s.id === search.section)?.id,
  }),
  // This tab's own record, not the payload shell's (#579).
  loader: ({ params, context }) =>
    startQuery(context, revDeckRunQuery(params.hash)),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { hash } = parent.useParams()
  const { section } = Route.useSearch()
  return (
    <VStack gap={3}>
      <RouteReadiness hash={hash} analyzers={['revdeck']} />
      {!section && <TrailRegion kind="file" id={hash} />}
      <DeferredRecord
        query={revDeckRunQuery(hash)}
        empty="RevDeck has not analyzed this sample."
      >
        {(run) => (
          <RevDeckResult
            run={run}
            section={sectionOf(REVDECK_SECTIONS, section) as RevDeckSection}
          />
        )}
      </DeferredRecord>
    </VStack>
  )
}
