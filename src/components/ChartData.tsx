// A chart's own values as a table (dash#710). The canvas answers a mouse:
// exact counts are in its tooltips, and a cell opens on a click. The table
// has the same rows with real links and buttons, for a keyboard, a screen
// reader and anyone who wants the numbers. Only the chosen one is mounted,
// and both draw what the page already read: switching asks for nothing.
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Link } from '@astryxdesign/core/Link'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import type {
  CountRow,
  HeatmapRow,
  KillChainData,
  SessionClassCounts,
} from '#/data/types'
import { formatNumber, formatTime } from '#/lib/format'

export function ChartOrData({
  label,
  chart,
  data,
}: {
  /** What both show; names the switch. */
  label: string
  chart: () => ReactNode
  data: () => ReactNode
}) {
  const [view, setView] = useState('chart')
  return (
    <VStack gap={3}>
      <HStack hAlign="end">
        <SegmentedControl
          label={`${label}: chart or data`}
          size="sm"
          value={view}
          onChange={setView}
        >
          <SegmentedControlItem value="chart" label="Chart" />
          <SegmentedControlItem value="data" label="Data" />
        </SegmentedControl>
      </HStack>
      {view === 'data' ? data() : chart()}
    </VStack>
  )
}

const count = (value: number) => (
  <Text type="code" hasTabularNumbers>
    {formatNumber(value)}
  </Text>
)

type RankRow = CountRow & { copy: (label: string) => void }

const RANK_COLUMNS: Array<TableColumn<CountRow>> = [
  {
    key: 'label',
    header: 'Value',
    width: proportional(1, { minWidth: 160 }),
    renderCell: (row) => (
      <Text type="code" wordBreak="break-word">
        {row.label}
      </Text>
    ),
  },
  {
    key: 'count',
    header: 'Count',
    width: pixel(96),
    align: 'end',
    renderCell: (row) => count(row.count),
  },
  {
    key: 'copy',
    header: 'Copy',
    width: pixel(80),
    renderCell: (row) => (
      <Button
        label="Copy"
        aria-label={`Copy ${row.label}`}
        size="sm"
        variant="ghost"
        onClick={() => (row as RankRow).copy(row.label)}
      />
    ),
  },
]

export function RankData({
  rows,
  onCopy,
}: {
  rows: CountRow[]
  onCopy: (label: string) => void
}) {
  const data = useMemo(
    () => rows.map((row) => ({ ...row, copy: onCopy })),
    [rows, onCopy],
  )
  return (
    <Table
      data={data}
      columns={RANK_COLUMNS}
      idKey="id"
      density="compact"
      textOverflow="wrap"
    />
  )
}

type CoverageRow = KillChainData['coverage'][number] & Record<string, unknown>

export function CoverageData({
  cells,
  hrefOf,
}: {
  cells: KillChainData['coverage']
  hrefOf?: (technique: string) => string
}) {
  const columns = useMemo<Array<TableColumn<CoverageRow>>>(
    () => [
      {
        key: 'technique',
        header: 'Technique',
        width: proportional(2, { minWidth: 200 }),
        renderCell: (row) => {
          const name = `${row.technique} ${row.name}`
          return hrefOf ? (
            <Link href={hrefOf(row.technique)}>{name}</Link>
          ) : (
            <Text>{name}</Text>
          )
        },
      },
      {
        key: 'tactic',
        header: 'Tactic',
        width: proportional(1, { minWidth: 140 }),
      },
      {
        key: 'events',
        header: 'Events',
        width: pixel(96),
        align: 'end',
        renderCell: (row) => count(row.events),
      },
      {
        key: 'lower_confidence',
        header: 'Lower confidence',
        width: pixel(160),
        align: 'end',
        renderCell: (row) =>
          row.lower_confidence == null
            ? 'not counted'
            : count(row.lower_confidence),
      },
    ],
    [hrefOf],
  )
  return (
    <Table
      data={cells}
      columns={columns}
      idKey={(row) => `${row.tactic}:${row.technique}`}
      density="compact"
    />
  )
}

type ClassRow = SessionClassCounts['rows'][number] & Record<string, unknown>

const CLASS_COLUMNS: Array<TableColumn<ClassRow>> = [
  {
    key: 'label',
    header: 'Class',
    width: proportional(1, { minWidth: 150 }),
  },
  // The numbers come before the sentence, so a narrow screen shows them.
  {
    key: 'sessions',
    header: 'Sessions',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => count(row.sessions),
  },
  { key: 'share', header: 'Share', width: pixel(80), align: 'end' },
  {
    key: 'reason',
    header: 'What it means',
    width: proportional(2, { minWidth: 240 }),
  },
]

/** APIARY#3478: the backend's counts per session class, as it words them. */
export function SessionClassData({
  rows,
}: {
  rows: SessionClassCounts['rows']
}) {
  return (
    <Table
      data={rows}
      columns={CLASS_COLUMNS}
      idKey="class"
      density="compact"
    />
  )
}

const HOUR = 3_600_000

type SensorRow = HeatmapRow & Record<string, unknown>

/** One row per sensor, one column per hour, in the chart's order. */
export function SensorData({
  rows,
  startIso,
}: {
  rows: HeatmapRow[]
  startIso: string
}) {
  const hours = rows[0]?.cells.length ?? 0
  const columns = useMemo<Array<TableColumn<SensorRow>>>(
    () => [
      {
        key: 'sensor',
        header: 'Sensor',
        width: pixel(170),
        renderCell: (row) => (
          <Link href={`/events?sensor=${encodeURIComponent(row.sensor)}`}>
            {row.sensor}
          </Link>
        ),
      },
      ...Array.from({ length: hours }, (_, i) => ({
        key: `h${i}`,
        header: formatTime(
          new Date(Date.parse(startIso) + i * HOUR).toISOString(),
        ).slice(0, 5),
        width: pixel(72),
        align: 'end' as const,
        renderCell: (row: SensorRow) => count(row.cells[i]),
      })),
    ],
    [hours, startIso],
  )
  return (
    <Table
      data={rows as SensorRow[]}
      columns={columns}
      idKey="sensor"
      density="compact"
    />
  )
}
