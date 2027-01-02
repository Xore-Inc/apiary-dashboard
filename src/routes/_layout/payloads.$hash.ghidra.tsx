import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { RouteReadiness } from '#/components/analyzers/RouteReadiness'
import { Text } from '@astryxdesign/core/Text'
import { createFileRoute } from '@tanstack/react-router'
import { GhidraResult } from '#/components/analyzers/GhidraResult'
import { GHIDRA_SECTIONS } from '#/components/analyzers/sections'
import type { GhidraSection } from '#/components/analyzers/sections'
import { sectionOf } from '#/components/ViewTabs'
import { ensure, usePageQuery } from '#/lib/query'
import { ghidraAnalysisQuery } from '#/data/resources'
import { browserTimeZone } from '#/lib/browserZone'
import { TrailRegion } from '#/components/finding/TrailRegion'

export const Route = createFileRoute('/_layout/payloads/$hash/ghidra')({
  ssr: pageSsr,
  // ?section= picks overview, code, data, deep dive or raw (the top bar
  // lists them under Ghidra); ?fn= is the function open in Code.
  validateSearch: (
    search: Record<string, unknown>,
  ): { fn?: string; section?: GhidraSection } => ({
    fn: typeof search.fn === 'string' && search.fn ? search.fn : undefined,
    section:
      GHIDRA_SECTIONS.some((s) => s.id === search.section) &&
      search.section !== 'overview'
        ? (search.section as GhidraSection)
        : undefined,
  }),
  loader: ({ params, context }) =>
    ensure(context, ghidraAnalysisQuery(params.hash, browserTimeZone())),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const g = usePageQuery(
    ghidraAnalysisQuery(Route.useParams().hash, browserTimeZone()),
  )
  const { fn, section } = Route.useSearch()
  return (
    <VStack gap={3}>
      <RouteReadiness hash={Route.useParams().hash} analyzers={['ghidra']} />
      {!section && <TrailRegion kind="file" id={Route.useParams().hash} />}
      {g ? (
        <GhidraResult
          g={g}
          fn={fn}
          section={sectionOf(GHIDRA_SECTIONS, section) as GhidraSection}
        />
      ) : (
        <Text type="supporting">
          No Ghidra decompilation. Shell scripts are not decompiled.
        </Text>
      )}
    </VStack>
  )
}
