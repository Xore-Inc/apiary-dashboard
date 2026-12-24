// The key findings matrix (APIARY #4102, phase 2, slice 3): processes, signatures,
// network threats and MITRE techniques against malicious, suspicious and key.
// Each count opens its items below the matrix, every one of them in full.
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { formatNumber } from '#/lib/format'
import { FINDING_CLASSES } from '#/lib/runFindings'
import type { FindingClass, FindingItem, FindingRow } from '#/lib/runFindings'

const CLASS_COLOR: Record<FindingClass, 'red' | 'orange' | 'gray'> = {
  malicious: 'red',
  suspicious: 'orange',
  key: 'gray',
}
const CLASS_LABEL: Record<FindingClass, string> = {
  malicious: 'Malicious',
  suspicious: 'Suspicious',
  key: 'Key',
}

type Picked = { row: FindingRow['id']; cls: FindingClass } | null

export function KeyFindings({ matrix }: { matrix: FindingRow[] }) {
  const [picked, setPicked] = useState<Picked>(null)
  // On a phone the four columns share the width of the page (dash#836).
  const phone = useMediaQuery('(max-width: 639px)')
  const active = picked
    ? matrix.find((row) => row.id === picked.row)
    : undefined
  const items: FindingItem[] = active && picked ? active.cells[picked.cls] : []
  return (
    <Panel title="Key findings">
      <VStack gap={3}>
        <Table
          data={matrix.map((row) => ({ ...row, id: row.id }))}
          idKey="id"
          density="compact"
          columns={[
            {
              key: 'label',
              header: 'Category',
              width: proportional(2, { minWidth: 96 }),
              renderCell: (row) => <Text weight="semibold">{row.label}</Text>,
            },
            ...FINDING_CLASSES.map((cls) => ({
              key: cls,
              header: CLASS_LABEL[cls],
              width: pixel(phone ? (cls === 'key' ? 56 : 96) : 120),
              renderCell: (row: FindingRow) => {
                const count = row.cells[cls].length
                return count === 0 ? (
                  <Text type="supporting">0</Text>
                ) : (
                  <Button
                    label={`${CLASS_LABEL[cls]} ${row.label}: ${count} item(s)`}
                    size="sm"
                    variant={
                      picked?.row === row.id && picked.cls === cls
                        ? 'secondary'
                        : 'ghost'
                    }
                    aria-pressed={picked?.row === row.id && picked.cls === cls}
                    onClick={() =>
                      setPicked(
                        picked?.row === row.id && picked.cls === cls
                          ? null
                          : { row: row.id, cls },
                      )
                    }
                  >
                    {formatNumber(count)}
                  </Button>
                )
              },
            })),
          ]}
        />
        {matrix.map((row) =>
          row.note ? (
            <Text
              key={row.id}
              type="supporting"
            >{`${row.label}: ${row.note}`}</Text>
          ) : null,
        )}
        {active && picked && (
          <VStack gap={2}>
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Token
                size="sm"
                color={CLASS_COLOR[picked.cls]}
                label={CLASS_LABEL[picked.cls]}
              />
              <Text weight="semibold">{`${active.label}: ${items.length} item(s)`}</Text>
            </HStack>
            {items.length === 0 ? (
              <Text type="supporting">Nothing in this class.</Text>
            ) : (
              <Table
                data={items.map((item) => ({ ...item, id: item.id }))}
                idKey="id"
                density="compact"
                columns={[
                  {
                    key: 'label',
                    header: 'Item',
                    width: proportional(2),
                    renderCell: (item) =>
                      item.href ? (
                        <ActionLink href={item.href}>{item.label}</ActionLink>
                      ) : (
                        <Text type="code">{item.label}</Text>
                      ),
                  },
                  {
                    key: 'detail',
                    header: 'Detail',
                    width: proportional(3),
                    renderCell: (item) => (
                      <Text type="code">{item.detail || '—'}</Text>
                    ),
                  },
                ]}
              />
            )}
          </VStack>
        )}
      </VStack>
    </Panel>
  )
}
