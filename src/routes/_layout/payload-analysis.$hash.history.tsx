import { PayloadAnalysisFrame } from '#/components/PayloadAnalysisFrame'
import { pageSsr } from '#/lib/pageSsr'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { CursorPager } from '#/components/CursorPager'
import { SkeletonTable } from '#/components/SkeletonTable'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { payloadAnalysisHistoryQuery } from '#/data/resources'
import type { PayloadAnalysisRunRow } from '#/data/types'
import type { RunState } from '#/data/runState'
import { browserTimeZone } from '#/lib/browserZone'
import { payloadAnalysisTabs } from '#/lib/navFamilies'
import { orPending } from '#/lib/pending'
import { keepWithin, startQuery } from '#/lib/query'
import { validateQueue } from '#/lib/resultsSearch'

const COLUMNS: TableColumn<PayloadAnalysisRunRow>[] = [
  {
    key: 'created_display',
    header: 'Run',
    width: pixel(184),
    renderCell: (row) => (
      <HStack gap={2} vAlign="center">
        <Text type="supporting">{row.created_display}</Text>
        {row.latest && <Token size="sm" label="Latest" />}
      </HStack>
    ),
  },
  {
    key: 'state',
    header: 'State',
    width: pixel(136),
    renderCell: (row) => <RunStateToken state={row.state as RunState} />,
  },
  { key: 'result_text', header: 'Result', width: proportional(3) },
]

/** The payload's deterministic runs (apiary-dashboard#579), newest first, a
 * page at a time by the backend's cursor; the page in the URL. */
export const Route = createFileRoute('/_layout/payload-analysis/$hash/history')(
  {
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
        payloadAnalysisHistoryQuery(params.hash, {
          cursor: deps.cursor,
          tz: browserTimeZone(),
        }),
      )
    },
    component: HistoryPage,
    pendingComponent: HistoryPage,
  },
)

function HistoryPage() {
  const { hash } = Route.useParams()
  const { cursor } = Route.useSearch()
  const navigate = useNavigate()
  const read = useQuery({
    ...keepWithin(
      1,
      payloadAnalysisHistoryQuery(hash, { cursor, tz: browserTimeZone() }),
    ),
  })
  const answer = orPending(read.data)
  return (
    <PayloadAnalysisFrame hash={hash}>
      <Panel title="History">
        <VStack gap={2}>
          {answer ? (
            <Text type="supporting">{answer.range_text}</Text>
          ) : (
            <Skeleton width={120} height={16} />
          )}
          {!answer ? (
            <SkeletonTable columns={COLUMNS} rows={5} density="compact" />
          ) : answer.rows.length === 0 ? (
            <Text type="supporting">{answer.empty_text}</Text>
          ) : (
            <VStack aria-busy={read.isPlaceholderData || undefined}>
              <Table
                data={answer.rows}
                columns={COLUMNS}
                idKey="id"
                density="compact"
                aria-label="Deterministic runs of this payload"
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
