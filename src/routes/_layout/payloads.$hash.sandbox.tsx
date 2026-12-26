import { pageSsr } from '#/lib/pageSsr'
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
import { VStack } from '@astryxdesign/core/Stack'
import { RouteReadiness } from '#/components/analyzers/RouteReadiness'
import { Text } from '@astryxdesign/core/Text'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { SandboxResult } from '#/components/analyzers/SandboxResult'
import { SANDBOX_SECTIONS } from '#/components/analyzers/sections'
import type { SandboxSection } from '#/components/analyzers/sections'
import { SkeletonPanels } from '#/components/EntityBlocks'
import {
  PayloadRunsView,
  usePayloadRunsPage,
} from '#/components/PayloadRunsView'
import {
  payloadRunsArgs,
  runParam,
  viewerSearch,
} from '#/components/payloadRunsArgs'
import { sectionOf } from '#/components/ViewTabs'
import { orPending } from '#/lib/pending'
import { startQuery } from '#/lib/query'
import { payloadRunsQuery, sandboxRunQuery } from '#/data/resources'
import { TrailRegion } from '#/components/finding/TrailRegion'

type SandboxSearch = {
  section?: SandboxSection
  run?: string
} & ReturnType<typeof viewerSearch>

const validateSandboxSearch = (
  search: Record<string, unknown>,
): SandboxSearch => ({
  section:
    SANDBOX_SECTIONS.some((s) => s.id === search.section) &&
    search.section !== 'verdict'
      ? (search.section as SandboxSection)
      : undefined,
  run: runParam(search.run),
  ...viewerSearch(search),
})

export const Route = createFileRoute('/_layout/payloads/$hash/sandbox')({
  ssr: pageSsr,
  // The default view is the payload's sandbox runs (#580): a drop-down of
  // its Workbench sandbox runs, the newest completed one selected and in the
  // URL (?run=), with each analyzer's workspace. ?section= picks a section
  // of the sandbox report (verdict, behavior, network, file forensics for
  // Windows samples, diagnostics or raw); the top bar lists them under
  // Sandbox. Each read loads beside the other under its own skeleton.
  validateSearch: validateSandboxSearch,
  loader: ({ params, context, location }) => {
    const search = validateSandboxSearch(location.search)
    if (!search.section)
      startQuery(
        context,
        payloadRunsQuery(params.hash, payloadRunsArgs(search, 'sandbox')),
      )
    startQuery(context, sandboxRunQuery(params.hash))
  },
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { hash } = Route.useParams()
  const { section, run } = Route.useSearch()
  const report = useQuery(sandboxRunQuery(hash))
  // The runs are read only for the default view, not under a report section.
  const runs = usePayloadRunsPage(hash, run, 'sandbox', !section)
  const data = orPending(report.data)
  // Before hydration the page renders its skeletons (lib/pending.ts).
  const loading = orPending(report.isPending) !== false
  return (
    <VStack gap={4}>
      <RouteReadiness hash={hash} analyzers={['sandbox']} />
      {!section && <TrailRegion kind="file" id={hash} />}
      {!section && (
        <PayloadRunsView
          hash={hash}
          run={run}
          kind="sandbox"
          title="Sandbox runs"
          runs={runs}
        />
      )}
      <VStack gap={3}>
        {!section && <Heading level={2}>Newest sandbox report</Heading>}
        {data ? (
          <SandboxResult
            run={data}
            section={sectionOf(SANDBOX_SECTIONS, section) as SandboxSection}
          />
        ) : loading ? (
          <SkeletonPanels count={2} />
        ) : report.error ? (
          <Banner
            status="warning"
            title="The sandbox report did not load"
            description={
              report.error instanceof Error
                ? report.error.message
                : String(report.error)
            }
          />
        ) : (
          <Text type="supporting">
            This sample has not been detonated. Shell scripts without a dynamic
            route are static-only.
          </Text>
        )}
      </VStack>
    </VStack>
  )
}
