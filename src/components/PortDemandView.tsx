import { Banner } from '@astryxdesign/core/Banner'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { SkeletonTable } from '#/components/SkeletonTable'
import type { PortDemandDay, PortDemandRow } from '#/data/queries.contract'
import { portDemandQuery } from '#/data/resources'
import { formatNumber } from '#/lib/format'
import { usePageQuery } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'

type Ranked = PortDemandRow & { id: string }

const ports: TableColumn<Ranked>[] = [
  {
    key: 'port',
    header: 'Port',
    width: proportional(1),
    renderCell: (row) => `${row.port}/${row.transport}`,
  },
  {
    key: 'rate',
    header: 'Sources per hour watched',
    width: proportional(2),
    renderCell: (row) => row.sources_per_covered_hour.toFixed(2),
  },
  {
    key: 'sourceDays',
    header: 'Source days',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.source_days),
  },
  {
    key: 'attempts',
    header: 'Attempts',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.attempts),
  },
  {
    key: 'peak',
    header: 'Most sources in a day',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.peak_sources),
  },
  {
    key: 'days',
    header: 'Days asked',
    width: proportional(1),
    renderCell: (row) =>
      row.days_answered
        ? `${row.days_asked} (${row.days_answered} answered, left out)`
        : String(row.days_asked),
  },
]

const DAY_STATE: Record<string, string> = {
  covered: 'whole day watched',
  partial: 'partly watched',
  blind: 'nothing seen, unknown',
  not_computed: 'not computed yet, unknown',
}

const days: TableColumn<PortDemandDay>[] = [
  { key: 'day', header: 'Day', width: proportional(1) },
  {
    key: 'state',
    header: 'State',
    width: proportional(2),
    renderCell: (row) => DAY_STATE[row.state] ?? row.state,
  },
  {
    key: 'hours',
    header: 'Hours watched',
    width: proportional(1),
    renderCell: (row) =>
      row.state === 'not_computed' ? '—' : String(row.covered_hours),
  },
  {
    key: 'loss',
    header: 'Estimated capture loss',
    width: proportional(2),
    renderCell: (row) =>
      row.capture_loss === null
        ? 'not measured'
        : `${(row.capture_loss * 100).toFixed(2)} % over ${row.capture_measured_hours} h`,
  },
]

function Ranking() {
  const demand = usePageQuery(portDemandQuery())
  if (demand === null) {
    return <Banner status="warning" title="The ranking could not be read" />
  }
  return (
    <>
      <VStack gap={3}>
        <Heading level={2}>Ports nothing answers on</Heading>
        {demand ? (
          <Table
            data={demand.ports.map((row) => ({
              ...row,
              id: `${row.transport}/${row.port}`,
            }))}
            columns={ports}
            idKey="id"
            density="compact"
          />
        ) : (
          <SkeletonTable columns={ports} rows={12} density="compact" />
        )}
        <Text type="supporting">
          Passive observation of connection attempts over the last 14 complete
          days, our own addresses left out. A source counts once a day. A day on
          which a port answered anyone is left out for that port, and only each
          day's thousand most-asked ports per transport are counted. A port
          number says nothing about which application was wanted.
        </Text>
      </VStack>
      <VStack gap={3}>
        <Heading level={2}>Days</Heading>
        {demand ? (
          <Table
            data={demand.days}
            columns={days}
            idKey="day"
            density="compact"
          />
        ) : (
          <SkeletonTable columns={days} rows={7} density="compact" />
        )}
      </VStack>
    </>
  )
}

/** APIARY#4661: administrators only; a viewer's page never asks. */
export function PortDemandView() {
  return useIsAdmin() ? (
    <Ranking />
  ) : (
    <Banner status="info" title="Only an administrator may read the ranking" />
  )
}
