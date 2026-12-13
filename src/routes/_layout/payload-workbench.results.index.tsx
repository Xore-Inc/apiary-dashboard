import { pageSsr } from '#/lib/pageSsr'
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { PageFrame } from '#/components/PageFrame'
import { Deferred } from '#/components/Deferred'
import type { RunListView, WorkbenchRun } from '#/data/types'
import {
  WorkbenchRuns,
  queuedMessage,
} from '#/components/analyzers/WorkbenchRuns'
import {
  NewRunAction,
  RESULTS_DESCRIPTIONS,
} from '#/components/analyzers/ResultsParts'
import { ActionLink } from '#/components/ActionLink'
import { ARCHIVE_OLDEST_HREF } from '#/lib/runArchive'
import { isBackendGap } from '#/lib/backendGap'
import { analysisTabs } from '#/lib/navFamilies'
import { startQuery } from '#/lib/query'
import { recentWorkbenchRunsQuery } from '#/data/resources'
import { legacyResultsTarget, validateMyRuns } from '#/lib/resultsSearch'
import type { MyRunsSearch } from '#/lib/resultsSearch'

/** The operator's run list's search, and an old link's parameters. */
type LegacySearch = MyRunsSearch & {
  tab?: string
  path?: string
  status?: string
  page?: number
  queue_status?: string
  queue_page?: number
}

/** Which of the operator's runs the page lists; the backend filters, sorts
 * and counts (apiary-dashboard#607). Undefined for the default view, so the
 * default keeps one cache entry. */
function runsView(search: MyRunsSearch): RunListView | undefined {
  const view: RunListView = {
    ...(search.runs === 'archived' ? { archived: 'only' as const } : {}),
    ...(search.runs === 'all' ? { archived: 'include' as const } : {}),
    ...(search.order ? { order: search.order } : {}),
    ...(search.mine ? { mine: true } : {}),
    ...(search.count ? { size: search.count } : {}),
  }
  return Object.keys(view).length ? view : undefined
}

/** The analysis results' first page (apiary-dashboard#579): the operator's
 * own runs, and nothing else. The GPU queue, every path's runs and each
 * analyzer's runs are pages of their own, each reading its own list; links
 * to the old one-page results (`?tab=`, the queue's and the list's filters)
 * land on the page that shows what they named. */
export const Route = createFileRoute('/_layout/payload-workbench/results/')({
  ssr: pageSsr,
  staticData: { viewTabs: analysisTabs() },
  beforeLoad: ({ search }) => {
    const target = legacyResultsTarget(search)
    if (!target) return
    const to = {
      tab: '/payload-workbench/results/$tab',
      all: '/payload-workbench/results/all',
      queue: '/payload-workbench/results/queue',
      mine: '/payload-workbench/results',
    } as const
    // nosemgrep: AIK_ts_express_open_redirect -- `to` is one of this section's own route templates, never read from the URL; only the query of that same-site page carries over
    throw redirect({
      to: to[target.page],
      params: target.page === 'tab' ? { tab: target.tab } : {},
      search: target.search,
      replace: true,
    } as never)
  },
  // An old link's `tab`, list and queue parameters stay in the search for
  // beforeLoad, which sends them on to their page.
  validateSearch: (search: Record<string, unknown>): LegacySearch => ({
    ...(search as LegacySearch),
    ...validateMyRuns(search),
  }),
  loaderDeps: ({ search }) => ({
    range: (search as { range?: string }).range,
    view: runsView(search),
  }),
  // The run list loads beside the page under its own skeleton.
  loader: ({ deps, context }) => {
    startQuery(
      context,
      recentWorkbenchRunsQuery(deps.range ?? 'all', deps.view),
    )
  },
  component: MyRunsPage,
  pendingComponent: MyRunsPage,
})

/** How many of the caller's own runs count toward the per-owner limit, as
 * the backend counted them; at the limit, the way to the oldest runs. */
function RunQuotaLine({ quota }: { quota: { active: number; max: number } }) {
  const line = `${quota.active} of ${quota.max} of your runs count toward the run limit. Archived runs do not.`
  if (quota.active < quota.max) return <Text type="supporting">{line}</Text>
  return (
    <Banner
      status="warning"
      title="You have reached the run limit"
      description={line}
      endContent={
        <ActionLink href={ARCHIVE_OLDEST_HREF}>
          Select your oldest runs to archive
        </ActionLink>
      }
    />
  )
}

function MyRunsPage() {
  const [queued, setQueued] = useState<{
    run: WorkbenchRun
    reused: boolean
  } | null>(null)
  const { range, view: listView } = Route.useLoaderDeps()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const view = (next: Partial<Pick<MyRunsSearch, 'runs' | 'order'>>) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...next,
        select: undefined,
      }),
    } as never)
  return (
    <PageFrame
      title="Analysis results"
      description={RESULTS_DESCRIPTIONS.workbench.description}
      actions={<NewRunAction onQueued={setQueued} />}
    >
      <VStack gap={4}>
        {queued && (
          <Banner
            status={queued.reused ? 'info' : 'success'}
            {...queuedMessage(queued)}
            isDismissable
            onDismiss={() => setQueued(null)}
          />
        )}
        <Heading level={2}>
          {search.mine ? 'My runs' : 'My recent runs'}
        </Heading>
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Selector
            label="Which runs"
            isLabelHidden
            size="sm"
            value={search.runs ?? 'active'}
            onChange={(runs) =>
              view({
                runs: runs === 'archived' || runs === 'all' ? runs : undefined,
              })
            }
            options={[
              { value: 'active', label: 'Active' },
              { value: 'archived', label: 'Archived' },
              { value: 'all', label: 'Active and archived' },
            ]}
          />
          <Selector
            label="Order"
            isLabelHidden
            size="sm"
            value={search.order ?? 'newest'}
            onChange={(order) =>
              view({ order: order === 'oldest' ? 'oldest' : undefined })
            }
            options={[
              { value: 'newest', label: 'Newest first' },
              { value: 'oldest', label: 'Oldest first' },
            ]}
          />
        </HStack>
        <Deferred query={recentWorkbenchRunsQuery(range ?? 'all', listView)}>
          {(recent) =>
            isBackendGap(recent) ? (
              <Banner
                status="warning"
                title="Your runs did not load"
                description={recent.gap}
              />
            ) : (
              <VStack gap={3}>
                {recent?.quota && <RunQuotaLine quota={recent.quota} />}
                <WorkbenchRuns
                  key={JSON.stringify(listView ?? {})}
                  runs={recent?.runs}
                  preselect={search.select === 'all'}
                />
              </VStack>
            )
          }
        </Deferred>
      </VStack>
    </PageFrame>
  )
}
