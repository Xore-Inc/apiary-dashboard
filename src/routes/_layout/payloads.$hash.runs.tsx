import { Banner } from '@astryxdesign/core/Banner'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { useEffect } from 'react'
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  createFileRoute,
  getRouteApi,
  useNavigate,
} from '@tanstack/react-router'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { DisplayFacts } from '#/components/DisplayRegions'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { payloadRunsQuery } from '#/data/resources'
import type { PayloadRunChild, PayloadRunsQuery } from '#/data/types'
import type { RunState } from '#/data/runState'
import { browserTimeZone } from '#/lib/browserZone'
import { pageSsr } from '#/lib/pageSsr'
import { orPending } from '#/lib/pending'
import { startQuery } from '#/lib/query'

const parent = getRouteApi('/_layout/payloads/$hash')

type RunsSearch = { run?: string }

const validateRunsSearch = (search: Record<string, unknown>): RunsSearch => ({
  run:
    typeof search.run === 'string' && /^[\w-]{1,200}$/.test(search.run)
      ? search.run
      : undefined,
})

const runsArgs = (search: RunsSearch): PayloadRunsQuery => ({
  run: search.run,
  tz: browserTimeZone(),
})

export const Route = createFileRoute('/_layout/payloads/$hash/runs')({
  ssr: pageSsr,
  validateSearch: validateRunsSearch,
  loader: ({ params, context, location }) => {
    startQuery(
      context,
      payloadRunsQuery(
        params.hash,
        runsArgs(
          validateRunsSearch(location.search as Record<string, unknown>),
        ),
      ),
    )
  },
  component: PayloadRuns,
  pendingComponent: PayloadRuns,
})

function ChildRow({ child }: { child: PayloadRunChild }) {
  return (
    <VStack gap={1} data-analyzer={child.analyzer_id}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Text weight="semibold">{child.label}</Text>
        <RunStateToken state={child.state as RunState} />
        {child.workspace_href && (
          <ActionLink href={child.workspace_href} label={child.workspace_label}>
            {child.workspace_label}
          </ActionLink>
        )}
        {child.result_href && (
          <ActionLink href={child.result_href} label={child.result_label}>
            Result
          </ActionLink>
        )}
      </HStack>
      {child.summary && <Text>{child.summary}</Text>}
      <Text type="supporting">{child.detail}</Text>
    </VStack>
  )
}

/** This payload's analysis runs (dash#596): a drop-down of its runs, newest
 * first, the newest completed one by default, and the selected run with each
 * analyzer's outcome. The run is in the URL; the backend picks, labels and
 * writes out everything shown. */
function PayloadRuns() {
  const { hash } = parent.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const read = useQuery({
    ...payloadRunsQuery(hash, runsArgs(search)),
    placeholderData: keepPreviousData,
  })
  const page = orPending(read.data)
  const queryClient = useQueryClient()
  // The run the backend selected goes in an address without one (replacing
  // it), so the view can be shared and reloaded as it is. Its answer is the
  // same, so it is cached under the new address and not asked again. An
  // address naming a run the caller cannot see keeps it, with the notice.
  const selected = read.isPlaceholderData ? undefined : read.data?.selected
  useEffect(() => {
    if (!selected || search.run || !read.data) return
    queryClient.setQueryData(
      payloadRunsQuery(hash, runsArgs({ run: selected })).queryKey,
      read.data,
    )
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, run: selected }),
      replace: true,
      resetScroll: false,
    } as never)
  }, [selected, search.run, read.data, hash, navigate, queryClient])
  const select = (run: string) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, run }),
      resetScroll: false,
    } as never)
  if (!page) {
    if (read.error)
      return (
        <Banner
          status="warning"
          title="The runs did not load"
          description={
            read.error instanceof Error
              ? read.error.message
              : String(read.error)
          }
        />
      )
    return (
      <VStack gap={4}>
        <Skeleton width={420} height={32} />
        <SkeletonPanels count={1} lines={8} />
      </VStack>
    )
  }
  if (!page.run)
    return (
      <Panel title="Analysis runs">
        <VStack gap={2} data-empty-runs>
          <Text>{page.empty_text}</Text>
          <Text type="supporting">{page.scope_text}</Text>
        </VStack>
      </Panel>
    )
  return (
    <VStack gap={4} aria-busy={read.isPlaceholderData || undefined}>
      <VStack gap={1}>
        <Selector
          label="Run"
          value={page.selected ?? ''}
          onChange={select}
          options={page.options.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
        />
        <Text type="supporting">{page.scope_text}</Text>
      </VStack>
      {page.notice && <Banner status="info" title={page.notice} />}
      <Panel title={page.run.title}>
        <VStack gap={4}>
          <DisplayFacts facts={page.run.facts} />
          {page.run.children.map((child) => (
            <ChildRow key={child.analyzer_id} child={child} />
          ))}
        </VStack>
      </Panel>
    </VStack>
  )
}
