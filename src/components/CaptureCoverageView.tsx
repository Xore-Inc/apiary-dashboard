// Which sensors bring in complete files no other sensor does
// (apiary-dashboard#730, APIARY#4701). The backend counts, compares, orders
// and words everything for the chosen period (GET
// /api/v1/source-health/capture-coverage); the period is in the address.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Grid } from '@astryxdesign/core/Grid'
import { Link } from '@astryxdesign/core/Link'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import {
  Table,
  pixel,
  proportional,
  useTableRowExpansion,
} from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { RankBars } from '#/components/charts'
import { EntityLink } from '#/components/EntityLink'
import { SkeletonTable } from '#/components/SkeletonTable'
import { captureCoverageQuery } from '#/data/resources'
import type { CaptureCoverageRow, CaptureLeftOut } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { browserTimeZone } from '#/lib/browserZone'
import { formatNumber } from '#/lib/format'
import { keepWithin } from '#/lib/query'

export type CoverageDays = 1 | 7 | 30

const PERIODS = [
  { days: '1', label: '24 hours' },
  { days: '7', label: '7 days' },
  { days: '30', label: '30 days' },
]

const COLUMNS: TableColumn<CaptureCoverageRow>[] = [
  {
    key: 'sensor',
    header: 'Sensor',
    width: proportional(2, { minWidth: 160 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <EntityLink kind="sensor" id={row.sensor} />
        {row.state !== 'counted' && (
          <Text type="supporting">{row.state_text}</Text>
        )}
      </VStack>
    ),
  },
  ...(
    [
      ['exclusive', 'Only this sensor'],
      ['shared', 'Also others'],
      ['complete', 'Complete files'],
    ] as const
  ).map(([key, header]): TableColumn<CaptureCoverageRow> => ({
    key,
    header,
    width: pixel(136),
    align: 'end',
    // A sensor nobody observed captured an unknown number, not none.
    renderCell: (row) =>
      row.state === 'not_observed' ? '–' : formatNumber(row[key]),
  })),
  {
    key: 'observed',
    header: 'Observed',
    width: proportional(2, { minWidth: 200 }),
    renderCell: (row) => <Text type="supporting">{row.observed.text}</Text>,
  },
]

type OwnFile = CaptureCoverageRow['exclusive_files'][number]

const OWN_FILES: TableColumn<OwnFile>[] = [
  {
    key: 'sha256',
    header: 'File',
    width: proportional(4, { minWidth: 200 }),
    renderCell: (row) => <EntityLink kind="payload" id={row.sha256} />,
  },
  { key: 'kind', header: 'Kind', width: proportional(1, { minWidth: 120 }) },
  { key: 'last_seen_text', header: 'Last reported', width: pixel(200) },
]

function LeftOut({ parts }: { parts: CaptureLeftOut[] }) {
  return parts.map((part) => (
    <Text key={part.reason}>
      {formatNumber(part.files)}: {part.label}
    </Text>
  ))
}

function SensorDetail({ row }: { row: CaptureCoverageRow }) {
  return (
    <VStack gap={3}>
      <Text>
        {row.state_text}. {row.last_file_text}
      </Text>
      {row.inventory_href && (
        <Link href={row.inventory_href}>
          All files from {row.sensor} in the payload inventory
        </Link>
      )}
      {row.overlaps.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold">Files in common with</Text>
          {row.overlaps.map((other) => (
            <HStack key={other.sensor} gap={2} vAlign="center">
              <EntityLink kind="sensor" id={other.sensor} />
              <Text>{formatNumber(other.files)}</Text>
            </HStack>
          ))}
        </VStack>
      )}
      {row.left_out.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold">Reported, but not counted</Text>
          <LeftOut parts={row.left_out} />
        </VStack>
      )}
      {row.exclusive_files.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold">Newest files only this sensor captured</Text>
          <Table
            data={row.exclusive_files}
            columns={OWN_FILES}
            idKey="sha256"
            density="compact"
            aria-label={`Newest files only ${row.sensor} captured`}
          />
        </VStack>
      )}
    </VStack>
  )
}

export function CaptureCoverageView({ days }: { days: CoverageDays }) {
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const { data, error, refetch, isPlaceholderData } = useQuery(
    keepWithin(0, captureCoverageQuery(days, browserTimeZone())),
  )
  const expansion = useTableRowExpansion<CaptureCoverageRow>({
    expandedKeys: expanded,
    onToggle: (key) =>
      setExpanded((before) => {
        const next = new Set(before)
        if (!next.delete(key)) next.add(key)
        return next
      }),
    getRowKey: (row) => row.sensor,
    getIsItemExpandable: () => true,
    renderExpanded: (row) => <SensorDetail row={row} />,
  })
  const fleet = data?.fleet
  return (
    <VStack gap={6}>
      <VStack gap={2}>
        <SegmentedControl
          label="Period"
          value={String(days)}
          onChange={(value) =>
            void navigate({
              to: '/source-health',
              search: {
                view: 'captures',
                days: value === '1' ? 1 : value === '30' ? 30 : undefined,
              },
              replace: true,
            })
          }
        >
          {PERIODS.map((period) => (
            <SegmentedControlItem
              key={period.days}
              value={period.days}
              label={period.label}
            />
          ))}
        </SegmentedControl>
        {/* The numbers' own period: the old one until the new one is here. */}
        {data && <Text type="supporting">{data.window.text}</Text>}
      </VStack>
      {error ? (
        <Banner
          status="error"
          title="The captures could not be counted"
          description={describeError(error)}
          endContent={
            <Button
              label="Try again"
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
            />
          }
        />
      ) : (
        <VStack
          gap={6}
          data-capture-coverage
          aria-busy={!data || isPlaceholderData || undefined}
        >
          {data?.note && (
            <Banner
              status="warning"
              title="Not everything in this period was read"
              description={data.note}
            />
          )}
          <Grid columns={{ minWidth: 200, repeat: 'fit' }} gap={4}>
            <StatTile
              label="Complete files"
              value={fleet?.complete}
              caption="each counted once"
            />
            <StatTile
              label="From one sensor only"
              value={fleet?.exclusive}
              caption="in this period"
            />
            <StatTile
              label="From several sensors"
              value={fleet?.shared}
              caption="in this period"
            />
            <StatTile
              label="Reported files"
              value={fleet?.reported}
              caption="complete or not"
            />
          </Grid>
          <Text type="supporting">{data?.explanation}</Text>
          {data && data.exclusive_by_sensor.length > 0 && (
            <Panel title="Files only one sensor captured">
              <RankBars
                label="Files only one sensor captured"
                rows={data.exclusive_by_sensor}
              />
            </Panel>
          )}
          <VStack gap={3}>
            <Heading level={2}>What each sensor captured</Heading>
            {!data ? (
              <SkeletonTable columns={COLUMNS} rows={3} />
            ) : data.sensors.length === 0 ? (
              <Text>No sensor reported a file in the last 30 days.</Text>
            ) : (
              <Table
                data={data.sensors}
                columns={COLUMNS}
                idKey="sensor"
                aria-label="Complete files by sensor"
                plugins={{ expansion }}
              />
            )}
          </VStack>
          {data && fleet && (
            <Collapsible
              trigger="Reported, but not counted"
              defaultIsOpen={false}
            >
              <VStack gap={1}>
                <LeftOut parts={fleet.left_out} />
                {data.unattributed_text && (
                  <Text>{data.unattributed_text}</Text>
                )}
                {data.not_covered.map((row) => (
                  <HStack key={row.sensor} gap={2} vAlign="center">
                    <EntityLink kind="sensor" id={row.sensor} />
                    <Text>{row.label}</Text>
                  </HStack>
                ))}
                {fleet.left_out.length +
                  data.not_covered.length +
                  data.unattributed_reports ===
                  0 && <Text>Every reported file is counted.</Text>}
              </VStack>
            </Collapsible>
          )}
        </VStack>
      )}
    </VStack>
  )
}
