import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import {
  PayloadRunsView,
  usePayloadRunsPage,
} from '#/components/PayloadRunsView'
import {
  payloadRunsArgs,
  runParam,
  viewerSearch,
} from '#/components/payloadRunsArgs'
import { payloadRunsQuery } from '#/data/resources'
import { pageSsr } from '#/lib/pageSsr'
import { startQuery } from '#/lib/query'

const parent = getRouteApi('/_layout/payloads/$hash')

type RunsSearch = { run?: string } & ReturnType<typeof viewerSearch>

const validateRunsSearch = (search: Record<string, unknown>): RunsSearch => ({
  run: runParam(search.run),
  ...viewerSearch(search),
})

export const Route = createFileRoute('/_layout/payloads/$hash/runs')({
  ssr: pageSsr,
  validateSearch: validateRunsSearch,
  loader: ({ params, context, location }) => {
    startQuery(
      context,
      payloadRunsQuery(
        params.hash,
        payloadRunsArgs(
          validateRunsSearch(location.search as Record<string, unknown>),
        ),
      ),
    )
  },
  component: PayloadRuns,
  pendingComponent: PayloadRuns,
})

/** This payload's analysis runs (dash#596), the run in the URL. */
function PayloadRuns() {
  const { hash } = parent.useParams()
  const { run } = Route.useSearch()
  const runs = usePayloadRunsPage(hash, run)
  return <PayloadRunsView hash={hash} run={run} runs={runs} />
}
