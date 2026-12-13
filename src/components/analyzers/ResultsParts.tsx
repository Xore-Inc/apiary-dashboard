// The analysis results' sub-pages (apiary-dashboard#579) share these parts:
// the tabs' descriptions, the new-run action, the GPU queue and the merged
// runs list. Each sub-page reads one backend list; nothing here reads
// another page's data.
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { AnalysisRunDialog } from '#/components/dialogs/AnalysisRunDialog'
import { ActionLink } from '#/components/ActionLink'
import { CursorPager } from '#/components/CursorPager'
import type { PageMove } from '#/components/CursorPager'
import { SkeletonTable } from '#/components/SkeletonTable'
import { MergedRunsTable } from './MergedRunsTable'
import type { RunListChange } from './MergedRunsTable'
import { RunStateToken } from './RunStateToken'
import { analysisRunsQuery, gpuQueuePageQuery } from '#/data/resources'
import { abortGpuJobWrite } from '#/data/writes'
import type {
  AnalysisRunsPage,
  AnalysisRunsQuery,
  GpuQueuePage,
  GpuQueuePageQuery,
  GpuQueueRow,
  WorkbenchRun,
} from '#/data/types'
import type { RunState } from '#/data/runState'
import { browserTimeZone } from '#/lib/browserZone'
import { useDataMutation } from '#/lib/mutation'
import { useDeferredData } from '#/lib/pending'
import { word } from '#/lib/resultsSearch'
import type {
  QueueSearch,
  ResultTab,
  RunsListSearch,
} from '#/lib/resultsSearch'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'

/** What each sub-page is about, under its title. */
export const RESULTS_DESCRIPTIONS: Record<
  'workbench' | 'queue' | 'all' | ResultTab,
  { label: string; description: string }
> = {
  workbench: {
    label: 'My runs',
    description:
      'Your analysis runs, each analyzer’s progress and result. The GPU queue and every path’s runs are pages of their own.',
  },
  queue: {
    label: 'GPU queue',
    description:
      'Ghidra summaries and RevDeck wait here for the GPU. Only queued jobs can be aborted; a generation already running finishes.',
  },
  all: {
    label: 'All analysis paths',
    description:
      "Every path's runs on every payload: the workbench's own runs, direct sandbox, CAPE and Ghidra runs read from their result indices, and the GPU queue. Filter by path or status.",
  },
  static: {
    label: 'Static analysis',
    description:
      'What each payload is before it runs: the deterministic checks, and the type, platform and verdict they point to.',
  },
  yara: {
    label: 'YARA',
    description: 'Payloads that matched a rule, and the rules they matched.',
  },
  sandbox: {
    label: 'Sandbox',
    description:
      'Detonations: what each payload did when it ran, and the risk it scored.',
  },
  ghidra: {
    label: 'Ghidra',
    description:
      'Decompiled binaries, summarised: what the code sets out to do.',
  },
  cape: {
    label: 'CAPE',
    description:
      'CAPE sandbox runs: the malscore and the signatures each sample triggered.',
  },
  revdeck: {
    label: 'RevDeck',
    description: 'RevDeck walks: the verdict and the steps each run took.',
  },
  github: {
    label: 'GitHub analysis',
    description:
      'Samples published to GitHub for scanning, and what each scanner found.',
  },
}

/** "New analysis run": a link that opens the dialog through the URL
 * (`?new=true`), so the first click opens it whenever it lands. */
export function NewRunAction({
  onQueued,
}: {
  onQueued: (run: { run: WorkbenchRun; reused: boolean }) => void
}) {
  const isAdmin = useIsAdmin()
  const router = useRouter()
  const navigate = useNavigate()
  const search: { new?: true } = useSearch({ strict: false })
  if (!isAdmin) return null
  const href = router.buildLocation({
    to: '.',
    search: (prev: Record<string, unknown>) => ({ ...prev, new: true }),
  } as never).href
  return (
    <>
      <Button label="New analysis run" size="sm" href={href} />
      <AnalysisRunDialog
        isOpen={search.new === true}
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

/** What the GPU queue asks the backend for: its status filter and page. */
export const queueArgs = (search: QueueSearch): GpuQueuePageQuery => ({
  status: search.status,
  page: search.cursor ? undefined : search.page,
  cursor: search.cursor,
  tz: browserTimeZone(),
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
 * under its own skeleton, as a transition (dash#578). Another page or status keeps the rows on screen
 * (marked busy) until the backend answers. */
export function useQueuePage(search: QueueSearch) {
  const queue = useQuery({
    ...gpuQueuePageQuery(queueArgs(search)),
    placeholderData: keepPreviousData,
  })
  return {
    page: useDeferredData(queue.data),
    busy: queue.isPlaceholderData,
    error: queue.data ? undefined : (queue.error ?? undefined),
  }
}

export type ListRead<T> = {
  page: T | undefined
  busy: boolean
  error: unknown
}

export function GpuQueue({
  read,
  search,
  onChange,
}: {
  read: ListRead<GpuQueuePage>
  search: QueueSearch
  onChange: (next: QueueSearch) => void
}) {
  const { page, busy: placeholder, error: readError } = read
  const abort = useDataMutation(abortGpuJobWrite())
  const [busy, setBusy] = useState<string | null>(null)
  const isAdmin = useIsAdmin()
  const { error, guard, clearError } = useGuardedAction()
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
      {error && (
        <Banner
          status="error"
          title="Not aborted"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
      {readError ? (
        <Banner
          status="warning"
          title="The GPU queue did not load"
          description={
            readError instanceof Error ? readError.message : String(readError)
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
              onChange={(status) => onChange({ status: word(status) })}
              options={page.options.statuses}
            />
            <Text type="supporting">{page.range_text}</Text>
          </>
        ) : (
          <Skeleton width={160} height={32} />
        )}
      </HStack>
      {!page ? (
        readError ? null : (
          <SkeletonTable columns={columns} rows={8} density="compact" />
        )
      ) : page.rows.length === 0 ? (
        <Text type="supporting">{page.empty_text}</Text>
      ) : (
        <div aria-busy={placeholder || undefined}>
          <Table
            data={page.rows}
            columns={columns}
            idKey="job_id"
            density="compact"
            aria-label="GPU queue jobs"
          />
        </div>
      )}
      <CursorPager
        paged={page}
        onMove={(move: PageMove) =>
          onChange({ status: search.status, ...move })
        }
      />
    </VStack>
  )
}

/** What a runs list asks the backend for: the range, the tab's paths, the
 * filters and the page (by cursor when it has one). */
export function runsArgs(
  range: string | undefined,
  tab: ResultTab | undefined,
  search: RunsListSearch,
): AnalysisRunsQuery {
  return {
    range: range ?? 'all',
    tab,
    path: search.path,
    status: search.status,
    page: search.cursor ? undefined : search.page,
    cursor: search.cursor,
    tz: browserTimeZone(),
  }
}

/** One runs list's read: the loader's answer first, then each filter or
 * page as it answers, the rows on screen kept (and marked busy) until then.
 * The rows draw as a transition (dash#578), in slices the browser can
 * interrupt, not one long task.
 * Another tab or range is another view: its rows are never shown here. */
export function useRunsPage(
  args: AnalysisRunsQuery,
): ListRead<AnalysisRunsPage> {
  const runs = useQuery({
    ...analysisRunsQuery(args),
    placeholderData: (previous, previousQuery) => {
      const before = previousQuery?.queryKey[1] as AnalysisRunsQuery | undefined
      return before?.range === args.range && before?.tab === args.tab
        ? keepPreviousData(previous)
        : undefined
    },
  })
  return {
    page: useDeferredData(runs.data),
    busy: runs.isPlaceholderData,
    error: runs.data ? undefined : (runs.error ?? undefined),
  }
}

/** One runs list: the sources the backend could not read, a failed read,
 * and the backend's page of runs. A filter starts again at the first page. */
export function RunsList({
  read,
  label,
  onChange,
}: {
  read: ListRead<AnalysisRunsPage>
  label: string
  onChange: (change: RunListChange) => void
}) {
  const { page, busy, error } = read
  return (
    <VStack gap={4}>
      {page?.missing_notice && (
        <Banner status="warning" {...page.missing_notice} />
      )}
      {error ? (
        <Banner
          status="error"
          title="These runs did not load"
          description={error instanceof Error ? error.message : String(error)}
        />
      ) : null}
      <MergedRunsTable
        page={page}
        busy={busy}
        label={label}
        onChange={onChange}
      />
    </VStack>
  )
}

/** The URL change for a runs list's filter or page: a filter drops the page
 * and cursor, a page move sets them. */
export const runsListSearch =
  (change: RunListChange) =>
  (prev: Record<string, unknown>): Record<string, unknown> => ({
    ...prev,
    ...('path' in change ? { path: word(change.path) } : {}),
    ...('status' in change ? { status: word(change.status) } : {}),
    page: change.page && change.page > 1 ? change.page : undefined,
    cursor: change.page && change.page > 1 ? change.cursor : undefined,
  })
