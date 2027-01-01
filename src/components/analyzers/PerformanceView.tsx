// Where analysis time goes (apiary-dashboard#729, APIARY#4708): how long the
// attempts waited, how long they worked, and how long a run took to its first
// result, as three separate figures. GET /api/v1/analysis/performance counts
// only the runs the reader may see. Every figure stands with how many times it
// comes from and how many had none; nothing is filled in here.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { SkeletonTable } from '#/components/SkeletonTable'
import type {
  PerformanceRowWire,
  PerformanceSpansWire,
  PerformanceSplit,
} from '#/data/contracts/evidence'
import { analysisPerformanceQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { formatNumber } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { keepWithin } from '#/lib/query'
import { RESULTS } from '#/lib/resultsSearch'

type Row = PerformanceRowWire

/** One kind of duration: half and nearly all of the times, and the counts. */
function Spans({ spans, of }: { spans: PerformanceSpansWire; of: string }) {
  return (
    <VStack gap={0}>
      {spans.count === 0 ? (
        <Text>No time measured</Text>
      ) : (
        <>
          <Text>{`Half within ${spans.p50_text}`}</Text>
          <Text>{`95% within ${spans.p95_text}`}</Text>
        </>
      )}
      <Text type="supporting">
        {`Measured ${of}: ${formatNumber(spans.count)}. Without a time: ${formatNumber(spans.missing)}.`}
      </Text>
      {spans.approximate > 0 && (
        <Text type="supporting">
          {`Approximate, first seen by a check: ${formatNumber(spans.approximate)}.`}
        </Text>
      )}
      {spans.excluded > 0 && (
        <Text type="supporting">
          {`Left out, the end is before the start: ${formatNumber(spans.excluded)}.`}
        </Text>
      )}
    </VStack>
  )
}

const SPLITS: Record<PerformanceSplit, string> = {
  recipe: 'Saved selection',
  kind: 'Kind of sample',
  size: 'Size of sample',
}

const columns = (by: PerformanceSplit | undefined): TableColumn<Row>[] => [
  {
    key: 'analyzer_id',
    header: 'Analyzer',
    width: proportional(2, { minWidth: 160 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text weight="semibold">{row.display_name}</Text>
        {by && (
          <Text type="supporting">
            {`${SPLITS[by]}: ${row.split || 'not recorded'}`}
          </Text>
        )}
      </VStack>
    ),
  },
  {
    key: 'waiting',
    header: 'Waiting',
    width: proportional(2, { minWidth: 208 }),
    renderCell: (row) => <Spans spans={row.waiting} of="attempts" />,
  },
  {
    key: 'working',
    header: 'Working',
    width: proportional(2, { minWidth: 208 }),
    renderCell: (row) => <Spans spans={row.working} of="attempts" />,
  },
  {
    key: 'total',
    header: 'In all, if completed',
    width: proportional(2, { minWidth: 208 }),
    renderCell: (row) => <Spans spans={row.total} of="attempts" />,
  },
  {
    key: 'report',
    header: 'Until the report was there',
    width: proportional(2, { minWidth: 208 }),
    renderCell: (row) =>
      row.report ? (
        <Spans spans={row.report} of="attempts" />
      ) : (
        <Text>Not reported</Text>
      ),
  },
  {
    key: 'attempts',
    header: 'Attempts',
    width: pixel(168),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{formatNumber(row.attempts)}</Text>
        <Text type="supporting">
          {`Retries: ${formatNumber(row.retries)}. Not finished: ${formatNumber(row.open)}.`}
        </Text>
        {Object.entries(row.outcomes).map(([state, count]) => (
          <Text key={state} type="supporting">
            {`${state}: ${formatNumber(count)}`}
          </Text>
        ))}
      </VStack>
    ),
  },
]

const rowKey = (row: Row) => `${row.analyzer_id}\n${row.split}`

export function usePerformancePage(
  range: string,
  by: PerformanceSplit | undefined,
) {
  const { data, error, refetch, isPlaceholderData } = useQuery(
    keepWithin(0, analysisPerformanceQuery(range, by)),
  )
  return {
    data: orPending(data),
    error: orPending(error),
    refetch,
    isPlaceholderData,
  }
}

export function PerformanceView({
  range,
  by,
  onSplit,
  page: { data, error, refetch, isPlaceholderData },
}: {
  range: string
  by: PerformanceSplit | undefined
  onSplit: (by: PerformanceSplit | undefined) => void
  page: ReturnType<typeof usePerformancePage>
}) {
  if (error)
    return (
      <Banner
        status="error"
        title="The times did not load"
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
    )
  return (
    <VStack gap={4} aria-busy={!data || isPlaceholderData}>
      <Panel title="Time to the first completed result">
        {data ? (
          <VStack gap={1}>
            <Spans spans={data.first_result} of="runs" />
            <Text type="supporting">
              From the start of a run to the first result that can be opened,
              over all its analyzers and attempts.
            </Text>
          </VStack>
        ) : (
          <Skeleton height={72} />
        )}
      </Panel>
      <Panel title="Waiting and working, by analyzer">
        <VStack gap={3}>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <SegmentedControl
              label="Split each analyzer by"
              size="sm"
              value={by ?? 'none'}
              onChange={(value) =>
                onSplit(
                  value in SPLITS ? (value as PerformanceSplit) : undefined,
                )
              }
            >
              <SegmentedControlItem value="none" label="Analyzer only" />
              <SegmentedControlItem value="recipe" label={SPLITS.recipe} />
              <SegmentedControlItem value="kind" label={SPLITS.kind} />
              <SegmentedControlItem value="size" label={SPLITS.size} />
            </SegmentedControl>
            <ActionLink
              href={`${RESULTS}/all?range=${encodeURIComponent(range)}`}
            >
              Runs in this time range
            </ActionLink>
          </HStack>
          {!data ? (
            <SkeletonTable columns={columns(by)} rows={4} />
          ) : (
            <>
              <Text type="supporting">
                {`Runs: ${formatNumber(data.runs)}. Attempts asked for in this time range: ${formatNumber(data.attempts)}.`}
              </Text>
              {data.without_record > 0 && (
                <Text type="supporting">
                  {`Attempts from before times were recorded, in no figure here: ${formatNumber(data.without_record)}.`}
                </Text>
              )}
              {data.rows.length === 0 ? (
                <Text>
                  No attempt with recorded times was asked for in this time
                  range.
                </Text>
              ) : (
                <Table
                  data={data.rows}
                  columns={columns(by)}
                  idKey={rowKey}
                  density="compact"
                  verticalAlign="top"
                  aria-label="Waiting and working, by analyzer"
                />
              )}
            </>
          )}
          <Text type="supporting">
            Working includes preparing the guest and collecting the results.
            They are not recorded separately yet. No analyzer reports when its
            first evidence could be looked at, so that time is not shown. An
            attempt that was cancelled or timed out before it started has only a
            waiting time.
          </Text>
        </VStack>
      </Panel>
    </VStack>
  )
}
