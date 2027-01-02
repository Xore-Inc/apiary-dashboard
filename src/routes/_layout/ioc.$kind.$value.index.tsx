import { pageSsr } from '#/lib/pageSsr'
import { browserTimeZone } from '#/lib/browserZone'
import { ActionLink } from '#/components/ActionLink'
import { Banner } from '@astryxdesign/core/Banner'
import { Grid } from '@astryxdesign/core/Grid'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { RelatedPanel } from '#/components/Related'
import { StatTile } from '#/components/DashboardBlocks'
import { EventsPanel } from '#/components/DetailBlocks'
import { startQuery, usePageQuery } from '#/lib/query'
import { mayReadIoc } from '#/lib/iocReads'
import { isAdminOnlyIocKind } from '#/lib/entities'
import { useIsAdmin } from '#/lib/session'
import { iocQuery, relatedQuery, reputationQuery } from '#/data/resources'
import { ReputationPanel } from '#/components/Reputation'
import { Deferred } from '#/components/Deferred'
import { CommandValue } from '#/components/CommandValue'
import { DnsHistory } from '#/components/DnsHistory'

const parent = getRouteApi('/_layout/ioc/$kind/$value')

export const Route = createFileRoute('/_layout/ioc/$kind/$value/')({
  ssr: pageSsr,
  // The slow read starts here and the page renders without waiting for it.
  // A viewer's credential or password indicator starts nothing (lib/iocReads.ts).
  loader: async ({ params, context }) => {
    if (await mayReadIoc(context, params.kind))
      startQuery(context, relatedQuery('ioc', `${params.kind}:${params.value}`))
    const rep = reputationArgs(params.kind, params.value)
    if (rep) startQuery(context, reputationQuery(rep))
  },
  component: IocOverview,
  pendingComponent: IocOverview,
})

/** Hashes and domains are what the feeds and lookup services know; the page asks for nothing else. */
const reputationArgs = (kind: string, value: string) => {
  const v = value.trim().toLowerCase()
  const tz = browserTimeZone()
  if (kind === 'hash' && /^[0-9a-f]{64}$/.test(v)) return { hashes: [v], tz }
  if (kind === 'domain' && v.includes('.'))
    return { domains: [v.replace(/\.$/, '')], tz }
  return undefined
}

function IocOverview() {
  const ioc = usePageQuery(
    iocQuery(parent.useParams().kind, parent.useParams().value),
  )
  const { kind, value } = parent.useParams()
  const base = `/ioc/${kind}/${encodeURIComponent(value)}`
  // A viewer's credential or password indicator reads nothing (lib/iocReads.ts):
  // this panel would start its read during the server render of a browser's
  // first load, which the backend refuses.
  const readable = useIsAdmin() || !isAdminOnlyIocKind(kind)
  const rep = reputationArgs(kind, value)
  return (
    <VStack gap={4}>
      {kind === 'command' && <CommandValue raw={value} />}
      {ioc?.recordedByRuns && (
        <Banner status="info" title={ioc.recordedByRuns} />
      )}
      <Grid columns={{ minWidth: 170, repeat: 'fit' }} gap={4}>
        <StatTile
          label="Events"
          value={ioc?.events.length}
          href={`${base}/events`}
        />
        <StatTile
          label="Source IPs"
          value={ioc?.sourcesTotal}
          href={`${base}/sources`}
        />
        <StatTile
          label="Sessions"
          value={ioc?.sessions.length}
          href={`${base}/sessions`}
        />
        <StatTile
          label="Payloads after it"
          value={ioc?.payloads.length}
          href={`${base}/payloads`}
        />
      </Grid>
      {rep && (
        <Deferred query={reputationQuery(rep)}>
          {(data) => (
            <ReputationPanel
              what={kind === 'hash' ? 'payload hash' : 'domain'}
              data={data}
              indicator={(rep.hashes ?? rep.domains)[0]}
            />
          )}
        </Deferred>
      )}
      {kind === 'domain' && (
        <DnsHistory name={value} defaultOpen={Boolean(ioc?.recordedByRuns)} />
      )}
      <EventsPanel
        title="Newest events"
        events={ioc?.events.slice(0, 5)}
        showSource
        action={<ActionLink href={`${base}/events`}>All events</ActionLink>}
      />
      {readable && (
        <Deferred query={relatedQuery('ioc', `${kind}:${value}`)}>
          {(groups) => <RelatedPanel center={value} groups={groups} />}
        </Deferred>
      )}
    </VStack>
  )
}
