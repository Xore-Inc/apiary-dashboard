import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading } from '@astryxdesign/core/Heading'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { FileDispositionsWire } from '#/data/contracts/operations'
import { SkeletonTable } from '#/components/SkeletonTable'
import { formatNumber } from '#/lib/format'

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
    </VStack>
  )
}
