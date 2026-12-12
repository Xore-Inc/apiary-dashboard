import { pageSsr } from '#/lib/pageSsr'
import { browserTimeZone } from '#/lib/browserZone'
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { PageFrame } from '#/components/PageFrame'
import { Deferred } from '#/components/Deferred'
import { abortGpuJobWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { AnalysisRunDialog } from '#/components/dialogs/AnalysisRunDialog'
import type {
  AnalysisRunsPage,
  AnalysisRunsQuery,
  AnalyzerTab,
  GpuQueuePageQuery,
  GpuQueueRow,
  RunListView,
  WorkbenchRun,
} from '#/data/types'
import type { RunState } from '#/data/runState'
import { SkeletonTable } from '#/components/SkeletonTable'
import {
  WorkbenchRuns,
  queuedMessage,
} from '#/components/analyzers/WorkbenchRuns'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { MergedRunsTable } from '#/components/analyzers/MergedRunsTable'
import type { RunListChange } from '#/components/analyzers/MergedRunsTable'
import { ActionLink } from '#/components/ActionLink'
import { ARCHIVE_OLDEST_HREF } from '#/lib/runArchive'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { isBackendGap } from '#/lib/backendGap'
import { orPending } from '#/lib/pending'
import { analysisTabs } from '#/lib/navFamilies'
import { ensure, startQuery } from '#/lib/query'
import {
  analysisRunsQuery,
  gpuQueuePageQuery,
  recentWorkbenchRunsQuery,
} from '#/data/resources'

const TABS: Array<{ id: AnalyzerTab; label: string; description: string }> = [
  {
    id: 'workbench',
    label: 'Workbench',
    description:
      'Your analysis runs, each analyzer’s progress and result, and the GPU queue that Ghidra and RevDeck wait in.',
  },
  {
    id: 'static',
    label: 'Static analysis',
    description:
      'What each payload is before it runs: the deterministic checks, and the type, platform and verdict they point to.',
  },
  {
    id: 'yara',
    label: 'YARA',
    description: 'Payloads that matched a rule, and the rules they matched.',
  },
  {
    id: 'sandbox',
    label: 'Sandbox',
    description:
      'Detonations: what each payload did when it ran, and the risk it scored.',
  },
  {
    id: 'ghidra',
    label: 'Ghidra',
    description:
      'Decompiled binaries, summarised: what the code sets out to do.',
  },
  {
    id: 'cape',
    label: 'CAPE',
    description:
      'CAPE sandbox runs: the malscore and the signatures each sample triggered.',
  },
  {
    id: 'revdeck',
    label: 'RevDeck',
    description: 'RevDeck walks: the verdict and the steps each run took.',
  },
  {
    id: 'github',
    label: 'GitHub analysis',
    description:
      'Samples published to GitHub for scanning, and what each scanner found.',
  },
]

type ResultsTab = Exclude<AnalyzerTab, 'workbench'>

type ResultsSearch = {
  tab?: AnalyzerTab
  /** The merged list's filters and page (#578), read by the backend. */
  path?: string
  status?: string
  page?: number
  /** The GPU queue's status filter and page (#578), read by the backend. */
  queue_status?: string
  queue_page?: number
  /** The new-run dialog is open. In the URL, not in component state: the
   * page renders first as its own pending state and then as itself, two
   * different elements, so state held in the page is lost when the data
   * arrives and a click made while it loaded was dropped (#578). The URL
   * survives that, the back button closes the dialog, and the button is a
   * link, so a click before the page is interactive still opens it. */
  new?: true
  /** The workbench's own run list (apiary-dashboard#607): archived or every
   * run instead of the active ones, oldest first, only the caller's own, how
   * many, and every listed run selected (the run limit's link). */
  runs?: 'archived' | 'all'
  order?: 'oldest'
  mine?: true
  count?: number
  select?: 'all'
}

const word = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' && value !== 'all'
    ? value
    : undefined

function validateResultsSearch(search: Record<string, unknown>): ResultsSearch {
  const page = Number(search.page)
  const queuePage = Number(search.queue_page)
  return {
    tab: TABS.some((t) => t.id === search.tab)
      ? (search.tab as AnalyzerTab)
      : undefined,
    path: word(search.path),
    status: word(search.status),
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    queue_status: word(search.queue_status),
    queue_page:
      Number.isInteger(queuePage) && queuePage > 1 ? queuePage : undefined,
    new: search.new === true || search.new === 'true' ? true : undefined,
    runs:
      search.runs === 'archived' || search.runs === 'all'
        ? search.runs
        : undefined,
    order: search.order === 'oldest' ? 'oldest' : undefined,
    mine: search.mine === true || search.mine === 'true' ? true : undefined,
    count:
      Number.isInteger(Number(search.count)) &&
      Number(search.count) >= 1 &&
      Number(search.count) <= 100
        ? Number(search.count)
        : undefined,
    select: search.select === 'all' ? 'all' : undefined,
  }
}

/** Which of the operator's runs the workbench lists; the backend filters,
 * sorts and counts (apiary-dashboard#607). Undefined for the default view,
 * so the default keeps one cache entry. */
function runsView(search: ResultsSearch): RunListView | undefined {
  const view: RunListView = {
    ...(search.runs === 'archived' ? { archived: 'only' as const } : {}),
    ...(search.runs === 'all' ? { archived: 'include' as const } : {}),
    ...(search.order ? { order: search.order } : {}),
    ...(search.mine ? { mine: true } : {}),
    ...(search.count ? { size: search.count } : {}),
  }
  return Object.keys(view).length ? view : undefined
}

/** The browser's time zone, for an operator whose preference is "browser":
 * the same on the server (from the cookie the browser left) as in the
 * browser, so both read the same cache entry. */
const browserZone = (): string => browserTimeZone()

/** What the page asks the backend for: the range, the tab's paths (every
 * path on the workbench tab), the filters and the page. */
function runsArgs(
  range: string | undefined,
  search: ResultsSearch,
): AnalysisRunsQuery {
  return {
    range: range ?? 'all',
    tab: search.tab && search.tab !== 'workbench' ? search.tab : undefined,
    path: search.path,
    status: search.status,
    page: search.page,
    tz: browserZone(),
  }
}

/** What the GPU queue asks the backend for: its status filter and page. */
const queueArgs = (search: ResultsSearch): GpuQueuePageQuery => ({
  status: search.queue_status,
  page: search.queue_page,
  tz: browserZone(),
})

export const Route = createFileRoute('/_layout/payload-workbench/results')({
  ssr: pageSsr,
  staticData: {
    // Shared with the CAPE, GitHub and RevDeck lists and the sandbox's live
    // view, which are tabs of these results in the top bar. The backend
    // counts each tab: the workbench, the operator's runs; an analyzer, its
    // runs in the range.
    viewTabs: analysisTabs(
      (id, loaded) => (loaded as AnalysisRunsPage | undefined)?.tabs[id],
    ),
  },
  validateSearch: validateResultsSearch,
  // The app-wide range (?range=, All time on this page) and the tab load the
  // page. A filter or another page of runs does not: the page stays, and the
  // rows change when the backend answers (AnalysisResultsPage).
  loaderDeps: ({ search }) => ({ range: search.range, tab: search.tab }),
  loader: ({ deps, context, location }) => {
    const range = deps.range ?? 'all'
    // The workbench's own regions load beside the list, each under its own
    // skeleton, without holding the page.
    if ((deps.tab ?? 'workbench') === 'workbench') {
      const search = validateResultsSearch(location.search)
      startQuery(context, recentWorkbenchRunsQuery(range, runsView(search)))
      startQuery(
        context,
        gpuQueuePageQuery(
          queueArgs(
            validateResultsSearch(location.search as Record<string, unknown>),
          ),
        ),
      )
    }
    return ensure(
      context,
      analysisRunsQuery(
        runsArgs(
          range,
          validateResultsSearch(location.search as Record<string, unknown>),
        ),
      ),
    )
  },
  component: AnalysisResultsPage,
  pendingComponent: AnalysisResultsPage,
})

/** The job's outcome: a link to its result, or what the backend says instead
 * (its failure reason, why its type has no page, or a dash). */
function ResultCell({ job }: { job: GpuQueueRow }) {
  if (job.result_href)
    return (
      <ActionLink href={job.result_href} label={job.result_label ?? ''}>
        {job.result_text ?? 'Open result'}
      </ActionLink>
    )
  return <Text type="supporting">{job.result_note ?? '—'}</Text>
}

/** The GPU queue, one page at a time (#578): the backend pages, filters,
 * counts and formats it, and the region renders its answer as it comes,
 * under its own skeleton. Another page or status keeps the rows on screen
 * (marked busy) until the backend answers. */
function GpuQueue() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const queue = useQuery({
    ...gpuQueuePageQuery(queueArgs(search)),
    placeholderData: keepPreviousData,
  })
  const page = orPending(queue.data)
  const abort = useDataMutation(abortGpuJobWrite())
  const [busy, setBusy] = useState<string | null>(null)
  const isAdmin = useIsAdmin()
  const { error, guard, clearError } = useGuardedAction()
  const change = (next: { status?: string; page?: number }) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...('status' in next ? { queue_status: word(next.status) } : {}),
        queue_page: next.page && next.page > 1 ? next.page : undefined,
      }),
    } as never)
  const columns: TableColumn<GpuQueueRow>[] = [
    {
      key: 'requested_at',
      header: 'Requested',
      width: pixel(96),
      renderCell: (row) => (
        <Text type="supporting">{row.requested_display}</Text>
      ),
    },
    // The type's name; the raw type rides along for the live check.
    {
      key: 'job_type',
      header: 'Type',
      width: pixel(136),
      renderCell: (row) => (
        <span data-job-type={row.job_type}>
          <Text>{row.type_label}</Text>
        </span>
      ),
    },
    {
      key: 'model',
      header: 'Model',
      width: proportional(2),
      renderCell: (row) => <Text type="code">{row.model}</Text>,
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(152),
      renderCell: (row) => <RunStateToken state={row.status as RunState} />,
    },
    { key: 'attempts', header: 'Attempts', width: pixel(80), align: 'end' },
    {
      key: 'vram_mib',
      header: 'VRAM',
      width: pixel(88),
      align: 'end',
      renderCell: (row) => row.vram_display,
    },
    {
      key: 'ran_display',
      header: 'Ran',
      width: proportional(2),
      renderCell: (row) => <Text type="supporting">{row.ran_display}</Text>,
    },
    {
      key: 'result_href',
      header: 'Result',
      width: proportional(2),
      renderCell: (row) => <ResultCell job={row} />,
    },
    {
      key: 'job_id',
      header: '',
      width: pixel(96),
      renderCell: (row) =>
        row.abortable && isAdmin ? (
          <Button
            label={row.abort_label}
            size="sm"
            variant="secondary"
            isLoading={busy === row.job_id}
            onClick={async () => {
              setBusy(row.job_id)
              try {
                await guard(() => abort.mutateAsync([row.job_id]))
              } finally {
                setBusy(null)
              }
            }}
          >
            Abort
          </Button>
        ) : null,
    },
  ]
  return (
    <VStack gap={3}>
      <VStack gap={1}>
        <Heading level={2}>GPU queue</Heading>
        <Text type="supporting">
          Ghidra summaries and RevDeck wait here for the GPU. Only queued jobs
          can be aborted; a generation already running finishes.
        </Text>
      </VStack>
      {error && (
        <Banner
          status="error"
          title="Not aborted"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
      {!queue.data && queue.error ? (
        <Banner
          status="warning"
          title="The GPU queue did not load"
          description={
            queue.error instanceof Error
              ? queue.error.message
              : String(queue.error)
          }
        />
      ) : null}
      <HStack gap={2} wrap="wrap" vAlign="center">
        {page ? (
          <>
            <Selector
              label="Status"
              isLabelHidden
              size="sm"
              value={page.filters.status}
              onChange={(status) => change({ status, page: 1 })}
              options={page.options.statuses}
            />
            <Text type="supporting">{page.range_text}</Text>
          </>
        ) : (
          <Skeleton width={160} height={32} />
        )}
      </HStack>
      {!page ? (
        queue.error ? null : (
          <SkeletonTable columns={columns} rows={8} density="compact" />
        )
      ) : page.rows.length === 0 ? (
        <Text type="supporting">{page.empty_text}</Text>
      ) : (
        <div aria-busy={queue.isPlaceholderData || undefined}>
          <Table
            data={page.rows}
            columns={columns}
            idKey="job_id"
            density="compact"
            aria-label="GPU queue jobs"
          />
        </div>
      )}
      {page && page.pages > 1 && (
        <HStack hAlign="end">
          <Pagination
            page={page.page}
            onChange={(next) => change({ page: next })}
            totalItems={page.total}
            pageSize={page.size}
            variant="count"
          />
        </HStack>
      )}
    </VStack>
  )
}

/** "New analysis run": a link that opens the dialog through the URL
 * (ResultsSearch.new), so the first click opens it whenever it lands. */
function NewRunAction({
  onQueued,
}: {
  onQueued: (run: { run: WorkbenchRun; reused: boolean }) => void
}) {
  const isAdmin = useIsAdmin()
  const router = useRouter()
  const navigate = useNavigate()
  const { new: creating } = Route.useSearch()
  if (!isAdmin) return null
  const href = router.buildLocation({
    to: '.',
    search: (prev: Record<string, unknown>) => ({ ...prev, new: true }),
  } as never).href
  return (
    <>
      <Button label="New analysis run" size="sm" href={href} />
      <AnalysisRunDialog
        isOpen={creating === true}
        onOpenChange={(open) => {
          if (!open)
            void navigate({
              to: '.',
              search: (prev: Record<string, unknown>) => ({
                ...prev,
                new: undefined,
              }),
              replace: true,
            } as never)
        }}
        onQueued={onQueued}
      />
    </>
  )
}

/** The sources the backend could not read, named, so the rows that are shown
 * are read as partial. Nothing renders when every source answered. */
function MissingSources({ page }: { page: AnalysisRunsPage | undefined }) {
  if (!page?.missing_notice) return null
  return <Banner status="warning" {...page.missing_notice} />
}

/** The merged runs of the page's view: the loader's answer first, then each
 * filter or page as it answers, the rows on screen kept (and marked busy)
 * until then. Another tab or range is another view: its rows are never
 * shown in this one. */
function useRunsPage(): {
  page: AnalysisRunsPage | undefined
  busy: boolean
  error: unknown
  change: (change: RunListChange) => void
} {
  const { range } = Route.useLoaderDeps()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const args = runsArgs(range, search)
  const runs = useQuery({
    ...analysisRunsQuery(args),
    placeholderData: (previous, previousQuery) => {
      const before = previousQuery?.queryKey[1] as AnalysisRunsQuery | undefined
      return before?.range === args.range && before?.tab === args.tab
        ? keepPreviousData(previous)
        : undefined
    },
  })
  const change = (next: RunListChange) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...('path' in next ? { path: word(next.path) } : {}),
        ...('status' in next ? { status: word(next.status) } : {}),
        page: next.page && next.page > 1 ? next.page : undefined,
      }),
    } as never)
  return {
    page: orPending(runs.data),
    busy: runs.isPlaceholderData,
    error: runs.data ? undefined : runs.error,
    change,
  }
}

function RunsError({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <Banner
      status="error"
      title="These runs did not load"
      description={error instanceof Error ? error.message : String(error)}
    />
  )
}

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

/** The workbench: a job console, not a list of results. The runs and the
 * queue they wait in, side by side where both fit (the queue's table needs
 * about 900 px); stacked below that. Each region has its own skeleton. */
function WorkbenchView() {
  const [queued, setQueued] = useState<{
    run: WorkbenchRun
    reused: boolean
  } | null>(null)
  const sideBySide = useMediaQuery('(min-width: 1800px)')
  const { range } = Route.useLoaderDeps()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const { page, busy, error, change } = useRunsPage()
  const view = (next: Partial<Pick<ResultsSearch, 'runs' | 'order'>>) =>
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
      description={TABS[0].description}
      actions={<NewRunAction onQueued={setQueued} />}
    >
      <VStack gap={6}>
        <MissingSources page={page} />
        {queued && (
          <Banner
            status={queued.reused ? 'info' : 'success'}
            {...queuedMessage(queued)}
            isDismissable
            onDismiss={() => setQueued(null)}
          />
        )}
        <Grid columns={sideBySide ? 2 : 1} gap={8} align="start">
          <VStack gap={3}>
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
                    runs:
                      runs === 'archived' || runs === 'all' ? runs : undefined,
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
            <Deferred
              query={recentWorkbenchRunsQuery(range ?? 'all', runsView(search))}
            >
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
                      key={JSON.stringify(runsView(search) ?? {})}
                      runs={recent?.runs}
                      preselect={search.select === 'all'}
                    />
                  </VStack>
                )
              }
            </Deferred>
          </VStack>
          <GpuQueue />
        </Grid>
        <VStack gap={3}>
          <VStack gap={1}>
            <Heading level={2}>All analysis paths</Heading>
            <Text type="supporting">
              Every path's runs on every payload: the workbench's own runs,
              direct sandbox, CAPE and Ghidra runs read from their result
              indices, and the GPU queue. Filter by path or status.
            </Text>
          </VStack>
          <RunsError error={error} />
          <MergedRunsTable
            page={page}
            busy={busy}
            label="All analysis runs"
            onChange={change}
          />
        </VStack>
      </VStack>
    </PageFrame>
  )
}

/** One analyzer tab: its paths' runs in the range, the backend's page of
 * them (the tab's count is their total). */
function ResultsView({ tab }: { tab: ResultsTab }) {
  const meta = TABS.find((t) => t.id === tab)!
  const { page, busy, error, change } = useRunsPage()
  return (
    <PageFrame
      title="Analysis results"
      description={meta.description}
      actions={<NewRunAction onQueued={() => undefined} />}
    >
      <VStack gap={4}>
        <MissingSources page={page} />
        <RunsError error={error} />
        <MergedRunsTable
          page={page}
          busy={busy}
          label={`${meta.label} runs`}
          onChange={change}
        />
      </VStack>
    </PageFrame>
  )
}

function AnalysisResultsPage() {
  const { tab = 'workbench' } = Route.useSearch()
  return tab === 'workbench' ? <WorkbenchView /> : <ResultsView tab={tab} />
}
