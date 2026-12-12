/**
 * One attack-vector list (ports or protocols) across the selected sensors
 * (dash#525). Each row is the value's count over the whole selection; it
 * expands to the count each sensor contributed, with that sensor's page and
 * its own drill-down into the events, so the combined number is never the
 * only thing shown. Every count, share, contributor line and link is the
 * backend's (GET /api/v1/overview/page?part=vectors, #578).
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
import type { OverviewVectorRow, OverviewVectorSplit } from '#/data/types'
import { tableDensity, usePreferences } from '#/lib/prefs'

const splitColumns: TableColumn<OverviewVectorSplit>[] = [
  {
    key: 'sensor',
    header: 'Sensor',
    width: proportional(1),
    renderCell: (split) => <EntityLink kind="sensor" id={split.sensor} />,
  },
  {
    key: 'count_display',
    header: 'Events',
    width: pixel(96),
    align: 'end',
    renderCell: (split) => <Link href={split.href}>{split.count_display}</Link>,
  },
  {
    key: 'share_display',
    header: 'Share',
    width: pixel(72),
    align: 'end',
    renderCell: (split) => <Text type="supporting">{split.share_display}</Text>,
  },
]

function SplitTable({ row, label }: { row: OverviewVectorRow; label: string }) {
  const prefs = usePreferences()
  return (
    <Table
      data={row.by_sensor}
      columns={splitColumns}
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
}: {
  header: string
  label: string
  rows: OverviewVectorRow[]
}) {
  const prefs = usePreferences()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const expansion = useTableRowExpansion<OverviewVectorRow>({
    expandedKeys: expanded,
    onToggle: (key) =>
      setExpanded((prev) => {
        const next = new Set(prev)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      }),
    getRowKey: (row) => row.id,
    getIsItemExpandable: (row) => row.by_sensor.length > 0,
    renderExpanded: (row) => <SplitTable row={row} label={label} />,
    hasRowClickExpansion: true,
  })
  if (rows.length === 0) return <Text type="supporting">Nothing recorded.</Text>
  const columns: TableColumn<OverviewVectorRow>[] = [
    {
      key: 'label',
      header,
      width: proportional(1),
      renderCell: (row) => <Link href={row.href}>{row.label}</Link>,
    },
    {
      key: 'contributors_display',
      header: 'Sensors',
      width: proportional(1),
      renderCell: (row) => (
        <Text type="supporting" maxLines={1}>
          {row.contributors_display}
        </Text>
      ),
    },
    {
      key: 'count_display',
      header: 'Count',
      width: pixel(88),
      align: 'end',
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
