/**
 * One attack-vector list (ports or protocols) across the selected sensors
 * (dash#525). Each row is the value's count over the whole selection; it
 * expands to the count each sensor contributed, with that sensor's page and
 * its own drill-down into the events, so the combined number is never the
 * only thing shown.
 */
import { useState } from 'react'
import { Link } from '@astryxdesign/core/Link'
import {
  Table,
  pixel,
  proportional,
  useTableRowExpansion,
} from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { EntityLink } from '#/components/EntityLink'
import { NotAvailable } from '#/components/DashboardBlocks'
import type { VectorRow } from '#/data/types'
import { formatNumber } from '#/lib/format'
import { tableDensity, usePreferences } from '#/lib/prefs'

/** The event explorer's filters for one value: the sensors, the value, the range. */
export function vectorHref(
  param: 'port' | 'proto',
  value: string,
  sensors: string[],
  range: string | undefined,
): string {
  const search = new URLSearchParams({
    sensor: sensors.join(','),
    [param]: value,
  })
  if (range) search.set('range', range)
  return `/events?${search.toString().replaceAll('%2C', ',')}`
}

/** A part of a whole as a percentage: 100% only when it is all of it, so a
 * sensor with nearly every event reads ">99.9%", never a rounded 100.0%. */
export function share(part: number, whole: number): string {
  if (whole <= 0) return '—'
  if (part === whole) return '100%'
  const percent = (part / whole) * 100
  if (percent > 99.9) return '>99.9%'
  if (percent > 0 && percent < 0.1) return '<0.1%'
  return `${percent.toFixed(1)}%`
}

/** Who contributed, in one line: the only sensor, or the busiest and how many more. */
function contributors(row: VectorRow): string {
  if (row.bySensor.length === 0) return '—'
  const [top, ...rest] = row.bySensor
  if (rest.length === 0) return top.sensor
  return `${top.sensor} ${share(top.count, row.count)} · ${rest.length} more`
}

type Split = { id: string; sensor: string; count: number }

function SplitTable({
  row,
  param,
  range,
  label,
}: {
  row: VectorRow
  param: 'port' | 'proto'
  range: string | undefined
  label: string
}) {
  const prefs = usePreferences()
  const columns: TableColumn<Split>[] = [
    {
      key: 'sensor',
      header: 'Sensor',
      width: proportional(1),
      renderCell: (split) => <EntityLink kind="sensor" id={split.sensor} />,
    },
    {
      key: 'count',
      header: 'Events',
      width: pixel(96),
      align: 'end',
      renderCell: (split) => (
        <Link href={vectorHref(param, row.label, [split.sensor], range)}>
          {formatNumber(split.count)}
        </Link>
      ),
    },
    {
      key: 'share',
      header: 'Share',
      width: pixel(72),
      align: 'end',
      renderCell: (split) => (
        <Text type="supporting">{share(split.count, row.count)}</Text>
      ),
    },
  ]
  return (
    <Table
      data={row.bySensor.map((split) => ({ id: split.sensor, ...split }))}
      columns={columns}
      idKey="id"
      density={tableDensity(prefs)}
      textOverflow="truncate"
      aria-label={`${label} ${row.label}, by sensor`}
    />
  )
}

export function AttackVectorTable({
  header,
  label,
  rows,
  param,
  sensors,
  range,
}: {
  header: string
  label: string
  rows: VectorRow[] | null
  param: 'port' | 'proto'
  /** The selected sensors: the drill-down of a row's total filters on them. */
  sensors: string[]
  range: string | undefined
}) {
  const prefs = usePreferences()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const expansion = useTableRowExpansion<VectorRow & Record<string, unknown>>({
    expandedKeys: expanded,
    onToggle: (key) =>
      setExpanded((prev) => {
        const next = new Set(prev)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      }),
    getRowKey: (row) => row.id,
    getIsItemExpandable: (row) => row.bySensor.length > 0,
    renderExpanded: (row) => (
      <SplitTable row={row} param={param} range={range} label={label} />
    ),
    hasRowClickExpansion: true,
  })
  if (rows === null) return <NotAvailable />
  if (rows.length === 0) return <Text type="supporting">Nothing recorded.</Text>
  const columns: TableColumn<VectorRow & Record<string, unknown>>[] = [
    {
      key: 'label',
      header,
      width: proportional(1),
      renderCell: (row) => (
        <Link href={vectorHref(param, row.label, sensors, range)}>
          {row.label}
        </Link>
      ),
    },
    {
      key: 'bySensor',
      header: 'Sensors',
      width: proportional(1),
      renderCell: (row) => (
        <Text type="supporting" maxLines={1}>
          {contributors(row)}
        </Text>
      ),
    },
    {
      key: 'count',
      header: 'Count',
      width: pixel(88),
      align: 'end',
      renderCell: (row) => formatNumber(row.count),
    },
  ]
  return (
    <Table
      data={rows}
      columns={columns}
      idKey="id"
      density={tableDensity(prefs)}
      textOverflow="truncate"
      aria-label={label}
      plugins={{ expansion }}
    />
  )
}
