// Where a finding comes from and what names it (APIARY#5328), as its own
// region of the page: the sensor, session, source and file it rests on, the
// recorded events, then the findings that name it. Its read is one endpoint
// with its own skeleton, so the rest of the page does not wait for it.
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Deferred } from '#/components/Deferred'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { PanelBackendGap } from '#/components/PanelBackendGap'
import type { Trail, TrailKind } from '#/data/contracts/findings'
import { trailQuery } from '#/data/resources'
import { isBackendGap } from '#/lib/backendGap'
import { browserTimeZone } from '#/lib/browserZone'
import { FindingEvents } from './FindingEvents'
import { FindingLinks } from './FindingLinks'
import { FoundBy } from './FoundBy'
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
          <TrailView trail={trail} kind={kind} withEvents={withEvents} />
        )
      }
    </Deferred>
  )
}

export function TrailView({
  trail,
  kind,
  withEvents = true,
}: {
  trail: Trail
  kind: TrailKind
  withEvents?: boolean
}) {
  return (
    <VStack gap={4}>
      <FindingLinks
        finding={trail}
        // An id with several sessions: the session page lists them, each with
        // its sensor and time, so they are not a second time a row of ids.
        omit={
          kind === 'session' && trail.sessions.some((s) => s.sensor)
            ? 'sessions'
            : undefined
        }
      />
      {withEvents && (
        <FindingEvents finding={trail} here={trail.href} isBounded />
      )}
      <Why finding={trail} what="records" />
      <Why finding={trail} what="facts" />
      <FoundBy trail={trail} of={kind} />
    </VStack>
  )
}
