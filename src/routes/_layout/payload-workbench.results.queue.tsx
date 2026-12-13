import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { PageFrame } from '#/components/PageFrame'
import {
  GpuQueue,
  RESULTS_DESCRIPTIONS,
  queueArgs,
  useQueuePage,
} from '#/components/analyzers/ResultsParts'
import { analysisTabs } from '#/lib/navFamilies'
import { startQuery } from '#/lib/query'
import { gpuQueuePageQuery } from '#/data/resources'
import { validateQueue } from '#/lib/resultsSearch'
import type { QueueSearch } from '#/lib/resultsSearch'

/** The GPU queue (apiary-dashboard#579): its own page, one backend read, a
 * page at a time by the backend's cursor. */
export const Route = createFileRoute(
  '/_layout/payload-workbench/results/queue',
)({
  ssr: pageSsr,
  staticData: { viewTabs: analysisTabs() },
  validateSearch: validateQueue,
  loaderDeps: ({ search }) => ({
    status: search.status,
    page: search.page,
    cursor: search.cursor,
  }),
  loader: ({ deps, context }) => {
    startQuery(context, gpuQueuePageQuery(queueArgs(deps)))
  },
  component: QueuePage,
  pendingComponent: QueuePage,
})

function QueuePage() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const read = useQueuePage(search)
  const change = (next: QueueSearch) =>
    void navigate({
      to: '.',
      search: {
        ...(search as Record<string, unknown>),
        status: next.status,
        page: next.page && next.page > 1 ? next.page : undefined,
        cursor: next.page && next.page > 1 ? next.cursor : undefined,
      },
    } as never)
  return (
    <PageFrame
      title="GPU queue"
      description={RESULTS_DESCRIPTIONS.queue.description}
    >
      <GpuQueue read={read} search={search} onChange={change} />
    </PageFrame>
  )
}
