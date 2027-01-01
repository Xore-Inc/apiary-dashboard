// Every download and upload a session's sensor reported, one row per attempt
// (apiary-dashboard#663, APIARY#4664). GET /api/v1/sessions/{id}/transfers
// orders, counts and pages them, and says what became of each: what the sensor
// reported, whether the bytes are stored and whether the report came late are
// three different things. An address is shown as text, never opened or linked.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import { Panel } from '#/components/DashboardBlocks'
import { EntityLink } from '#/components/EntityLink'
import { ForwardPager } from '#/components/ForwardPager'
import { PanelBackendGap } from '#/components/PanelBackendGap'
import type {
  SessionTransferWire,
  SessionTransfersWire,
} from '#/data/contracts/explorer'
import { sessionTransfersQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { formatDateTime, formatNumber } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { keepWithin } from '#/lib/query'

type Row = SessionTransferWire

const DIRECTIONS: Record<string, string> = {
  download: 'Download',
  upload: 'Upload',
}
const OUTCOMES: Record<string, { label: string; color: TokenColor }> = {
  completed: { label: 'Reported as completed', color: 'green' },
  failed: { label: 'Reported as failed', color: 'red' },
}
/** A completed transfer whose bytes are missing is our gap, not the sensor's
 * failure, and reads differently. */
const CAPTURES: Record<string, { label: string; color: TokenColor }> = {
  stored: { label: 'File stored', color: 'green' },
  truncated: { label: 'File stored, cut short', color: 'orange' },
  absent: { label: 'File missing from the store', color: 'orange' },
  record_only: { label: 'Recorded, file no longer held', color: 'orange' },
}

const columns = (asked: string): TableColumn<Row>[] => [
  {
    key: 'at',
    header: 'Time',
    width: pixel(200),
    renderCell: (row) => (
      <VStack gap={1}>
        <EntityLink kind="event" id={row.id}>
          {formatDateTime(row.at)}
        </EntityLink>
        {row.late && (
          <>
            <Token size="sm" color="blue" label="Reported late" />
            <Text type="supporting">
              {row.session_closed_at
                ? `The session had closed at ${formatDateTime(row.session_closed_at)}`
                : 'After the session had closed'}
            </Text>
          </>
        )}
        {/* Asked for by the id of a flow that carried several sessions. */}
        {row.session !== asked && (
          <Text type="supporting">
            Session <EntityLink kind="session" id={row.session} />
          </Text>
        )}
      </VStack>
    ),
  },
  {
    key: 'direction',
    header: 'Transfer',
    width: proportional(3, { minWidth: 240 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{DIRECTIONS[row.direction] ?? row.direction}</Text>
        {row.url && (
          <Text type="code" wordBreak="break-all">
            {row.url}
          </Text>
        )}
        {row.name && (
          <Text type="supporting" wordBreak="break-all">
            {`Name: ${row.name}`}
          </Text>
        )}
        {row.destination && (
          <Text type="supporting" wordBreak="break-all">
            {`Saved as: ${row.destination}`}
          </Text>
        )}
      </VStack>
    ),
  },
  {
    key: 'outcome',
    header: 'Sensor',
    width: proportional(2, { minWidth: 184 }),
    renderCell: (row) => {
      const outcome = OUTCOMES[row.outcome] as
        | (typeof OUTCOMES)[string]
        | undefined
      return (
        <VStack gap={1}>
          <Token
            size="sm"
            color={outcome?.color}
            label={outcome?.label ?? row.outcome}
          />
          {row.error && (
            <Text type="supporting" wordBreak="break-word">
              {row.error}
            </Text>
          )}
          {row.seen_before && (
            <Text type="supporting">The sensor already had this file</Text>
          )}
        </VStack>
      )
    },
  },
  {
    key: 'capture',
    header: 'Content',
    width: proportional(2, { minWidth: 208 }),
    renderCell: (row) => <Content row={row} />,
  },
]

function Content({ row }: { row: Row }) {
  if (!row.sha256)
    return (
      <Text type="supporting">
        {row.outcome === 'failed'
          ? 'No content'
          : 'Reported without a checksum'}
      </Text>
    )
  const capture = CAPTURES[row.capture] as (typeof CAPTURES)[string] | undefined
  return (
    <VStack gap={1}>
      <Token
        size="sm"
        color={capture?.color}
        label={capture?.label ?? row.capture}
      />
      {/* Only what the store has a record of has a page. */}
      {row.capture === 'stored' ||
      row.capture === 'truncated' ||
      row.capture === 'record_only' ? (
        <EntityLink kind="payload" id={row.sha256} />
      ) : (
        <Text type="code" wordBreak="break-all">
          {row.sha256}
        </Text>
      )}
    </VStack>
  )
}

/** The backend's own counts, over every page. */
function Totals({ totals }: { totals: SessionTransfersWire['totals'] }) {
  const n = formatNumber
  return (
    <VStack gap={0}>
      <Text>
        {`Attempts: ${n(totals.attempts)}. Completed: ${n(totals.completed)}, failed: ${n(totals.failed)}, reported late: ${n(totals.late)}. Different files: ${n(totals.distinct_content)}.`}
      </Text>
      {totals.replayed > 0 && (
        <Text type="supporting">
          {`Reports that arrived again and are not counted: ${n(totals.replayed)}.`}
        </Text>
      )}
      {totals.terminal_logs > 0 && (
        <Text type="supporting">
          {`The list of payloads above also counts terminal recordings, which are not transfers: ${n(totals.terminal_logs)}.`}
        </Text>
      )}
    </VStack>
  )
}

/** One page of the history; null from a backend that does not serve it. */
export function useSessionTransfersPage(id: string, after: string | undefined) {
  const { data, error, refetch, isPlaceholderData } = useQuery(
    keepWithin(1, sessionTransfersQuery(id, after ?? '')),
  )
  return {
    data: orPending(data),
    error: orPending(error),
    refetch,
    isPlaceholderData,
  }
}

export function SessionTransfers({
  id,
  after,
  page: { data, error, refetch, isPlaceholderData },
}: {
  id: string
  after: string | undefined
  page: ReturnType<typeof useSessionTransfersPage>
}) {
  const here = `/sessions/${encodeURIComponent(id)}/downloads`
  return (
    <Panel title="Transfers">
      <VStack
        gap={3}
        aria-busy={(data === undefined && !error) || isPlaceholderData}
      >
        {error ? (
          <Banner
            status="error"
            title="The transfers did not load"
            description={describeError(error)}
            endContent={
              <Button
                label="Try again"
                size="sm"
                variant="secondary"
                onClick={() => void refetch()}
              />
            }
          />
        ) : data === undefined ? (
          <Skeleton height={200} />
        ) : data === null ? (
          <PanelBackendGap detail="The backend has no transfer history for this session. Whether transfers failed is not known." />
        ) : (
          <>
            {data.truncated && (
              <Banner
                status="warning"
                title="Not every report was read"
                description="The session has more reports than one lookup reads. The list and the counts cover the first of them."
              />
            )}
            {data.totals.attempts === 0 ? (
              <Text>
                No download or upload was reported in this session. Of the
                sensors, only Cowrie reports each attempt.
              </Text>
            ) : (
              <>
                <Totals totals={data.totals} />
                <Table
                  data={data.rows}
                  columns={columns(id)}
                  idKey="id"
                  density="compact"
                  verticalAlign="top"
                  aria-label="Transfers"
                />
              </>
            )}
          </>
        )}
        <ForwardPager
          of="transfers"
          first={after ? here : undefined}
          next={
            !error && data?.next
              ? `${here}?after=${encodeURIComponent(data.next)}`
              : undefined
          }
        />
      </VStack>
    </Panel>
  )
}
