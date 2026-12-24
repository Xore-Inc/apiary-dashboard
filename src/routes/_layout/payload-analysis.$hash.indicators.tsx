import { PayloadAnalysisFrame } from '#/components/PayloadAnalysisFrame'
import { pageSsr } from '#/lib/pageSsr'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { CursorPager } from '#/components/CursorPager'
import { SkeletonTable } from '#/components/SkeletonTable'
import { payloadAnalysisIndicatorsQuery } from '#/data/resources'
import type { PayloadIndicatorRow } from '#/data/types'
import { payloadAnalysisTabs } from '#/lib/navFamilies'
import { orPending } from '#/lib/pending'
import { keepWithin, startQuery } from '#/lib/query'
import { validateQueue } from '#/lib/resultsSearch'

const COLUMNS: TableColumn<PayloadIndicatorRow>[] = [
  {
    key: 'value',
    header: 'Indicator',
    width: proportional(1),
    renderCell: (row) => <Text type="code">{row.value}</Text>,
  },
]

/** The latest analysis's indicators (apiary-dashboard#579), a page at a
 * time by the backend's cursor; the page in the URL. */
export const Route = createFileRoute(
  '/_layout/payload-analysis/$hash/indicators',
)({
  ssr: pageSsr,
  staticData: { viewTabs: payloadAnalysisTabs },
  validateSearch: (search: Record<string, unknown>) => {
    const { page, cursor } = validateQueue(search)
    return { page, cursor }
  },
  loaderDeps: ({ search }) => ({ cursor: search.cursor }),
  loader: ({ params, deps, context }) => {
    startQuery(
      context,
      payloadAnalysisIndicatorsQuery(params.hash, { cursor: deps.cursor }),
    )
  },
  component: IndicatorsPage,
  pendingComponent: IndicatorsPage,
})

function IndicatorsPage() {
  const { hash } = Route.useParams()
  const { cursor } = Route.useSearch()
  const navigate = useNavigate()
  const read = useQuery({
    ...keepWithin(1, payloadAnalysisIndicatorsQuery(hash, { cursor })),
  })
  const answer = orPending(read.data)
  return (
    <PayloadAnalysisFrame hash={hash}>
      <Panel title="Indicators">
        <VStack gap={2}>
          <HStack>
            {answer ? (
              <Text type="supporting">{answer.range_text}</Text>
            ) : (
              <Skeleton width={120} height={16} />
            )}
          </HStack>
          {!answer ? (
            <SkeletonTable columns={COLUMNS} rows={10} density="compact" />
          ) : answer.rows.length === 0 ? (
            <Text type="supporting">{answer.empty_text}</Text>
          ) : (
            <VStack aria-busy={read.isPlaceholderData || undefined}>
              <Table
                data={answer.rows}
                columns={COLUMNS}
                idKey="id"
                density="compact"
                aria-label="Indicators"
              />
            </VStack>
          )}
          <CursorPager
            paged={answer}
            onMove={(move) =>
              void navigate({
                to: '.',
                search: {
                  page: move.page > 1 ? move.page : undefined,
                  cursor: move.page > 1 ? move.cursor : undefined,
                },
              } as never)
            }
          />
        </VStack>
      </Panel>
    </PayloadAnalysisFrame>
  )
}
