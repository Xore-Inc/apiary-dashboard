import { pageSsr } from '#/lib/pageSsr'
import { startQuery, usePageQuery } from '#/lib/query'
import { Deferred } from '#/components/Deferred'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute } from '@tanstack/react-router'
import { Timeline } from '#/components/EntityBlocks'
import { RelatedPanel } from '#/components/Related'
import {
  entityTimelineQuery,
  relatedQuery,
  sessionDetailQuery,
  trailQuery,
} from '#/data/resources'
import { SessionFlows } from '#/components/SessionFlows'
import { TrailRegion } from '#/components/finding/TrailRegion'
import { OtherSessions } from '#/components/finding/OtherSessions'
import { browserTimeZone } from '#/lib/browserZone'

export const Route = createFileRoute('/_layout/sessions/$id/')({
  ssr: pageSsr,
  // Both slow reads start here; the tab renders without waiting for them.
  loader: ({ params, context }) => {
    startQuery(context, trailQuery('session', params.id, browserTimeZone()))
    startQuery(context, entityTimelineQuery('session', params.id, 'all'))
    startQuery(context, relatedQuery('session', params.id))
  },
  component: SessionTimeline,
  pendingComponent: SessionTimeline,
})

/** The session in order (it is a bounded thing, so the global range does
 * not apply), with what it touched above. */
function SessionTimeline() {
  const { id } = Route.useParams()
  const detail = usePageQuery(sessionDetailQuery(id))
  return (
    <VStack gap={4}>
      <TrailRegion kind="session" id={id} />
      <SessionFlows flows={detail?.flows} />
      <Deferred query={relatedQuery('session', id)}>
        {(groups) => <RelatedPanel center={id} groups={groups} />}
      </Deferred>
      <Deferred query={entityTimelineQuery('session', id, 'all')}>
        {(items) => (
          <Timeline items={items} empty="This session has no events." />
        )}
      </Deferred>
      {/* The others on the same flows; where the id stands for several, the
          layout has them on top. */}
      {detail?.otherSessions && !detail.several && (
        <OtherSessions list={detail.otherSessions} />
      )}
    </VStack>
  )
}
