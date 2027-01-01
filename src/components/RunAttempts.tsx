// Every attempt of a run and whether its guest was cleaned up afterwards
// (apiary-dashboard#941, APIARY#4697). The record of each attempt comes with
// the run (`attempt_log`) and is shown as it is. A clean-up says something
// about the guest after the run, never about the analysis: it has its own
// words and colours, and none of them is a run state's.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import type { RunAttemptWire } from '#/data/contracts/evidence'
import { workbenchRunQuery } from '#/data/resources'
import { runState } from '#/data/runState'
import { describeError } from '#/lib/actionError'
import { formatDateTime } from '#/lib/format'
import { orPending } from '#/lib/pending'

type Row = RunAttemptWire

const rowKey = (row: Row) => `${row.analyzer_id} ${row.number}`

const CLEANUPS: Record<string, { label: string; color: TokenColor }> = {
  passed: { label: 'Clean-up confirmed', color: 'green' },
  failed: { label: 'Clean-up not confirmed', color: 'orange' },
  pending: { label: 'Clean-up check pending', color: 'blue' },
  unmeasured: { label: 'Clean-up not measured', color: 'yellow' },
  not_applicable: { label: 'No clean-up needed', color: 'default' },
}
const ISOLATION: Record<string, string> = {
  passed: 'Isolation check before the start: passed',
  failed: 'Isolation check before the start: failed',
  unmeasured: 'Isolation check before the start: not measured',
}
const OBSERVATION: Record<string, string> = {
  stale: 'The last check was too old to count',
  missing: 'The host had reported no check',
}
const DECISION: Record<string, string> = {
  admitted: 'Admitted',
  refused: 'Refused',
}

/** A time the host reported, or when our service first saw it. */
function Seen({ at, source }: { at?: string; source?: string }) {
  if (!at) return <Text type="supporting">Not recorded</Text>
  return (
    <VStack gap={0}>
      <Text type="supporting">{formatDateTime(at)}</Text>
      {source === 'observed' && <Text type="supporting">First seen then</Text>}
    </VStack>
  )
}

const columns: TableColumn<Row>[] = [
  {
    key: 'state',
    header: 'Analysis',
    width: proportional(2, { minWidth: 160 }),
    renderCell: (row) => (
      <VStack gap={1}>
        {row.state ? (
          <RunStateToken state={runState(row.state)} />
        ) : (
          <Text>Not finished</Text>
        )}
        {row.reason && <Text type="supporting">{row.reason}</Text>}
      </VStack>
    ),
  },
  {
    key: 'cleanup',
    header: 'Guest afterwards',
    width: proportional(2, { minWidth: 184 }),
    renderCell: ({ cleanup }) => {
      if (!cleanup.state) return <Text type="supporting">Not finished</Text>
      const known = CLEANUPS[cleanup.state] as
        | (typeof CLEANUPS)[string]
        | undefined
      return (
        <VStack gap={1}>
          <Token
            size="sm"
            color={known?.color}
            label={known?.label ?? `Clean-up: ${cleanup.state}`}
          />
          {cleanup.reason && <Text type="supporting">{cleanup.reason}</Text>}
          {cleanup.checked_at && (
            <Text type="supporting">
              {`Checked ${formatDateTime(cleanup.checked_at)}`}
            </Text>
          )}
        </VStack>
      )
    },
  },
  {
    key: 'queued_at',
    header: 'Asked for',
    width: proportional(2, { minWidth: 200 }),
    renderCell: ({ queued_at, admission }) => (
      <VStack gap={0}>
        <Seen at={queued_at} />
        {admission.decision && (
          <Text type="supporting">
            {DECISION[admission.decision] ?? admission.decision}
          </Text>
        )}
        {ISOLATION[admission.isolation] && (
          <Text type="supporting">{ISOLATION[admission.isolation]}</Text>
        )}
        {OBSERVATION[admission.observation] && (
          <Text type="supporting">{OBSERVATION[admission.observation]}</Text>
        )}
        {admission.observed_at && (
          <Text type="supporting">
            {`Host checked ${formatDateTime(admission.observed_at)}`}
          </Text>
        )}
      </VStack>
    ),
  },
  {
    key: 'started_at',
    header: 'Started',
    width: pixel(168),
    renderCell: (row) => (
      <Seen at={row.started_at} source={row.started_source} />
    ),
  },
  {
    key: 'finished_at',
    header: 'Finished',
    width: pixel(168),
    renderCell: (row) => (
      <Seen at={row.finished_at} source={row.finished_source} />
    ),
  },
]

/** The run's attempts, oldest first as the backend keeps them; undefined
 * while they load, null when the run itself can't be read. */
export function useRunAttempts(runId: string | undefined) {
  const { data, error, refetch } = useQuery({
    ...workbenchRunQuery(runId ?? ''),
    enabled: runId !== undefined,
    // A host's receipt can come long after the run: ask again on every visit.
    refetchOnMount: true,
  })
  return {
    attempts: orPending(data && (data.attempts ?? [])),
    error:
      orPending(error) ??
      (data === null ? new Error('This run could not be read.') : undefined),
    refetch,
  }
}
export type RunAttemptsRead = ReturnType<typeof useRunAttempts>

const NOTICES: Record<string, { status: 'warning' | 'info'; title: string }> = {
  failed: {
    status: 'warning',
    title: 'The guest was not confirmed clean after the run',
  },
  unmeasured: {
    status: 'info',
    title: 'Whether the guest was cleaned up was not measured',
  },
}

/** What one attempt's clean-up has to say above the run; most say nothing. */
function CleanupNotice({ row, label }: { row: Row; label: string }) {
  const notice = NOTICES[row.cleanup.state] as
    | (typeof NOTICES)[string]
    | undefined
  if (!notice) return null
  return (
    <Banner
      status={notice.status}
      title={notice.title}
      description={
        <VStack gap={0}>
          <Text>
            {`${label}, attempt ${row.number}: ${row.cleanup.reason || 'no reason given'}`}
          </Text>
          <Text type="supporting">
            This is about the guest after the run. The result of the analysis is
            shown separately below.
          </Text>
        </VStack>
      }
    />
  )
}

type Labelled = {
  read: RunAttemptsRead
  /** An analyzer's name, as the run shows it. */
  labelOf: (analyzerId: string) => string
}

/** Above the run's results: every clean-up that failed or was not measured,
 * of earlier attempts too. */
export function CleanupNotices({
  read: { attempts, error, refetch },
  labelOf,
}: Labelled) {
  if (error)
    return (
      <Banner
        status="warning"
        title="The attempts did not load"
        description={`${describeError(error)} Whether the guests were cleaned up is not known here.`}
        endContent={
          <Button
            label="Try again"
            size="sm"
            variant="secondary"
            onClick={() => void refetch()}
          />
        }
      />
    )
  if (!attempts) return <Skeleton height={48} />
  return attempts.map((row) => (
    <CleanupNotice
      key={rowKey(row)}
      row={row}
      label={labelOf(row.analyzer_id)}
    />
  ))
}

/** Every attempt of the run. The backend keeps them oldest first; the list
 * is read from its end, so the newest is on top. */
export function AttemptList({ read: { attempts, error }, labelOf }: Labelled) {
  // The notice above the run says that they did not load.
  if (error) return null
  return (
    <VStack gap={2}>
      <Heading level={4} accessibilityLevel={3}>
        Attempts
      </Heading>
      {!attempts ? (
        <Skeleton height={96} />
      ) : attempts.length === 0 ? (
        <Text type="supporting">
          No record of the single attempts was kept for this run.
        </Text>
      ) : (
        <Table
          data={[...attempts].reverse()}
          columns={[
            {
              key: 'analyzer_id',
              header: 'Attempt',
              width: proportional(1, { minWidth: 144 }),
              renderCell: (row) => (
                <VStack gap={0}>
                  <Text>{labelOf(row.analyzer_id)}</Text>
                  <Text type="supporting">{`Attempt ${row.number}`}</Text>
                </VStack>
              ),
            },
            ...columns,
          ]}
          idKey={rowKey}
          density="compact"
          verticalAlign="top"
          aria-label="Attempts"
        />
      )}
    </VStack>
  )
}
