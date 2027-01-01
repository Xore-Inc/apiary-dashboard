import { pageSsr } from '#/lib/pageSsr'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { MiniTable } from '#/components/DashboardBlocks'
import {
  SessionTransfers,
  useSessionTransfersPage,
} from '#/components/SessionTransfers'
import { startQuery, usePageQuery } from '#/lib/query'
import { textParam } from '#/lib/searchParams'
import { sessionDetailQuery, sessionTransfersQuery } from '#/data/resources'

const parent = getRouteApi('/_layout/sessions/$id')

type DownloadsSearch = { after?: string }
const validateSearch = (search: Record<string, unknown>): DownloadsSearch => ({
  after: textParam(search.after),
})

export const Route = createFileRoute('/_layout/sessions/$id/downloads')({
  ssr: pageSsr,
  validateSearch,
  loader: ({ params, context, location }) => {
    const { after } = validateSearch(location.search)
    startQuery(context, sessionTransfersQuery(params.id, after ?? ''))
  },
  component: TabView,
  pendingComponent: TabView,
})

/** The files by content, then every attempt, failed ones included (#663). */
function TabView() {
  const { id } = parent.useParams()
  const { after } = Route.useSearch()
  const transfers = useSessionTransfersPage(id, after)
  return (
    <VStack gap={4}>
      <MiniTable
        title="Payloads downloaded"
        header="SHA-256"
        rows={usePageQuery(sessionDetailQuery(id))?.payloads}
        entity="payload"
      />
      <SessionTransfers id={id} after={after} page={transfers} />
    </VStack>
  )
}
