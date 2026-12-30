// Where upload receipts and stored files disagree (apiary-dashboard#963,
// APIARY#4698). GET /api/v1/payloads/upload/reconciliation compares and counts;
// this only says what each count means. Every read lists the upload folders, so
// it is read when the tab opens and on request, never on the live interval.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import type {
  UploadComparisonWire,
  UploadCountsWire,
} from '#/data/contracts/operations'
import { uploadReceiptsQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { formatDurationMs, formatNumber } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { useIsAdmin } from '#/lib/session'

type Line = { key: keyof UploadCountsWire; label: string; meaning: string }

const LINES: Line[] = [
  {
    key: 'pending_receipts',
    label: 'Unfinished receipts',
    meaning:
      'An upload was started and its receipt was never completed. The file may or may not be stored.',
  },
  {
    key: 'missing_objects',
    label: 'Missing files',
    meaning: 'A receipt says that the file is stored, but it is not there.',
  },
  {
    key: 'unreferenced_objects',
    label: 'Files without a receipt',
    meaning: 'The file is stored, but no receipt names it.',
  },
  {
    key: 'abandoned_temporary_files',
    label: 'Abandoned temporary files',
    meaning: 'What an interrupted upload left behind.',
  },
  {
    key: 'uploads_in_progress',
    label: 'Uploads running now',
    meaning: 'Temporary files that are still recent. Nothing is wrong.',
  },
]

const columns = (counts: UploadCountsWire): TableColumn<Line>[] => [
  {
    key: 'label',
    header: 'What was found',
    width: proportional(3, { minWidth: 240 }),
    renderCell: (line) => (
      <VStack gap={0}>
        <Text>{line.label}</Text>
        <Text type="supporting">{line.meaning}</Text>
      </VStack>
    ),
  },
  {
    key: 'count',
    header: 'Count',
    width: pixel(80),
    align: 'end',
    renderCell: (line) => formatNumber(counts[line.key].count),
  },
  {
    key: 'oldest',
    header: 'Oldest',
    width: pixel(112),
    align: 'end',
    renderCell: (line) => {
      const age = counts[line.key].oldest_age_seconds
      return (
        <Text type="supporting">
          {age === null ? 'None' : formatDurationMs(age * 1000)}
        </Text>
      )
    },
  },
]

function Side({ title, side }: { title: string; side?: UploadComparisonWire }) {
  return (
    <Panel title={title}>
      {!side ? (
        <Skeleton height={240} />
      ) : !side.available ? (
        <Banner
          status="warning"
          title="Folder not readable"
          description="The backend cannot list this upload folder, so nothing was compared. This does not mean that everything is in order."
        />
      ) : (
        <VStack gap={3}>
          {!side.complete && (
            <Banner
              status="warning"
              title="Not every receipt was read"
              description="Files without a receipt may be counted too high, unfinished receipts and missing files too low."
            />
          )}
          <Text type="supporting">
            {`Receipts: ${formatNumber(side.receipts)}. Stored files: ${formatNumber(side.objects)}. The same file can have several receipts.`}
          </Text>
          <Table
            data={LINES}
            columns={columns(side)}
            idKey="key"
            density="compact"
            verticalAlign="top"
            aria-label={title}
          />
        </VStack>
      )}
    </Panel>
  )
}

function Report() {
  const read = useQuery(uploadReceiptsQuery())
  const data = orPending(read.data)
  const error = orPending(read.error)
  return (
    <VStack gap={4} aria-busy={!data && !error}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Text>
          Upload receipts compared with the stored files. This only reads:
          nothing is deleted or repaired.
        </Text>
        <Button
          label="Compare again"
          size="sm"
          variant="secondary"
          isLoading={read.isFetching}
          onClick={() => void read.refetch()}
        />
      </HStack>
      {error && (
        <Banner
          status="error"
          title="Uploads were not compared"
          description={`${describeError(error)}${data ? ' The counts below are from the last successful read.' : ''}`}
        />
      )}
      {(data || !error) && (
        <>
          <Side title="Uploaded samples" side={data?.samples} />
          <Side title="Uploaded tools" side={data?.tools} />
        </>
      )}
    </VStack>
  )
}

/** Uploading is an administrator's, and so is this; nobody else asks for it. */
export function UploadReceipts() {
  return useIsAdmin() ? <Report /> : null
}
