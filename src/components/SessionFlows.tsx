// APIARY#4075: a session's network flows. Every telemetry family that saw a
// connection (the sensor, Suricata, Zeek, huginn, portbridge, Traefik) carries
// its Community ID, so one row is one connection with everyone who recorded
// it, and links to its packets (Arkime, PCAP) and IDS alerts (EveBox).
import { HStack } from '@astryxdesign/core/Stack'
import { Link } from '@astryxdesign/core/Link'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import type { SessionFlow } from '#/data/types'
import { Panel } from '#/components/DashboardBlocks'
import { formatDateTime, formatNumber } from '#/lib/format'
import { tableDensity, usePreferences } from '#/lib/prefs'
import { useShellConfig } from '#/lib/session'
import { flowToolLinks } from '#/lib/toolLinks'

export function SessionFlows({ flows }: { flows: SessionFlow[] | undefined }) {
  const prefs = usePreferences()
  const links = useShellConfig().links
  const columns: TableColumn<SessionFlow>[] = [
    {
      key: 'communityId',
      header: 'Flow (Community ID)',
      width: proportional(1, { minWidth: 220 }),
      renderCell: (row) => (
        <Text type="code" color="inherit">
          {row.communityId}
        </Text>
      ),
    },
    {
      key: 'sensors',
      header: 'Recorded by',
      width: proportional(1, { minWidth: 180 }),
      renderCell: (row) => (
        <Text color="inherit">
          {row.sensors
            .map((s) => `${s.label} (${formatNumber(s.count)})`)
            .join(', ')}
        </Text>
      ),
    },
    {
      key: 'events',
      header: 'Records',
      width: pixel(80),
      align: 'end',
      renderCell: (row) => formatNumber(row.events),
    },
    {
      key: 'first',
      header: 'First',
      width: pixel(150),
      renderCell: (row) => formatDateTime(row.first),
    },
    {
      key: 'last',
      header: 'Last',
      width: pixel(150),
      renderCell: (row) => formatDateTime(row.last),
    },
    {
      key: 'tools',
      header: 'Packets and alerts',
      width: proportional(1, { minWidth: 200 }),
      renderCell: (row) => {
        const tools = flowToolLinks(row, links)
        if (tools.length === 0)
          return (
            <Text type="supporting" color="secondary">
              No packet capture tool configured
            </Text>
          )
        return (
          <HStack gap={3} wrap="wrap">
            {tools.map((tool) => (
              <Link
                key={tool.tool}
                href={tool.href}
                isExternalLink
                label={`${tool.tool}: ${tool.purpose}`}
              >
                {tool.tool}
              </Link>
            ))}
          </HStack>
        )
      },
    },
  ]
  if (flows === undefined) return null
  return (
    <Panel title="Network flows">
      {flows.length === 0 ? (
        <Text type="supporting">
          No record of this session carries a flow key (a sensor the tunnel join
          could not attribute, or a record indexed before the key existed).
        </Text>
      ) : (
        <Table
          data={flows.map((f) => ({ ...f, id: f.communityId }))}
          columns={columns}
          idKey="id"
          density={tableDensity(prefs)}
          aria-label="The session's network flows"
        />
      )}
    </Panel>
  )
}
