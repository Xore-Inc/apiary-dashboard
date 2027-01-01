// What a run's record proves about the run, and what it does not (APIARY#4723).
// The backend answers every question, in its order; an answer that is not known
// stays in the table, so a quiet run is not read as a harmless one.
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { RunEvidence } from '#/data/types'
import { formatDateTime } from '#/lib/format'
import { Panel } from './DashboardBlocks'

const COLOR = {
  confirmed: 'green',
  partial: 'orange',
  unavailable: 'gray',
  not_applicable: 'gray',
} as const

const COLUMNS: TableColumn<RunEvidence>[] = [
  {
    key: 'label',
    header: 'What was asked',
    width: proportional(2, { minWidth: 200 }),
  },
  {
    key: 'state',
    header: 'Answer',
    width: pixel(132),
    renderCell: (row) => (
      <Token
        size="sm"
        color={COLOR[row.state] ?? 'gray'}
        label={row.state_label}
      />
    ),
  },
  {
    key: 'detail',
    header: 'Why',
    width: proportional(3, { minWidth: 240 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{row.detail}</Text>
        {row.at && (
          <Text type="supporting">{`Recorded ${formatDateTime(row.at)}`}</Text>
        )}
        {row.source && (
          <Text type="supporting">{`Read from ${row.source}`}</Text>
        )}
      </VStack>
    ),
  },
]

export function RunCoverage({ rows }: { rows?: RunEvidence[] }) {
  if (!rows?.length) return null
  return (
    <Panel title="What this run proves">
      <Table
        data={rows}
        columns={COLUMNS}
        idKey="id"
        density="compact"
        verticalAlign="top"
        aria-label="What this run proves"
      />
    </Panel>
  )
}
