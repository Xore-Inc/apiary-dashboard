import { Banner } from '@astryxdesign/core/Banner'
import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading } from '@astryxdesign/core/Heading'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { FileDispositionsWire } from '#/data/contracts/operations'
import { SkeletonTable } from '#/components/SkeletonTable'
import { formatDateTime, formatNumber } from '#/lib/format'

type Row = FileDispositionsWire['outcomes'][number]

const columns: TableColumn<Row>[] = [
  { key: 'label', header: 'What became of it', width: proportional(3) },
  {
    key: 'files',
    header: 'Files',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.files),
  },
]

/** APIARY#5477: what the importer still holds, as it said it. */
function Importer({
  data,
}: {
  data: FileDispositionsWire['importer'] | undefined
}) {
  if (!data)
    return <Text type="supporting">The importer has not reported.</Text>
  return (
    <VStack gap={2}>
      {data.stale && (
        <Banner
          status="warning"
          title="The importer has stopped reporting"
          description={`Its last report is from ${formatDateTime(data.as_of)}. The numbers below are from then.`}
        />
      )}
      {data.reading_paused && (
        <Banner
          status="error"
          title="The waiting list is full"
          description="No further lines of the file log are read until files can be stored again. The sensor removes its logs and extracted files after its retention time, whether they are stored or not."
        />
      )}
      <Text type="supporting">
        {`Waiting to be stored: ${formatNumber(data.waiting)} of ${formatNumber(data.waiting_max)}`}
        {data.oldest_since
          ? `, oldest since ${formatDateTime(data.oldest_since)}`
          : ''}
        {`. ${formatNumber(data.refused)} refused by the store, ${formatNumber(data.gone)} given up because the file stayed missing or unreadable. Logs removed before they were read to the end: ${formatNumber(data.unread_logs_removed)}. As of ${formatDateTime(data.as_of)}.`}
      </Text>
    </VStack>
  )
}

/** APIARY#4670: the backend's rows, as they are. */
export function FileDispositions({
  data,
}: {
  /** undefined while the page's read is loading; null when it failed. */
  data: FileDispositionsWire | null | undefined
}) {
  return (
    <VStack gap={3}>
      <Heading level={2}>Zeek files, last 24 hours</Heading>
      {data === undefined ? (
        <SkeletonTable columns={columns} rows={4} density="compact" />
      ) : data === null ? (
        <Text type="supporting">These counts could not be read.</Text>
      ) : data.observed === 0 ? (
        <Text type="supporting">No files seen.</Text>
      ) : (
        <>
          <Table
            data={data.outcomes}
            columns={columns}
            idKey="outcome"
            density="compact"
          />
          <Text type="supporting">
            {formatNumber(data.observed)} files seen by the proxy sensor, each
            counted once. Only the unexplained ones are missing without a
            reason.
          </Text>
        </>
      )}
      {data && <Importer data={data.importer} />}
    </VStack>
  )
}
