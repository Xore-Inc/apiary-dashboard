import { pageSsr } from '#/lib/pageSsr'
import { startQuery } from '#/lib/query'
import { timelinePageQuery } from '#/data/resources'
import { createFileRoute } from '@tanstack/react-router'
import { EntityTimeline, TIMELINE_START } from '#/components/EntityBlocks'

export const Route = createFileRoute('/_layout/asn/$asn/timeline')({
  ssr: pageSsr,
  loaderDeps: ({ search }) => ({ range: search.range }),
  // The slow read starts here and the page renders without waiting for it.
  loader: ({ params, deps, context }) =>
    startQuery(
      context,
      timelinePageQuery('asn', params.asn, deps.range, TIMELINE_START),
    ),
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  return (
    <EntityTimeline
      kind="asn"
      id={Route.useParams().asn}
      range={Route.useLoaderDeps().range}
    />
  )
}
