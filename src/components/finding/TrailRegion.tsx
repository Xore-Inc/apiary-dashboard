// Where a finding comes from and what names it (APIARY#5328), as its own
// region of the page: the sensor, session, source and file it rests on, the
// recorded events, then the findings that name it. Its read is one endpoint
// with its own skeleton, so the rest of the page does not wait for it.
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Deferred } from '#/components/Deferred'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { PanelBackendGap } from '#/components/PanelBackendGap'
import type { ListedSession, Trail, TrailKind } from '#/data/contracts/findings'
import { trailQuery } from '#/data/resources'
import { isBackendGap } from '#/lib/backendGap'
import { browserTimeZone } from '#/lib/browserZone'
import { FindingEvents } from './FindingEvents'
import { FindingLinks } from './FindingLinks'
import { FoundBy } from './FoundBy'
import { OtherSessions } from './OtherSessions'
import { Why } from './Why'

export function TrailRegion({
  kind,
  id,
  withEvents = true,
}: {
  kind: TrailKind
  id: string
  /** Off on an event's own page, which is that event. */
  withEvents?: boolean
}) {
  return (
    <Deferred query={trailQuery(kind, id, browserTimeZone())}>
      {(trail) =>
        trail === undefined ? (
          <SkeletonPanels count={1} lines={3} />
        ) : isBackendGap(trail) ? (
          <PanelBackendGap detail={trail.gap} />
        ) : trail === null ? (
          <Text type="supporting">
            The backend has no trail for this record.
          </Text>
        ) : (
          <TrailView
            trail={trail}
            kind={kind}
            id={id}
            withEvents={withEvents}
          />
        )
      }
    </Deferred>
  )
}

/** An entry that says which session it is: the id it was asked for stands
 * for several, and the reader chooses one. */
const isListed = (entry: Trail['sessions'][number]): entry is ListedSession =>
  entry.first !== undefined

export function TrailView({
  trail,
  kind,
  id = trail.id,
  withEvents = true,
}: {
  trail: Trail
  kind: TrailKind
  /** The record the trail was asked for. */
  id?: string
  withEvents?: boolean
}) {
  const listed = trail.sessions.every(isListed) ? trail.sessions : []
  // A sensor's own page has its events and links; only the way back is new.
  if (kind === 'sensor') return <FoundBy trail={trail} of={kind} id={id} />
  return (
    <VStack gap={4}>
      {/* Several sessions are a list to choose from, not a row of ids. */}
      <FindingLinks
        finding={trail}
        omit={listed.length ? 'sessions' : undefined}
      />
      {/* The session page lists its own. */}
      {listed.length > 0 && kind !== 'session' && (
        <OtherSessions
          list={{
            label: 'Sessions with this id',
            count: trail.counts.sessions.count ?? listed.length,
            more: trail.counts.sessions.more,
            rows: listed,
            other_events: 0,
          }}
        />
      )}
      {withEvents && (
        <FindingEvents finding={trail} here={trail.href} isBounded />
      )}
      <Why finding={trail} what="records" />
      <Why finding={trail} what="facts" />
      <FoundBy trail={trail} of={kind} id={id} />
    </VStack>
  )
}
