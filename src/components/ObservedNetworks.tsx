import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { Panel } from '#/components/DashboardBlocks'
import { EntityLink } from '#/components/EntityLink'
import type { ObservedNetworkWire } from '#/data/contracts/sources'
import { formatDateTime, formatNumber } from '#/lib/format'

type Row = ObservedNetworkWire & Record<string, unknown>

const columns: TableColumn<Row>[] = [
  {
    key: 'as_number',
    header: 'AS number',
    width: proportional(1, { minWidth: 130 }),
    renderCell: (row) =>
      row.as_number === null ? (
        <Text color="secondary">not recorded</Text>
      ) : (
        <EntityLink kind="asn" id={`AS${row.as_number}`}>
          {`AS${row.as_number}`}
        </EntityLink>
      ),
  },
  {
    key: 'organization',
    header: 'Organization',
    width: proportional(2, { minWidth: 200 }),
    renderCell: (row) =>
      row.organization ?? <Text color="secondary">not recorded</Text>,
  },
  {
    key: 'count',
    header: 'Events',
    width: proportional(1, { minWidth: 90 }),
    renderCell: (row) => formatNumber(row.count),
  },
  {
    key: 'first',
    header: 'First seen with it',
    width: proportional(1, { minWidth: 170 }),
    renderCell: (row) => formatDateTime(row.first),
  },
  {
    key: 'last',
    header: 'Last seen with it',
    width: proportional(1, { minWidth: 170 }),
    renderCell: (row) => formatDateTime(row.last),
  },
]

/**
 * APIARY#4727: when the events of one address named more than one network,
 * every pair as it was recorded with them. Nothing is drawn for the usual
 * single network, which the facts above already name.
 */
export function ObservedNetworks({
  networks,
  complete,
}: {
  networks: ObservedNetworkWire[]
  complete: boolean
}) {
  if (networks.length === 0 || (networks.length === 1 && complete)) return null
  return (
    <Panel title="Networks">
      <VStack gap={2}>
        <Text type="supporting">
          Each row is an AS number and organization that events carried
          together, as recorded when they arrived. A change of network does not
          by itself mean somebody else is behind the address.
        </Text>
        <Collapsible
          trigger={`${complete ? '' : 'At least '}${formatNumber(networks.length)} network ${networks.length === 1 ? 'entry' : 'entries'} observed`}
        >
          <Table
            data={networks as Row[]}
            columns={columns}
            idKey={(row) => `${row.as_number} ${row.organization}`}
            density="compact"
            aria-label="Networks observed"
          />
        </Collapsible>
      </VStack>
    </Panel>
  )
}
