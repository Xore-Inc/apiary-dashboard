import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute } from '@tanstack/react-router'
import { Timeline } from '#/components/EntityBlocks'
import { startQuery } from '#/lib/query'
import { mayReadIoc } from '#/lib/iocReads'
import { isAdminOnlyIocKind } from '#/lib/entities'
import { useIsAdmin } from '#/lib/session'
import { entityTimelineQuery } from '#/data/resources'
import { Deferred } from '#/components/Deferred'

export const Route = createFileRoute('/_layout/ioc/$kind/$value/timeline')({
  ssr: pageSsr,
  loaderDeps: ({ search }) => ({ range: search.range }),
  // The slow read starts here and the page renders without waiting for it.
  // A viewer's credential or password indicator starts nothing (lib/iocReads.ts).
  loader: async ({ params, deps, context }) => {
    if (await mayReadIoc(context, params.kind))
      startQuery(
        context,
        entityTimelineQuery(
          'ioc',
          `${params.kind}:${params.value}`,
          deps.range,
        ),
      )
  },
  component: TabView,
  pendingComponent: TabView,
})

function TabView() {
  const { kind, value } = Route.useParams()
  const { range } = Route.useLoaderDeps()
  // A viewer's credential or password indicator reads nothing (lib/iocReads.ts).
  const readable = useIsAdmin() || !isAdminOnlyIocKind(kind)
  if (!readable) return null
  return (
    <Deferred query={entityTimelineQuery('ioc', `${kind}:${value}`, range)}>
      {(items) => <Timeline items={items} />}
    </Deferred>
  )
}
