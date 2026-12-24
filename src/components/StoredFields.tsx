// Every stored field of one record (APIARY#4373). The backend writes the rows,
// searches them and pages them; this only shows its answer.
import { useState } from 'react'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useQuery } from '@tanstack/react-query'
import { Panel } from '#/components/DashboardBlocks'
import { SkeletonTable } from '#/components/SkeletonTable'
import { recordFieldsQuery } from '#/data/resources'
import type { RecordFieldRow, RecordKind } from '#/data/types'
import { orPending } from '#/lib/pending'
import { keepWithin } from '#/lib/query'

const COLUMNS: TableColumn<RecordFieldRow>[] = [
  { key: 'source', header: 'Record', width: pixel(160) },
  {
    key: 'label',
    header: 'Field',
    width: proportional(1),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Text>{row.label}</Text>
        <Text type="supporting">{row.path}</Text>
      </VStack>
    ),
  },
  {
    key: 'value',
    header: 'Stored value',
    width: proportional(2),
    renderCell: (row) =>
      row.state === 'empty' ? (
        <Text type="supporting">Stored empty</Text>
      ) : row.state === 'redacted' ? (
        <Text type="supporting">Hidden for your role</Text>
      ) : row.block ? (
        <CodeBlock code={row.value} isWrapped />
      ) : (
        <Text type="code">{row.value}</Text>
      ),
  },
]

export function StoredFields({ kind, id }: { kind: RecordKind; id: string }) {
  const [view, setView] = useState({ q: '', offset: 0 })
  const read = useQuery({
    ...keepWithin(2, recordFieldsQuery(kind, id, view)),
  })
  const answer = orPending(read.data)
  return (
    <Panel title="Stored fields">
      <VStack gap={2}>
        <TextInput
          label="Search field names and values"
          isLabelHidden
          placeholder="Search field names and values"
          size="sm"
          width="100%"
          hasClear
          value={view.q}
          onChange={(q) => setView({ q, offset: 0 })}
        />
        {answer ? (
          <VStack gap={0.5}>
            {answer.sources.map((source) => (
              <Text key={source.title} type="supporting">
                {source.title}: {source.note || `${source.fields} fields`}
              </Text>
            ))}
            <Text type="supporting">{answer.range_text}</Text>
          </VStack>
        ) : (
          <Skeleton width={160} height={16} />
        )}
        {!answer ? (
          <SkeletonTable columns={COLUMNS} rows={10} density="compact" />
        ) : answer.rows.length === 0 ? (
          <Text type="supporting">{answer.empty_text}</Text>
        ) : (
          <VStack aria-busy={read.isPlaceholderData || undefined}>
            <Table
              data={answer.rows}
              columns={COLUMNS}
              idKey="id"
              density="compact"
              aria-label="Stored fields"
            />
          </VStack>
        )}
        {answer && answer.total > answer.size && (
          <HStack hAlign="end">
            <Pagination
              page={Math.floor(answer.offset / answer.size) + 1}
              onChange={(page) =>
                setView({ q: view.q, offset: (page - 1) * answer.size })
              }
              totalItems={answer.total}
              pageSize={answer.size}
              variant="count"
            />
          </HStack>
        )}
      </VStack>
    </Panel>
  )
}
