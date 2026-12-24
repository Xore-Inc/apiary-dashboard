import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute } from '@tanstack/react-router'
import { EntityTimeline, TIMELINE_START } from '#/components/EntityBlocks'
import { startQuery } from '#/lib/query'
import { timelinePageQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/campaigns/$cidr/timeline')({
  ssr: pageSsr,
  loaderDeps: ({ search }) => ({ range: search.range }),
  // The slow read starts here and the page renders without waiting for it.
  loader: ({ params, deps, context }) =>
    startQuery(
      context,
      timelinePageQuery('campaign', params.cidr, deps.range, TIMELINE_START),
    ),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  return (
    <EntityTimeline
      kind="campaign"
      id={Route.useParams().cidr}
      range={Route.useLoaderDeps().range}
    />
  )
}
