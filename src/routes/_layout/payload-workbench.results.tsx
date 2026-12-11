import { pageSsr } from '#/lib/pageSsr'
import { useEffect, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { VStack } from '@astryxdesign/core/Stack'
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
  GpuJob,
  WorkbenchRun,
} from '#/data/types'
import { SkeletonTable } from '#/components/SkeletonTable'
import {
  WorkbenchRuns,
  queuedMessage,
} from '#/components/analyzers/WorkbenchRuns'
import { formatDurationMs, formatTime } from '#/lib/format'
import { gpuJobName, gpuJobNoPage, gpuJobResult } from '#/data/analysisPaths'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { MergedRunsTable } from '#/components/analyzers/MergedRunsTable'
import type { RunListChange } from '#/components/analyzers/MergedRunsTable'
import { ActionLink } from '#/components/ActionLink'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { isBackendGap } from '#/lib/backendGap'
import { orPending } from '#/lib/pending'
import { analysisTabs } from '#/lib/navFamilies'
import { ensure, startQuery } from '#/lib/query'
import {
  analysisRunsQuery,
  gpuQueueQuery,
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
  /** The new-run dialog is open. In the URL, not in component state: the
   * page renders first as its own pending state and then as itself, two
   * different elements, so state held in the page is lost when the data
   * arrives and a click made while it loaded was dropped (#578). The URL
   * survives that, the back button closes the dialog, and the button is a
   * link, so a click before the page is interactive still opens it. */
  new?: true
}

const word = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' && value !== 'all'
    ? value
    : undefined

function validateResultsSearch(search: Record<string, unknown>): ResultsSearch {
  const page = Number(search.page)
  return {
    tab: TABS.some((t) => t.id === search.tab)
      ? (search.tab as AnalyzerTab)
      : undefined,
    path: word(search.path),
    status: word(search.status),
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    new: search.new === true || search.new === 'true' ? true : undefined,
  }
}

/** The browser's time zone, for an operator whose preference is "browser";
 * none on the server, where the backend falls back to UTC. */
const browserZone = (): string | undefined =>
  typeof window === 'undefined'
    ? undefined
    : Intl.DateTimeFormat().resolvedOptions().timeZone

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
      startQuery(context, recentWorkbenchRunsQuery(range))
      startQuery(context, gpuQueueQuery())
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

/** The time now, refreshed every `ms`; null until mounted, so the server and
 * the first client render agree and elapsed times appear after hydration. */
function useClock(ms: number): number | null {
  const [clock, setClock] = useState<number | null>(null)
  useEffect(() => {
    setClock(Date.now())
    const timer = setInterval(() => setClock(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return clock
}

/** When a job ran: how long it has been running, when it finished, or that it is waiting. */
function ranText(job: GpuJob, clock: number | null): string {
  if (job.status === 'running' && job.startedAt)
    return clock === null
      ? `since ${formatTime(job.startedAt)}`
      : `running ${formatDurationMs(clock - Date.parse(job.startedAt))}`
  if (job.finishedAt) return `finished ${formatTime(job.finishedAt)}`
  if (job.startedAt) return `since ${formatTime(job.startedAt)}`
  return 'waiting'
}

/** The job's outcome: a link to its result when it finished with one, its
 * failure reason when it failed. */
function ResultCell({ job }: { job: GpuJob }) {
  const result = gpuJobResult(job)
  if (result)
    return (
      <ActionLink
        href={result.href}
        label={`${result.label} for ${gpuJobName(job.jobType)} ${job.ref.slice(0, 12)}`}
      >
        {result.label}
      </ActionLink>
    )
  if (job.status === 'completed')
    return <Text type="supporting">{gpuJobNoPage(job.jobType)}</Text>
  if (job.status === 'failed')
    return (
      <Text type="supporting">{`Failed: ${job.error || 'no reason recorded'}`}</Text>
    )
  return <Text type="supporting">—</Text>
}

function GpuQueue({
  jobs,
  gap,
}: {
  jobs: GpuJob[] | undefined
  /** Why the queue did not load, when it did not. */
  gap?: string
}) {
  const abort = useDataMutation(abortGpuJobWrite())
  const [busy, setBusy] = useState<string | null>(null)
  const isAdmin = useIsAdmin()
  const { error, guard, clearError } = useGuardedAction()
  const clock = useClock(30_000)
  const columns: TableColumn<GpuJob>[] = [
    {
      key: 'requestedAt',
      header: 'Requested',
      width: pixel(96),
      renderCell: (row) => (
        <Text type="supporting">{formatTime(row.requestedAt)}</Text>
      ),
    },
    // The type's name; the raw type rides along for the live check and for a type the page does not know.
    {
      key: 'jobType',
      header: 'Type',
      width: pixel(136),
      renderCell: (row) => (
        <span data-job-type={row.jobType}>
          <Text>{gpuJobName(row.jobType)}</Text>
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
      renderCell: (row) => <RunStateToken state={row.status} />,
    },
    { key: 'attempts', header: 'Attempts', width: pixel(80), align: 'end' },
    {
      key: 'vramMib',
      header: 'VRAM',
      width: pixel(88),
      align: 'end',
      renderCell: (row) => `${(row.vramMib / 1024).toFixed(1)} GB`,
    },
    {
      key: 'ran',
      header: 'Ran',
      width: proportional(2),
      renderCell: (row) => <Text type="supporting">{ranText(row, clock)}</Text>,
    },
    {
      key: 'result',
      header: 'Result',
      width: proportional(2),
      renderCell: (row) => <ResultCell job={row} />,
    },
    {
      key: 'jobId',
      header: '',
      width: pixel(96),
      renderCell: (row) =>
        row.status === 'queued' && isAdmin ? (
          <Button
            label={`Abort ${row.jobType} ${row.jobId}`}
            size="sm"
            variant="secondary"
            isLoading={busy === row.jobId}
            onClick={async () => {
              setBusy(row.jobId)
              try {
                await guard(() => abort.mutateAsync([row.jobId]))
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
      {gap && (
        <Banner
          status="warning"
          title="The GPU queue did not load"
          description={gap}
        />
      )}
      {jobs ? (
        <Table
          data={jobs}
          columns={columns}
          idKey="jobId"
          density="compact"
          aria-label="GPU queue jobs"
        />
      ) : (
        <SkeletonTable columns={columns} rows={4} density="compact" />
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
  const { page, busy, error, change } = useRunsPage()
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
            <Heading level={2}>My recent runs</Heading>
            <Deferred query={recentWorkbenchRunsQuery(range ?? 'all')}>
              {(recent) =>
                isBackendGap(recent) ? (
                  <Banner
                    status="warning"
                    title="Your runs did not load"
                    description={recent.gap}
                  />
                ) : (
                  <WorkbenchRuns runs={recent?.runs} />
                )
              }
            </Deferred>
          </VStack>
          <Deferred query={gpuQueueQuery()}>
            {(jobs) => (
              <GpuQueue
                jobs={isBackendGap(jobs) ? [] : jobs}
                gap={isBackendGap(jobs) ? jobs.gap : undefined}
              />
            )}
          </Deferred>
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
