import { pageSsr } from '#/lib/pageSsr'
import { useEffect, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { PageFrame } from '#/components/PageFrame'
import { abortGpuJobWrite } from '#/data/writes'
import { useQueryClient } from '@tanstack/react-query'
import { useDataMutation } from '#/lib/mutation'
import { AnalysisRunDialog } from '#/components/dialogs/AnalysisRunDialog'
import type {
  AnalysisResultsData,
  AnalysisSourceGap,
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
import {
  gpuJobName,
  gpuJobNoPage,
  gpuJobResult,
  runsOfTab,
  TAB_PATHS,
} from '#/data/analysisPaths'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { AnalysisRunsTable } from '#/components/analyzers/AnalysisRunsTable'
import { ActionLink } from '#/components/ActionLink'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { analysisTabs } from '#/lib/navFamilies'
import { ensure, usePageQuery } from '#/lib/query'
import { analysisResultsQuery } from '#/data/resources'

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

type ResultsSearch = { tab?: AnalyzerTab; limit?: number }
type ResultsTab = Exclude<AnalyzerTab, 'workbench'>

export const Route = createFileRoute('/_layout/payload-workbench/results')({
  ssr: pageSsr,
  staticData: {
    // Shared with the CAPE, GitHub and RevDeck lists and the sandbox's live
    // view, which are tabs of these results in the top bar. The workbench
    // counts runs; an analyzer, its results in the range.
    viewTabs: analysisTabs((id, loaded) => {
      const data = loaded as AnalysisResultsData | undefined
      if (id === 'workbench') return data?.runs.length
      // Each tab's count is the rows that tab lists: the same runs, from the same answer.
      return TABS.some((t) => t.id === id) && data?.analysisRuns
        ? runsOfTab(data.analysisRuns, id as AnalyzerTab).length
        : undefined
    }),
  },
  validateSearch: (search: Record<string, unknown>): ResultsSearch => ({
    tab: TABS.some((t) => t.id === search.tab)
      ? (search.tab as AnalyzerTab)
      : undefined,
    // How many runs each cursor-paged store loads (the "Show more" control).
    limit:
      typeof search.limit === 'number' && search.limit > 0
        ? Math.min(Math.floor(search.limit), 5000)
        : undefined,
  }),
  // The app-wide range (?range=), defaulting to All time on this page (defaultRangeOf).
  loaderDeps: ({ search }) => ({ range: search.range, limit: search.limit }),
  loader: ({ deps, context }) =>
    ensure(context, analysisResultsQuery(deps.range ?? 'all', deps.limit)),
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

function GpuQueue({ jobs }: { jobs: GpuJob[] | undefined }) {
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

function NewRunAction({
  onQueued,
}: {
  onQueued: (run: { run: WorkbenchRun; reused: boolean }) => void
}) {
  const isAdmin = useIsAdmin()
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  if (!isAdmin) return null
  return (
    <>
      <Button
        label="New analysis run"
        size="sm"
        onClick={() => setCreating(true)}
      />
      <AnalysisRunDialog
        isOpen={creating}
        onOpenChange={setCreating}
        onQueued={(run) => {
          onQueued(run)
          void queryClient.invalidateQueries({
            queryKey: analysisResultsQuery.key,
          })
        }}
      />
    </>
  )
}

/** The workbench: a job console, not a list of results. The runs and the
 * queue they wait in, side by side where both fit (the queue's table needs
 * about 900 px); stacked below that. The view renders in the browser, so
 * the width is known before it paints. */
function WorkbenchView({ data }: { data: AnalysisResultsData | undefined }) {
  const [queued, setQueued] = useState<{
    run: WorkbenchRun
    reused: boolean
  } | null>(null)
  const sideBySide = useMediaQuery('(min-width: 1800px)')
  return (
    <PageFrame
      title="Analysis results"
      description={TABS[0].description}
      actions={<NewRunAction onQueued={setQueued} />}
    >
      <VStack gap={6}>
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
            <WorkbenchRuns runs={data?.runs} />
          </VStack>
          <GpuQueue jobs={data?.gpuQueue} />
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
          <AnalysisRunsTable runs={data?.analysisRuns} />
        </VStack>
      </VStack>
    </PageFrame>
  )
}

/** One analyzer tab: every run of its paths in the range, from the same answer the
 * tab count reads (the count is the number of rows listed). */
function ResultsView({
  tab,
  data,
}: {
  tab: ResultsTab
  data: AnalysisResultsData | undefined
}) {
  const meta = TABS.find((t) => t.id === tab)!
  const runs = data?.analysisRuns
    ? runsOfTab(data.analysisRuns, tab)
    : undefined
  return (
    <PageFrame
      title="Analysis results"
      description={meta.description}
      actions={<NewRunAction onQueued={() => undefined} />}
    >
      <AnalysisRunsTable
        runs={runs}
        paths={TAB_PATHS[tab]}
        label={`${meta.label} runs`}
      />
    </PageFrame>
  )
}

/** The sources that did not load, named, so the rows that are shown are
 * read as partial. Nothing renders when every source answered. */
function MissingSources({
  missing,
}: {
  missing: AnalysisSourceGap[] | undefined
}) {
  if (!missing?.length) return null
  const names = missing.map((gap) => gap.label).join(', ')
  const reasons = missing
    .map((gap) => `${gap.label}: ${gap.reason}`)
    .join(' · ')
  return (
    <Banner
      status="warning"
      title={`Some results are missing: ${names}`}
      description={`The rest of this page loaded. ${reasons}`}
    />
  )
}

/** Says when a store holds more runs in the range than the page loaded, and
 * loads five times as many per store (the server walks the cursor for them). */
function MoreRunsBar({
  limit,
  workbenchCapped,
}: {
  limit: number
  workbenchCapped: boolean
}) {
  const navigate = useNavigate()
  const next = Math.min(limit * 5, 5000)
  const more = (
    <Button
      label={`Show up to ${next.toLocaleString('en-GB')} per store`}
      variant="secondary"
      size="sm"
      isDisabled={limit >= 5000}
      onClick={() =>
        void navigate({
          to: '.',
          search: (prev: Record<string, unknown>) => ({ ...prev, limit: next }),
          replace: true,
        })
      }
    />
  )
  return (
    <HStack gap={2} vAlign="center">
      <Text type="supporting">
        Each analyzer shows its newest {limit.toLocaleString('en-GB')} runs in
        this range. Some hold more.
        {/* Only a backend without the run-list cursor (dash#554) caps it. */}
        {workbenchCapped &&
          ` The workbench list holds at most ${Math.min(limit, 500).toLocaleString('en-GB')} runs here, so older runs are not listed.`}
      </Text>
      {more}
    </HStack>
  )
}

function AnalysisResultsPage() {
  const { range, limit } = Route.useLoaderDeps()
  const data = usePageQuery(analysisResultsQuery(range ?? 'all', limit))
  const { tab = 'workbench' } = Route.useSearch()
  const more =
    data?.next && Object.keys(data.next).length > 0 ? (limit ?? 100) : undefined
  return (
    <>
      <MissingSources missing={data?.missing} />
      {more !== undefined && (
        <MoreRunsBar
          limit={more}
          workbenchCapped={data?.next?.workbench === 'capped'}
        />
      )}
      {tab === 'workbench' ? (
        <WorkbenchView data={data} />
      ) : (
        <ResultsView tab={tab} data={data} />
      )}
    </>
  )
}
