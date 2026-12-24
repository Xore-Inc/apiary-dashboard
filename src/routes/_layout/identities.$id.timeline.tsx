import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute } from '@tanstack/react-router'
import { EntityTimeline, TIMELINE_START } from '#/components/EntityBlocks'
import { startQuery } from '#/lib/query'
import { timelinePageQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/identities/$id/timeline')({
  ssr: pageSsr,
  loaderDeps: ({ search }) => ({ range: search.range }),
  // The slow read starts here and the page renders without waiting for it.
  loader: ({ params, deps, context }) =>
    startQuery(
      context,
      timelinePageQuery('identity', params.id, deps.range, TIMELINE_START),
    ),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  return (
    <EntityTimeline
      kind="identity"
      id={Route.useParams().id}
      range={Route.useLoaderDeps().range}
    />
  )
}
