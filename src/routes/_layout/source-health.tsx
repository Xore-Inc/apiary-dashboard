import { pageSsr } from '#/lib/pageSsr'
import { useQueryClient } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { createFileRoute } from '@tanstack/react-router'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { FeedStateLabel } from '#/components/FeedState'
import { PageFrame } from '#/components/PageFrame'
import { Pending } from '#/components/Pending'
import { SkeletonTable } from '#/components/SkeletonTable'
import type {
  FeedSource,
  PayloadCapture,
  SandboxBridgeIsolation,
  SensorFeed,
  SourceHealth,
} from '#/data/types'
import { formatDateTime, formatNumber } from '#/lib/format'
import { EntityLink } from '#/components/EntityLink'
import { useCallback } from 'react'
import { useLiveInterval } from '#/lib/live'
import { usePreferences } from '#/lib/prefs'
import { healthTabs } from '#/lib/navFamilies'
import { ensure, usePageQuery } from '#/lib/query'
import { feedsQuery, sourceHealthQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/source-health')({
  ssr: pageSsr,
  staticData: { viewTabs: healthTabs },
  loader: ({ context }) =>
    Promise.all([
      ensure(context, sourceHealthQuery()),
      ensure(context, feedsQuery()),
    ]),
  component: SourceHealthPage,
  pendingComponent: SourceHealthPage,
})

function formatDuration(seconds: number): string {
  const d = Math.floor(seconds / 86_400)
  const h = Math.floor((seconds % 86_400) / 3_600)
  const m = Math.floor((seconds % 3_600) / 60)
  const s = seconds % 60
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, !d && !h && `${s}s`]
    .filter(Boolean)
    .join(' ')
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit ? 1 : 0)} ${units[unit]}`
}

const CLUSTER = {
  green: 'success',
  yellow: 'warning',
  red: 'error',
} as const satisfies Record<SourceHealth['clusterStatus'], string>
const PIPELINE = {
  running: 'success',
  degraded: 'warning',
  stopped: 'error',
} as const satisfies Record<SourceHealth['pipeline']['state'], string>

/** The analyzer each detonation bridge carries (analyzer-readiness-probe.py BRIDGES). */
const SANDBOX_ROUTE: Record<string, string> = {
  'linux-sandbox': 'Linux sandbox',
  cape: 'CAPE',
  'windows-sandbox': 'Windows sandbox',
}
const sandboxName = (route: string) => SANDBOX_ROUTE[route] ?? route

/** One bridge's isolation state: an alert outranks a failing gate. */
function bridgeState(bridge: SandboxBridgeIsolation): {
  variant: 'success' | 'warning' | 'error'
  text: string
} {
  if (bridge.alert)
    return { variant: 'error', text: 'alert: host dropped sandbox packets' }
  if (!bridge.verified)
    return { variant: 'warning', text: 'isolation gate failing' }
  return { variant: 'success', text: 'isolated' }
}

const payloadColumns: TableColumn<PayloadCapture>[] = [
  {
    key: 'sensor',
    header: 'Sensor',
    width: proportional(2),
    renderCell: (row) => <EntityLink kind="sensor" id={row.sensor} />,
  },
  {
    key: 'seen',
    header: 'Seen, 24h',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.seen24h),
  },
  {
    key: 'captured',
    header: 'Captured, 24h',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.captured24h),
  },
  {
    key: 'truncated',
    header: 'Truncated, 24h',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.truncated24h),
  },
  {
    key: 'missing',
    header: 'Seen, not captured',
    width: proportional(1),
    renderCell: (row) => formatNumber(row.seenNotCaptured),
  },
]

/** APIARY#4339: what each upstream feed is, in one word. */
const FEED_KIND: Record<string, string> = {
  knowledge: 'Knowledge',
  ioc: 'IOC',
  lookup: 'Lookup',
  'yara-source': 'YARA source',
  'yara-active': 'YARA set',
  'sigma-source': 'Sigma source',
  'sigma-active': 'Sigma set',
  'sigma-run': 'Sigma run',
  'ids-rules': 'IDS rules',
}
const FEED_STATE = {
  fresh: 'success',
  failed: 'warning',
  stale: 'error',
  disabled: 'neutral',
} as const satisfies Record<FeedSource['state'], string>

function feedAge(hours: number | null): string {
  if (hours === null) return 'never'
  if (hours < 1) return `${Math.round(hours * 60)} min`
  if (hours < 48) return `${Math.round(hours)} h`
  return `${Math.round(hours / 24)} d`
}

/** APIARY#4339 feeds-2: a lookup service's budget (per day or week) and, while it backs off, until when. */
function FeedQuotaCell({ quota }: { quota: FeedSource['quota'] }) {
  if (!quota)
    return (
      <Text type="supporting" color="secondary">
        –
      </Text>
    )
  return (
    <VStack gap={0.5}>
      <Text>{`${formatNumber(quota.used)} / ${formatNumber(quota.limit)} per ${quota.window}`}</Text>
      {quota.backoffUntil && (
        <Text
          type="supporting"
          color="secondary"
        >{`backing off until ${formatDateTime(quota.backoffUntil)}`}</Text>
      )}
    </VStack>
  )
}

const upstreamColumns: TableColumn<FeedSource>[] = [
  {
    key: 'source',
    header: 'Source',
    width: proportional(2, { minWidth: 150 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Text>{row.source}</Text>
        <Text type="supporting" color="secondary" maxLines={1}>
          {row.upstream}
        </Text>
      </VStack>
    ),
  },
  {
    key: 'kind',
    header: 'Kind',
    width: pixel(112),
    renderCell: (row) => (
      <Text type="supporting">{FEED_KIND[row.kind] ?? row.kind}</Text>
    ),
  },
  {
    key: 'version',
    header: 'Version',
    width: proportional(1, { minWidth: 120 }),
    renderCell: (row) => (
      <Text type="code" maxLines={1} wordBreak="break-all">
        {row.version || row.upstreamRelease || '–'}
      </Text>
    ),
  },
  {
    key: 'synced',
    header: 'Last sync',
    width: pixel(168),
    renderCell: (row) => (
      <Text type="supporting">
        {row.syncedAt ? formatDateTime(row.syncedAt) : 'never'}
      </Text>
    ),
  },
  {
    key: 'age',
    header: 'Age / window',
    width: pixel(120),
    renderCell: (row) => (
      <Text type="supporting">{`${feedAge(row.ageHours)} / ${feedAge(row.staleAfterHours)}`}</Text>
    ),
  },
  {
    key: 'quota',
    header: 'Quota used',
    width: pixel(148),
    renderCell: (row) => <FeedQuotaCell quota={row.quota} />,
  },
  {
    key: 'state',
    header: 'State',
    width: proportional(1, { minWidth: 140 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <HStack gap={1.5} vAlign="center">
          <StatusDot variant={FEED_STATE[row.state]} label={row.state} />
          <Text>{row.state}</Text>
        </HStack>
        {row.lastError && (
          <Text type="supporting" color="secondary" maxLines={2}>
            {row.lastError}
          </Text>
        )}
      </VStack>
    ),
  },
]

const feedColumns: TableColumn<SensorFeed>[] = [
  {
    key: 'sensor',
    header: 'Sensor',
    width: proportional(2),
    renderCell: (row) => <EntityLink kind="sensor" id={row.sensor} />,
  },
  {
    key: 'state',
    header: 'State',
    width: pixel(128),
    renderCell: (row) => <FeedStateLabel state={row.state} />,
  },
  {
    key: 'documents',
    header: 'Documents',
    width: pixel(112),
    align: 'end',
    renderCell: (row) => formatNumber(row.documents),
  },
  {
    key: 'lastSeen',
    header: 'Last event',
    width: pixel(200),
    renderCell: (row) => formatDateTime(row.lastSeen),
  },
]

function SourceHealthPage() {
  const health = usePageQuery(sourceHealthQuery())
  const upstream = usePageQuery(feedsQuery())
  const queryClient = useQueryClient()
  // Health moves in minutes: re-read it on the live interval.
  const refresh = useCallback(
    () =>
      void queryClient.invalidateQueries(
        { queryKey: sourceHealthQuery().queryKey },
        { cancelRefetch: false },
      ),
    [queryClient],
  )
  useLiveInterval(refresh, (usePreferences()?.refreshSeconds ?? 30) * 1000)
  const { ingest, yara, runtime, pipeline } = health ?? {}
  const unhealthy = health?.feeds.filter((f) => f.state !== 'fresh').length

  return (
    <PageFrame
      title="Source & pipeline health"
      description="Is every sensor still feeding the pipeline? Freshness per source, ordered by most recent event."
    >
      <VStack gap={6}>
        <Grid columns={{ minWidth: 200, repeat: 'fit' }} gap={4}>
          <StatTile
            label="Configured feeds"
            value={health?.feeds.length}
            caption={
              unhealthy === undefined
                ? ''
                : unhealthy
                  ? `${unhealthy} not fresh`
                  : 'all fresh'
            }
          />
          <StatTile
            label="Indexed documents"
            value={health?.indexedDocuments}
            caption={
              health && health.modbusPdus > 0
                ? `plus ${formatNumber(health.modbusPdus)} Modbus detail records`
                : ''
            }
            href="/history"
          />
          <Panel title="Filebeat">
            <HStack gap={2} vAlign="center">
              <Pending>
                {pipeline && (
                  <>
                    <StatusDot
                      variant={PIPELINE[pipeline.state]}
                      label={pipeline.state}
                    />
                    <Text weight="semibold">{pipeline.state}</Text>
                  </>
                )}
              </Pending>
            </HStack>
          </Panel>
          <StatTile
            label="Dead letters, 24h"
            value={health?.deadLetters}
            href="/dead-letters"
          />
        </Grid>
        {/* Only when there is a discrepancy to explain. */}
        {health && health.unattributed24h > 0 && (
          <Banner
            status="info"
            title={`${formatNumber(health.unattributed24h)} ${health.unattributed24h === 1 ? 'event' : 'events'} in the last 24 hours with no source address`}
            description="They came through the WireGuard tunnel and no client address could be recovered from portbridge's log, so they count in every total above but belong to no source IP. The per-sensor counts below will not add up to the totals. UDP sessions that were already open before portbridge began logging refreshes (2026-11-30), and requests routed through Traefik, have no way back to the real address."
          />
        )}

        {/* #3573: the fleet's own traffic, kept out of the unattributed count above. */}
        {health && health.fleetInternal24h > 0 && (
          <Banner
            status="info"
            title={`${formatNumber(health.fleetInternal24h)} ${health.fleetInternal24h === 1 ? 'event' : 'events'} in the last 24 hours are the fleet's own traffic`}
            description="DNS, NTP, ICMP, health checks and operator UIs between our VPS, the homeserver and the tunnel. They carry no source address by design and are not attacker traffic, so they are counted apart from the unattributed events above and still count in every total."
          />
        )}

        {/* #3908: the per-PDU Modbus log is counted apart from every figure above. */}
        {health && health.modbusPdus > 0 && (
          <Banner
            status="info"
            title={`${formatNumber(health.modbusPdus)} Modbus detail records are counted separately`}
            description={`Zeek's per-PDU Modbus log (modbus_detailed) is searchable and shown on the Zeek and ICS views, but left out of these totals and the fleet-wide counts, where it was most of all events. Until the 2026-11-21 sensor fix, the Zeek Modbus package logged every pending request again on each connection close, and nearly all of the 154 million records were repeated copies of a few hundred requests. On 2026-11-30 those copies were removed: one record remains per request. ${health.feeds
              .filter((feed) => feed.modbusPdus)
              .map(
                (feed) =>
                  `${feed.sensor}: ${formatNumber(feed.modbusPdus ?? 0)}`,
              )
              .join(', ')}.`}
          />
        )}

        {/* #4126: a sensor reported downloads in the last day that never became payloads (failed URLs are never fetched). */}
        {health?.payloadCapture
          .filter((row) => row.state === 'gap')
          .map((row) => (
            <Banner
              key={`payload-gap-${row.sensor}`}
              status="warning"
              title={`${row.sensor}: ${formatNumber(row.seenNotCaptured)} download${row.seenNotCaptured === 1 ? '' : 's'} seen but not captured in 24 hours`}
              description="The sensor reported downloads whose payloads are not in the inventory: failed URLs (recorded, never fetched) or missing hashes."
            />
          ))}

        {/* Payload Workbench: an open step past its own limit means the reconcile sweep is not finishing it (health.rs workbench). */}
        {health &&
          health.workbench.checked &&
          health.workbench.stuckChildren > 0 && (
            <Banner
              status="error"
              title={`${formatNumber(health.workbench.stuckRuns)} analysis ${health.workbench.stuckRuns === 1 ? 'run is' : 'runs are'} not finishing`}
              description={`${formatNumber(health.workbench.stuckChildren)} step${health.workbench.stuckChildren === 1 ? '' : 's'} still open, up to ${formatNumber(health.workbench.oldestStuckMinutes)} minutes past their limit. The sweep times those out within about a minute, so check the Ghidra and Rev·Deck workers and their results spools.`}
              endContent={
                <Link href="/payload-workbench/results">Analysis results</Link>
              }
            />
          )}
        {health && !health.workbench.checked && (
          <Banner
            status="warning"
            title="Analysis runs could not be checked"
            description="The runs index did not answer, so no stuck analysis runs are counted here."
          />
        )}

        {/* APIARY#4047: a detonation bridge's host table dropped packets that should never reach the host. */}
        {health?.sandboxIsolation.bridges
          .filter((bridge) => bridge.alert)
          .map((bridge) => (
            <Banner
              key={`alert-${bridge.bridge}`}
              status="error"
              title={`${sandboxName(bridge.route)}: the host dropped sandbox packets on ${bridge.bridge}`}
              description={`${bridge.reason} The ${sandboxName(bridge.route)} analyzer stays unavailable until the counters are reset. Input drops ${formatNumber(bridge.inputDrops)}, forward drops ${formatNumber(bridge.forwardDrops)}.`}
            />
          ))}
        {health?.sandboxIsolation.bridges
          .filter((bridge) => !bridge.alert && !bridge.verified)
          .map((bridge) => (
            <Banner
              key={`gate-${bridge.bridge}`}
              status="warning"
              title={`${sandboxName(bridge.route)}: isolation of ${bridge.bridge} is not verified`}
              description={`The host gate fails, so no guest boots on this bridge: ${bridge.failures.join('; ') || 'no detail'}.`}
            />
          ))}
        {health && health.gpuQueue.stalled > 0 && (
          <Banner
            status="warning"
            title="GPU queue stalled"
            description={`${health.gpuQueue.stalled} Ghidra job${health.gpuQueue.stalled === 1 ? '' : 's'} waited over an hour for the GPU; the oldest has waited ${formatNumber(health.gpuQueue.oldestQueuedMinutes)} min. Queued analysis starts only when the GPU has headroom. llm-worker unloads its model while the queue holds jobs.`}
          />
        )}
        {health &&
          health.sandboxIsolation.checked &&
          health.sandboxIsolation.stale && (
            <Banner
              status="warning"
              title="Sandbox isolation report is stale"
              description={`The host readiness probe last reported at ${formatDateTime(health.sandboxIsolation.probedAt)}; the isolation shown below may no longer hold, and no analyzer counts as ready until it reports again.`}
            />
          )}

        <VStack gap={3}>
          <Heading level={2}>Payload capture, last 24 hours</Heading>
          {health ? (
            <Table
              data={health.payloadCapture}
              columns={payloadColumns}
              idKey="sensor"
              density="compact"
            />
          ) : (
            <SkeletonTable
              columns={payloadColumns}
              rows={3}
              density="compact"
            />
          )}
          <Text type="supporting">
            Seen is what each sensor reported; captured is what the inventory
            holds from it, by file time; seen, not captured counts failed
            download URLs and missing hashes.
          </Text>
        </VStack>

        <VStack gap={3}>
          <Heading level={2}>Ingestion pipeline</Heading>
          <Grid columns={{ minWidth: 300, repeat: 'fit' }} gap={4}>
            <Panel title="Ingestion freshness">
              <MetadataList label={{ position: 'start', width: 152 }}>
                <MetadataListItem label="State">
                  <Pending>
                    {ingest && <FeedStateLabel state={ingest.state} />}
                  </Pending>
                </MetadataListItem>
                <MetadataListItem label="Latest indexed event">
                  <Pending>
                    {ingest && formatDateTime(ingest.lastIngest)}
                  </Pending>
                </MetadataListItem>
                <MetadataListItem label="Ingestion age">
                  <Pending>
                    {ingest && formatDuration(ingest.ageSeconds)}
                  </Pending>
                </MetadataListItem>
                <MetadataListItem label="Dead letters, 24h">
                  <Pending>
                    {ingest && (
                      <Link href="/dead-letters">
                        {formatNumber(ingest.recentDeadLetters)}
                      </Link>
                    )}
                  </Pending>
                </MetadataListItem>
              </MetadataList>
              <Text type="supporting">
                Delayed means the newest event is over two minutes old; stale
                means over fifteen.
              </Text>
            </Panel>
            <Panel title="Pipeline status">
              <MetadataList label={{ position: 'start', width: 152 }}>
                <MetadataListItem label="Filebeat">
                  <Pending>{pipeline?.state}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Acknowledged">
                  <Pending>{pipeline && formatNumber(pipeline.acked)}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Failed / dropped / active">
                  <Pending>
                    {pipeline &&
                      `${formatNumber(pipeline.failed)} / ${formatNumber(pipeline.dropped)} / ${formatNumber(pipeline.active)}`}
                  </Pending>
                </MetadataListItem>
                <MetadataListItem label="Decode failures">
                  <Pending>
                    {pipeline && formatNumber(pipeline.decodeFailures)}
                  </Pending>
                </MetadataListItem>
              </MetadataList>
            </Panel>
          </Grid>
        </VStack>

        <VStack gap={3}>
          <Heading level={2}>Platform services</Heading>
          <Grid columns={{ minWidth: 300, repeat: 'fit' }} gap={4}>
            <Panel title="YARA scanner">
              <MetadataList label={{ position: 'start', width: 136 }}>
                <MetadataListItem label="Enabled">
                  <Pending>{yara && (yara.enabled ? 'yes' : 'no')}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Last scan">
                  <Pending>{yara && formatDateTime(yara.lastScan)}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Rules SHA-256">
                  <Pending>
                    {yara && (
                      <Text type="code">{`${yara.rulesSha256.slice(0, 16)}…`}</Text>
                    )}
                  </Pending>
                </MetadataListItem>
                <MetadataListItem label="Samples scanned">
                  <Pending>{yara && formatNumber(yara.samples)}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Samples matched">
                  <Pending>{yara && formatNumber(yara.matched)}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Errors">
                  <Pending>{yara && formatNumber(yara.errors)}</Pending>
                </MetadataListItem>
              </MetadataList>
            </Panel>
            <Panel title="Sandbox isolation">
              <MetadataList label={{ position: 'start', width: 136 }}>
                {health && !health.sandboxIsolation.checked && (
                  <MetadataListItem label="Probe">
                    not reported
                  </MetadataListItem>
                )}
                {health?.sandboxIsolation.bridges.map((bridge) => {
                  const state = bridgeState(bridge)
                  return (
                    <MetadataListItem
                      key={bridge.bridge}
                      label={sandboxName(bridge.route)}
                    >
                      <HStack gap={1.5} vAlign="center">
                        <StatusDot variant={state.variant} label={state.text} />
                        <Text>{`${state.text} (${bridge.bridge})`}</Text>
                      </HStack>
                    </MetadataListItem>
                  )
                })}
                {!health && (
                  <MetadataListItem label="Bridges">
                    <Pending>{null}</Pending>
                  </MetadataListItem>
                )}
              </MetadataList>
            </Panel>
            <Panel title="Backend runtime">
              <MetadataList label={{ position: 'start', width: 136 }}>
                <MetadataListItem label="Uptime">
                  <Pending>
                    {runtime && formatDuration(runtime.uptimeSeconds)}
                  </Pending>
                </MetadataListItem>
                <MetadataListItem label="Resident memory">
                  <Pending>{runtime && formatBytes(runtime.rssBytes)}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Virtual memory">
                  <Pending>{runtime && formatBytes(runtime.vmBytes)}</Pending>
                </MetadataListItem>
                <MetadataListItem label="Elasticsearch">
                  <Pending>
                    {health && (
                      <HStack gap={1.5} vAlign="center">
                        <StatusDot
                          variant={CLUSTER[health.clusterStatus]}
                          label={health.clusterStatus}
                        />
                        <Text>{health.clusterStatus}</Text>
                      </HStack>
                    )}
                  </Pending>
                </MetadataListItem>
              </MetadataList>
            </Panel>
          </Grid>
        </VStack>

        <Panel
          title={
            upstream?.stale.length
              ? `Upstream rule and knowledge feeds (${upstream.stale.length} stale)`
              : 'Upstream rule and knowledge feeds'
          }
        >
          {upstream ? (
            upstream.available ? (
              <Table
                data={upstream.sources}
                columns={upstreamColumns}
                idKey="source"
                density="compact"
              />
            ) : (
              <Text type="supporting">
                The feed freshness index could not be read.
              </Text>
            )
          ) : (
            <SkeletonTable
              columns={upstreamColumns}
              rows={10}
              density="compact"
            />
          )}
        </Panel>

        <Panel title="Per-sensor feeds">
          {health ? (
            <Table
              data={health.feeds}
              columns={feedColumns}
              idKey="sensor"
              density="compact"
            />
          ) : (
            <SkeletonTable columns={feedColumns} rows={12} density="compact" />
          )}
        </Panel>
      </VStack>
    </PageFrame>
  )
}
