import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute } from '@tanstack/react-router'
import { EntityTimeline, TIMELINE_START } from '#/components/EntityBlocks'
import { startQuery } from '#/lib/query'
import { timelinePageQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/sources/$ip/timeline')({
  ssr: pageSsr,
  loaderDeps: ({ search }) => ({ range: search.range }),
  // The slow read starts here and the page renders without waiting for it.
  loader: ({ params, deps, context }) =>
    startQuery(
      context,
      timelinePageQuery('source', params.ip, deps.range, TIMELINE_START),
    ),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  return (
    <EntityTimeline
      kind="source"
      id={Route.useParams().ip}
      range={Route.useLoaderDeps().range}
    />
  )
}
