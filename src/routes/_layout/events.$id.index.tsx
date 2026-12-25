import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { BodyView } from '#/components/BodyView'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { formatDateTime } from '#/lib/format'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { RelatedPanel } from '#/components/Related'
import { Panel } from '#/components/DashboardBlocks'
import { EventsPanel, attckUrl } from '#/components/DetailBlocks'
import { EntityLink } from '#/components/EntityLink'
import { ReadingDetail, RecordedLine } from '#/components/LineReading'
import { LegendRow } from '#/components/LegendRow'
import { CredentialStateToken } from '#/components/CredentialStateToken'
import { credentialStateOf } from '#/lib/credentialState'
import { fieldBlock, readField } from '#/lib/sensorFields'
import { startQuery, usePageQuery } from '#/lib/query'
import { eventDetailQuery, relatedQuery, trailQuery } from '#/data/resources'
import { TrailRegion } from '#/components/finding/TrailRegion'
import { Deferred } from '#/components/Deferred'
import { CapturedBytesPanel } from '#/components/CapturedBytes'
import { RecordFieldsPanel } from '#/components/RecordFields'
import { CommandValue } from '#/components/CommandValue'
import { browserTimeZone } from '#/lib/browserZone'

const parent = getRouteApi('/_layout/events/$id')

export const Route = createFileRoute('/_layout/events/$id/')({
  ssr: pageSsr,
  // The slow read starts here and the page renders without waiting for it.
  loader: ({ params, context }) => {
    startQuery(context, trailQuery('event', params.id, browserTimeZone()))
    startQuery(context, relatedQuery('event', params.id))
  },
  component: EventOverview,
  pendingComponent: EventOverview,
})

function EventOverview() {
  const loaded = usePageQuery(eventDetailQuery(parent.useParams().id))
  const related = relatedQuery('event', Route.useParams().id)
  // Its panels as skeletons until the event is here.
  if (!loaded) return <SkeletonPanels count={4} />
  const event = loaded.event
  const session = loaded.session
  const reading = loaded.reading
  // A reading never pushes a recorded field down. One sentence stands under
  // its line; a line read in several numbered parts gets them as a legend
  // beside it (LegendRow).
  const legend = (event.reading?.clauses.length ?? 0) > 1
  // The artefacts this sensor exists to capture, each once, in its own terms.
  // The sensor's own Content-Type, when the captured headers carry one (noted, not trusted).
  const headers = readField(event.fields, 'headers')
  const declaredType =
    headers && typeof headers === 'object' && !Array.isArray(headers)
      ? String((headers as Record<string, unknown>)['Content-Type'] ?? '') ||
        undefined
      : undefined
  const artefacts = reading.artefacts
    .map((a) => ({
      label: a.label,
      text: fieldBlock(readField(event.fields, a.field)),
    }))
    .filter((a) => a.text !== '')
  return (
    <VStack gap={4}>
      <LegendRow
        legend={
          legend
            ? {
                title: 'The line, part by part',
                count: event.reading?.clauses.length ?? 0,
                body: <ReadingDetail reading={event.reading} />,
              }
            : undefined
        }
        first={
          <Panel title="What the sensor captured">
            {/* The line and, when it is one sentence, its reading: one group. */}
            <VStack gap={2}>
              <RecordedLine
                text={event.summary ?? '—'}
                reading={event.reading}
                tie={1}
              />
              {!legend && <ReadingDetail reading={event.reading} />}
            </VStack>
            {reading.what && (
              <Text type="supporting">{`${event.sensor}: ${reading.what}.`}</Text>
            )}
            {/* The facts of the event sit here, in the first card, not in the page header (D4). */}
            <MetadataList label={{ position: 'start', width: 104 }}>
              <MetadataListItem label="Time">
                {formatDateTime(event.timestamp)}
              </MetadataListItem>
              <MetadataListItem label="Sensor">
                <EntityLink kind="sensor" id={event.sensor} />
              </MetadataListItem>
              <MetadataListItem label="Service">
                {event.protocol
                  ? `${event.protocol.toUpperCase()} ${event.dstPort}`
                  : `port ${event.dstPort}`}
              </MetadataListItem>
              <MetadataListItem label="Source">
                <EntityLink kind="source" id={event.srcIp} />
              </MetadataListItem>
              <MetadataListItem label="Session">
                {event.sessionId ? (
                  <EntityLink kind="session" id={event.sessionId} />
                ) : (
                  '—'
                )}
              </MetadataListItem>
              {event.username && (
                <MetadataListItem label={reading.nameLabel ?? 'Username'}>
                  <EntityLink kind="username" id={event.username} />
                </MetadataListItem>
              )}
              {event.password && (
                <MetadataListItem label="Password">
                  <EntityLink kind="password" id={event.password} />
                </MetadataListItem>
              )}
              {credentialStateOf(event) && (
                <MetadataListItem label="Credentials">
                  <CredentialStateToken event={event} />
                </MetadataListItem>
              )}
              {event.command && (
                <MetadataListItem label="Command">
                  <EntityLink kind="command" id={event.command}>
                    <CommandValue raw={event.command} body tapeLines={3} />
                  </EntityLink>
                </MetadataListItem>
              )}
              {event.fingerprint && (
                <MetadataListItem
                  label={event.fingerprintKind ?? 'Fingerprint'}
                >
                  <EntityLink kind="fingerprint" id={event.fingerprint} />
                </MetadataListItem>
              )}
              {event.payloadClass && (
                <MetadataListItem label="Payload">
                  <Token size="sm" color="orange" label={event.payloadClass} />
                </MetadataListItem>
              )}
              {event.icsSeverity && (
                <MetadataListItem label="ICS control">
                  <Token
                    size="sm"
                    color={event.icsSeverity === 'critical' ? 'red' : 'orange'}
                    label={`${event.icsSeverity}: ${String(event.fields.app_function)}`}
                  />
                </MetadataListItem>
              )}
              {event.techniques.length > 0 && (
                <MetadataListItem label="ATT&CK">
                  <HStack gap={1} wrap="wrap">
                    {event.techniques.map((t) => (
                      <Token
                        key={t}
                        size="sm"
                        color="blue"
                        label={t}
                        href={attckUrl(t)}
                      />
                    ))}
                  </HStack>
                </MetadataListItem>
              )}
            </MetadataList>
          </Panel>
        }
        rest={[
          <Panel key="decoy" title="Which decoy was hit">
            {event.persona ? (
              <MetadataList label={{ position: 'start', width: 104 }}>
                <MetadataListItem label="Organization">
                  {event.organization}
                </MetadataListItem>
                <MetadataListItem label="Persona">
                  <EntityLink kind="persona" id={event.persona} />
                </MetadataListItem>
                <MetadataListItem label="Site">
                  <EntityLink kind="site" id={event.site ?? ''} />
                </MetadataListItem>
                <MetadataListItem label="Asset">
                  <EntityLink kind="asset" id={event.asset ?? ''} />
                </MetadataListItem>
              </MetadataList>
            ) : (
              <Text type="supporting">{`${event.sensor} wears no decoy identity for this service: the event carries no persona, site or asset.`}</Text>
            )}
          </Panel>,
          <Panel key="origin" title="Where it came from">
            <MetadataList label={{ position: 'start', width: 104 }}>
              <MetadataListItem label="Source">
                <EntityLink kind="source" id={event.srcIp}>
                  {event.srcPort === undefined
                    ? event.srcIp
                    : `${event.srcIp}:${event.srcPort}`}
                </EntityLink>
              </MetadataListItem>
              {event.srcIpClaimed && (
                <MetadataListItem label="Claimed">
                  <VStack gap={0.5}>
                    <Text type="code">{event.srcIpClaimed}</Text>
                    <Text type="supporting">
                      The request's X-Forwarded-For disagrees with the
                      connection portbridge recorded. The connection is the
                      stronger evidence; this claim is likely forged.
                    </Text>
                  </VStack>
                </MetadataListItem>
              )}
              <MetadataListItem label="Network">
                {event.asn ? (
                  <EntityLink kind="asn" id={event.asn}>
                    {event.org ? `${event.asn} · ${event.org}` : event.asn}
                  </EntityLink>
                ) : (
                  <Text type="supporting">—</Text>
                )}
              </MetadataListItem>
              <MetadataListItem label="Provider">
                {event.provider ? (
                  <EntityLink kind="provider" id={event.provider} />
                ) : (
                  <Text type="supporting">—</Text>
                )}
              </MetadataListItem>
              <MetadataListItem label="Location">
                {event.country ? (
                  <HStack gap={1}>
                    {event.city && <Text>{`${event.city},`}</Text>}
                    <EntityLink kind="country" id={event.country} />
                  </HStack>
                ) : (
                  <Text type="supporting">{event.city ?? '—'}</Text>
                )}
              </MetadataListItem>
              <MetadataListItem label="Port">
                <EntityLink kind="port" id={String(event.dstPort)} />
              </MetadataListItem>
            </MetadataList>
          </Panel>,
        ]}
      />
      <TrailRegion kind="event" id={event.id} withEvents={false} />
      {artefacts.length > 0 && (
        <Panel title="Captured exchange">
          {artefacts.map((a) => (
            <VStack key={a.label} gap={1}>
              <Text type="label">{a.label}</Text>
              <BodyView raw={a.text} contentType={declaredType} />
            </VStack>
          ))}
        </Panel>
      )}
      <CapturedBytesPanel record={loaded.record} />
      {/* Every field the record has, decoded (APIARY#4373): nothing stored is left only to the Raw tab. */}
      <RecordFieldsPanel record={loaded.record} />
      <EventsPanel
        title="Around it in this session"
        events={session.slice(0, 8)}
        action={
          event.sessionId ? (
            <EntityLink kind="session" id={event.sessionId}>
              Full session
            </EntityLink>
          ) : undefined
        }
        empty="This event is the whole session."
      />
      <Deferred query={related}>
        {(groups) => (
          <RelatedPanel
            center={event.summary ?? event.eventName}
            groups={groups}
          />
        )}
      </Deferred>
    </VStack>
  )
}
