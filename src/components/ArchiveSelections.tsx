// apiary-dashboard#673: the operator's archive selections, each resumable.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@astryxdesign/core/Link'
import { VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import type { ArchiveSelectionListWire } from '#/data/contracts/evidence'
import { archiveSelectionsQuery } from '#/data/resources'
import { formatDateTime } from '#/lib/format'
import { orPending } from '#/lib/pending'

type Row = ArchiveSelectionListWire['selections'][number]

const columns: TableColumn<Row>[] = [
  {
    key: 'parent_sha256',
    header: 'Archive',
    width: proportional(3),
    renderCell: (row) => (
      <Link href={`/analysis/archive/${row.id}`}>
        <Text type="code" maxLines={1}>
          {row.parent_sha256}
        </Text>
      </Link>
    ),
  },
  { key: 'state_label', header: 'State', width: proportional(1) },
  {
    key: 'expires_at',
    header: 'Choice open until',
    width: proportional(1),
    renderCell: (row) => formatDateTime(row.expires_at),
  },
]

/** Nothing is drawn for an operator who never listed an archive. */
export function ArchiveSelections() {
  const data = orPending(useQuery(archiveSelectionsQuery()).data)
  if (!data?.selections.length) return null
  return (
    <VStack gap={3}>
      <Heading level={2}>Your archive selections</Heading>
      <Table
        data={data.selections}
        columns={columns}
        idKey="id"
        density="compact"
      />
    </VStack>
  )
}
