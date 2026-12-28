import { Banner } from '@astryxdesign/core/Banner'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Grid } from '@astryxdesign/core/Grid'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import type {
  CaptureCollectorWire,
  CaptureWindowWire,
} from '#/data/contracts/operations'
import type { SourceHealth } from '#/data/types'
import { formatDateTime, formatNumber } from '#/lib/format'

/** The backend decides each state; this only words and colours it. */
const STATE: Record<
  string,
  { variant: 'success' | 'warning' | 'error' | 'neutral'; text: string }
> = {
  ok: { variant: 'success', text: 'no loss seen' },
  loss: { variant: 'error', text: 'losing' },
  insufficient_traffic: {
    variant: 'neutral',
    text: 'too little traffic to say',
  },
  incomplete: { variant: 'warning', text: 'partly measured' },
  counters_unavailable: { variant: 'warning', text: 'counters unavailable' },
  no_data: { variant: 'neutral', text: 'no records' },
  stale: { variant: 'warning', text: 'records stopped' },
  not_collected: { variant: 'neutral', text: 'not collected' },
  unavailable: { variant: 'warning', text: 'could not be read' },
}

function CaptureState({ state }: { state: string }) {
  const { variant, text } = STATE[state] ?? { variant: 'neutral', text: state }
  return (
    <HStack gap={2} vAlign="center">
      <StatusDot variant={variant} label={text} />
      <Text>{text}</Text>
    </HStack>
  )
}

const percent = (ratio: number | null) =>
  ratio === null ? '—' : `${(ratio * 100).toFixed(2)} %`

const columns: TableColumn<CaptureWindowWire>[] = [
  {
    key: 'from',
    header: 'Hour from',
    width: proportional(2),
    renderCell: (row) => formatDateTime(row.from),
  },
  {
    key: 'state',
    header: 'State',
    width: proportional(2),
    renderCell: (row) => (
      <VStack gap={1}>
        <CaptureState state={row.state} />
        {row.reset && <Text type="supporting">counters restarted</Text>}
      </VStack>
    ),
  },
  {
    key: 'lost',
    header: 'Lost of total',
    width: proportional(2),
    renderCell: (row) =>
      `${formatNumber(row.lost)} of ${formatNumber(row.total)}`,
  },
  {
    key: 'ratio',
    header: 'Share',
    width: proportional(1),
    renderCell: (row) => percent(row.loss_ratio),
  },
  {
    key: 'measured',
    header: 'Measured',
    width: proportional(2),
    renderCell: (row) =>
      `${formatNumber(Math.round(row.covered_seconds / 60))} min, ${formatNumber(row.samples)} records`,
  },
]

function Collector({
  collector,
  threshold,
}: {
  collector: CaptureCollectorWire
  threshold: number
}) {
  return (
    <Panel title={collector.label}>
      <VStack gap={3}>
        <CaptureState state={collector.state} />
        {collector.sustained_loss && (
          <Banner
            status="warning"
            title={`Loss above ${percent(threshold)} for several hours in a row`}
          />
        )}
        <MetadataList label={{ position: 'start', width: 120 }}>
          <MetadataListItem label="Last record">
            {collector.last_sample
              ? formatDateTime(collector.last_sample)
              : '—'}
          </MetadataListItem>
          <MetadataListItem label="Indexed">
            {collector.last_ingest
              ? formatDateTime(collector.last_ingest)
              : '—'}
          </MetadataListItem>
          <MetadataListItem label="Records">
            {collector.source}
          </MetadataListItem>
        </MetadataList>
        <Text type="supporting">{collector.measure}</Text>
        {collector.windows.length > 0 && (
          <Collapsible trigger="Last 24 hours, hour by hour">
            <Table
              data={collector.windows}
              columns={columns}
              idKey="from"
              density="compact"
            />
          </Collapsible>
        )}
      </VStack>
    </Panel>
  )
}

/** #4654: whether a quiet sensor is quiet or losing what it should see. */
export function CaptureLoss({ capture }: { capture: SourceHealth['capture'] }) {
  if (!capture) return null
  return (
    <VStack gap={3}>
      <Heading level={2}>Capture loss, last hour</Heading>
      <Grid columns={{ minWidth: 640, repeat: 'fit' }} gap={4}>
        {capture.collectors.map((collector) => (
          <Collector
            key={collector.id}
            collector={collector}
            threshold={capture.loss_threshold}
          />
        ))}
      </Grid>
      <Text type="supporting">
        Two measurements that are never combined. A quiet hour reads as too
        little traffic, not as healthy.
      </Text>
    </VStack>
  )
}
