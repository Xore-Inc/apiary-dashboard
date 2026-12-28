import { proportional, Table } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import type { RunDifferenceWire } from '#/data/contracts/evidence'
import { tableDensity, usePreferences } from '#/lib/prefs'

/** The settings two setups of one target differ in, as the backend worked
 * them out (APIARY#4674). */
export function RunDifferences({
  rows,
  labels,
}: {
  rows: RunDifferenceWire[]
  labels: [string, string]
}) {
  const prefs = usePreferences()
  if (rows.length === 0)
    return <Text type="supporting">The two have the same settings.</Text>
  const columns: TableColumn<RunDifferenceWire>[] = [
    { key: 'setting', header: 'Setting', width: proportional(1) },
    { key: 'a', header: labels[0], width: proportional(1) },
    { key: 'b', header: labels[1], width: proportional(1) },
  ]
  return (
    <Table
      data={rows}
      columns={columns}
      idKey="setting"
      density={tableDensity(prefs)}
      aria-label={`Settings that differ between ${labels[0]} and ${labels[1]}`}
    />
  )
}
