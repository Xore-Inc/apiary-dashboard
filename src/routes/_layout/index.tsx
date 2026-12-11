import { pageSsr } from '#/lib/pageSsr'
import { ActionLink } from '#/components/ActionLink'
import type { ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { virusTotalLink } from '#/lib/toolLinks'
import { conformanceSeries } from '#/lib/conformance'
import { OpenInMenu } from '#/components/OpenInMenu'
import { Card } from '@astryxdesign/core/Card'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute, useSearch } from '@tanstack/react-router'
import { DEFAULT_RANGE, customSpan, isRange, rangeLabel } from '#/lib/range'
import type { RangeId } from '#/lib/range'
import {
  Histogram,
  ProtocolTimeline,
  RankBars,
  SensorHeatmap,
  SeriesLines,
} from '#/components/charts'
import {
  MiniTable,
  NotAvailable,
  Panel,
  SkeletonTiles,
  StatTile,
} from '#/components/DashboardBlocks'
import { SkeletonBlock, SkeletonPanels } from '#/components/EntityBlocks'
import { SkeletonTable } from '#/components/SkeletonTable'
import { ensure, startQuery, usePageQuery } from '#/lib/query'
import { Deferred } from '#/components/Deferred'
import { PanelBackendGap } from '#/components/PanelBackendGap'
import { isBackendGap } from '#/lib/backendGap'
import { orPending } from '#/lib/pending'
import { FeedStateLabel } from '#/components/FeedState'
import { PageFrame } from '#/components/PageFrame'
import { SeverityToken } from '#/components/SeverityToken'
import {
  BugAntIcon,
  ChartBarIcon,
  CpuChipIcon,
  FingerPrintIcon,
  KeyIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import { searchTabs, sectionOf } from '#/components/ViewTabs'
import { WorldMap } from '#/components/WorldMap'
import {
  attackVectorsQuery,
  credentialPairsQuery,
  overviewQuery,
  overviewViewsQuery,
} from '#/data/resources'
import type {
  CapturedPayload,
  CredentialPair,
  HeatmapRow,
  HoneypotEvent,
  NetworkCampaign,
  OverviewViews,
  SensorFeed,
  SeriesPoint,
  TimeBucket,
  Unavailable,
} from '#/data/types'
import {
  formatClock,
  formatDateTime,
  formatNumber,
  formatTime,
} from '#/lib/format'
import { EntityLink } from '#/components/EntityLink'
import {
  SensorChips,
  SensorPicker,
  selectedSensors,
  sensorParam,
  useSetSensors,
} from '#/components/SensorSelection'
import { AttackVectorTable } from '#/components/AttackVectorTable'
import { useLiveRefresh } from '#/lib/live'
import { useIsAdmin, useShellConfig } from '#/lib/session'
import { ZoneHeader } from '#/components/ZoneHeader'
import { ExploitsView } from '#/components/ExploitsView'
import { usePreferences } from '#/lib/prefs'

const THREAT_SECTIONS = [
  { id: 'who', label: 'Who', icon: UserGroupIcon },
  { id: 'traffic', label: 'Traffic', icon: ChartBarIcon },
  { id: 'exploits', label: 'Exploits', icon: BugAntIcon },
] as const

const BEHAVIOR_SECTIONS = [
  { id: 'input', label: 'Credentials & commands', icon: KeyIcon },
  { id: 'fingerprints', label: 'Fingerprints', icon: FingerPrintIcon },
  { id: 'decoys', label: 'Decoys & ICS', icon: CpuChipIcon },
] as const

// Views with sections show them as a menu under the view's top-bar entry.
const VIEWS = [
  { id: 'live', label: 'Live operations' },
  { id: 'health', label: 'Collection health' },
  { id: 'threats', label: 'Threat landscape', sections: THREAT_SECTIONS },
  { id: 'behavior', label: 'Attacker behavior', sections: BEHAVIOR_SECTIONS },
  { id: 'evidence', label: 'Evidence & campaigns' },
] as const
type View = (typeof VIEWS)[number]['id']

/** Each headline number opens the list behind it. */
const KPI_HREF: Record<string, string> = {
  events: '/events',
  sources: '/ips',
  sessions: '/recordings',
  logins: '/events?kind=login-success',
  payloads: '/payloads',
}
/** The tiles in order. A tile the live data lacks renders as not available. */
const KPI_ORDER = [
  'events',
  'sources',
  'sessions',
  'logins',
  'payloads',
] as const
const KPI_LABEL: Record<(typeof KPI_ORDER)[number], string> = {
  events: 'Events',
  sources: 'Unique sources',
  sessions: 'Sessions',
  logins: 'Successful logins',
  payloads: 'Payloads captured',
}
export const Route = createFileRoute('/_layout/')({
  ssr: pageSsr,
  staticData: {
    viewTabs: searchTabs({
      label: 'Dashboard views',
      param: 'view',
      tabs: () => [...VIEWS],
    }),
  },
  // Each sensor-scoped panel keeps its sensor selection in its own param
  // (dash#525): absent is every sensor, empty is none, else a comma list.
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    view?: View
    section?: string
    vectorSensors?: string
    activitySensors?: string
    feedSensors?: string
  } => ({
    view:
      VIEWS.some((v) => v.id === search.view) && search.view !== 'live'
        ? (search.view as View)
        : undefined,
    section:
      typeof search.section === 'string' && search.section
        ? search.section
        : undefined,
    vectorSensors: sensorParam(search.vectorSensors),
    activitySensors: sensorParam(search.activitySensors),
    feedSensors: sensorParam(search.feedSensors),
  }),
  // The headline numbers, the recent events and the timeline are the page's
  // first content: the loader waits for that read only. The deep-dive panels'
  // charts (about twenty reads behind one call) and the attack vectors start
  // here and fill in under their own boundaries when they answer.
  // The KPI strip and the attack vectors follow the app-wide range (?range=,
  // APIARY#426, dash#525).
  loaderDeps: ({ search }) => ({
    range: search.range,
    vectorSensors: search.vectorSensors,
  }),
  loader: async ({ deps, context }) => {
    startQuery(context, overviewViewsQuery())
    startQuery(
      context,
      attackVectorsQuery(deps.vectorSensors ?? null, rangeOf(deps.range)),
    )
    return {
      overview: await ensure(context, overviewQuery(rangeOf(deps.range))),
    }
  },
  component: OverviewPage,
  pendingComponent: OverviewPage,
})

const formatBytes = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : `${(bytes / 1e6).toFixed(0)} MB`
const ipLink = (ip: string) => `/sources/${ip}`

/** A chart's body when the backend answered, and the not-available note when
 * the data is `null`. */
function available<T>(data: T | null, draw: (data: T) => ReactNode): ReactNode {
  return data === null ? <NotAvailable /> : draw(data)
}

/** The series a chart draws: each key the points carry but `time`, in first-seen order. */
const seriesOf = (points: SeriesPoint[]) =>
  [
    ...new Set(
      points.flatMap((p) => Object.keys(p).filter((k) => k !== 'time')),
    ),
  ].map((key) => ({ key, label: key }))

/** The 24 hours before an instant, as ISO: the window the live charts draw. */
const dayBefore = (iso: string) =>
  new Date(Date.parse(iso) - 24 * 3_600_000).toISOString()

// ---- Live operations ---------------------------------------------------------

const eventColumns: TableColumn<HoneypotEvent>[] = [
  {
    key: 'timestamp',
    header: <ZoneHeader label="Time" />,
    width: pixel(128),
    renderCell: (row) => (
      <Text type="supporting">{formatClock(row.timestamp)}</Text>
    ),
  },
  {
    key: 'severity',
    header: 'Severity',
    width: pixel(96),
    renderCell: (row) => <SeverityToken severity={row.severity} />,
  },
  { key: 'sensor', header: 'Sensor', width: pixel(170) },
  // EntityLink: an event with no source address shows a dash, not an empty link to /sources.
  {
    key: 'srcIp',
    header: 'Source',
    width: pixel(152),
    renderCell: (row) => (
      <HStack gap={1.5} vAlign="center">
        <EntityLink kind="source" id={row.srcIp} />
        <Text type="supporting">{row.country ?? '—'}</Text>
      </HStack>
    ),
  },
  // The Event explorer's widths, so the same rows read the same.
  {
    key: 'dstPort',
    header: 'Port',
    width: pixel(120),
    renderCell: (row) =>
      row.protocol ? `${row.dstPort}/${row.protocol}` : `${row.dstPort}`,
  },
  {
    key: 'summary',
    header: 'Detail',
    width: proportional(3),
    renderCell: (row) => (
      <EntityLink kind="event" id={row.id}>
        <Text type="code">{row.summary ?? '—'}</Text>
      </EntityLink>
    ),
  },
]

/** The deep-dive panels' read, under its own Suspense boundary: `fallback`
 * while it loads, the panel's backend gap if the backend has no answer. */
function Views({
  fallback,
  children,
}: {
  fallback: ReactNode
  children: (views: OverviewViews) => ReactNode
}) {
  return (
    <Deferred query={overviewViewsQuery()}>
      {(views) =>
        views === undefined ? (
          fallback
        ) : isBackendGap(views) ? (
          <PanelBackendGap detail={views.gap} />
        ) : (
          children(views)
        )
      }
    </Deferred>
  )
}

/** The ports and protocols of the selected sensors counted together, in the
 * page's range (dash#525). The selection is in the URL (`vectorSensors`),
 * every sensor that reported in the range by default; one aggregation
 * answers it however many are picked, and each row opens to the count each
 * sensor contributed. A new selection keeps what is shown until it answers. */
function AttackVectorsPanel() {
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) => rangeOf(search.range),
  })
  const raw = Route.useSearch({ select: (search) => search.vectorSensors })
  const { data, isError, isPlaceholderData } = useQuery({
    ...attackVectorsQuery(raw ?? null, range),
    placeholderData: keepPreviousData,
  })
  const read = orPending(data)
  const setSensors = useSetSensors('vectorSensors', read?.sensors ?? [])
  const title = 'Attack vectors'
  if (isError || read === null)
    return (
      <Panel title={title}>
        <NotAvailable />
      </Panel>
    )
  if (read === undefined)
    return (
      <Panel title={title}>
        <SkeletonBlock height={260} />
      </Panel>
    )
  const { sensors, selected, vectors } = read
  // A preset reads in the sentence ("the last 24 hours"); a custom span keeps its dates and zone as written.
  const window = customSpan(range)
    ? rangeLabel(range)
    : rangeLabel(range).toLowerCase()
  const of =
    selected.length === 1
      ? selected[0]
      : `${formatNumber(selected.length)} sensors`
  return (
    <Panel
      title={title}
      action={
        sensors.length > 0 && (
          <SensorPicker
            label="Sensors"
            offered={sensors}
            selected={selected}
            onChange={setSensors}
          />
        )
      }
    >
      <SensorChips
        offered={sensors}
        selected={selected}
        onChange={setSensors}
      />
      {sensors.length === 0 ? (
        <Text type="supporting">{`No sensor reported in the ${window}.`}</Text>
      ) : selected.length === 0 ? (
        <Text type="supporting">
          Select one or more sensors to count their ports and protocols
          together.
        </Text>
      ) : isPlaceholderData ? (
        <SkeletonBlock height={260} />
      ) : vectors === null ? (
        <NotAvailable />
      ) : (
        <VStack gap={3}>
          {vectors.total !== null && (
            <Text type="supporting">{`${formatNumber(vectors.total)} events from ${of}, ${window}. Open a row for each sensor's count.`}</Text>
          )}
          <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
            {/* Each table its own container, or both bleed to the card's edges and overlap. */}
            <Card variant="transparent" padding={0}>
              <VStack gap={2}>
                <Text type="supporting">Targeted ports, top 12</Text>
                <AttackVectorTable
                  header="Port"
                  label={`Targeted ports, ${of}`}
                  rows={vectors.ports}
                  param="port"
                  sensors={selected}
                  range={range}
                />
              </VStack>
            </Card>
            <Card variant="transparent" padding={0}>
              <VStack gap={2}>
                <Text type="supporting">Protocols, top 12</Text>
                <AttackVectorTable
                  header="Protocol"
                  label={`Protocols, ${of}`}
                  rows={vectors.protocols}
                  param="proto"
                  sensors={selected}
                  range={range}
                />
              </VStack>
            </Card>
          </Grid>
        </VStack>
      )}
    </Panel>
  )
}

/** The hourly activity of the selected sensors (dash#525): every sensor's
 * row by default, the selection kept in the URL (`activitySensors`). */
function ActivityPanel({ start }: { start: string }) {
  const raw = Route.useSearch({ select: (search) => search.activitySensors })
  return (
    <Views
      fallback={
        <Panel
          title="Activity, last 24h"
          action={<ActionLink href="/events">Event explorer</ActionLink>}
        >
          <SkeletonBlock height={560} />
        </Panel>
      }
    >
      {(views) => <ActivityBody rows={views.heatmap} raw={raw} start={start} />}
    </Views>
  )
}

function ActivityBody({
  rows,
  raw,
  start,
}: {
  rows: Unavailable<HeatmapRow[]>
  raw: string | undefined
  start: string
}) {
  const offered = rows?.map((row) => row.sensor) ?? []
  const selected = selectedSensors(raw, offered)
  const setSensors = useSetSensors('activitySensors', offered)
  const counts = new Map(
    (rows ?? []).map((row) => [
      row.sensor,
      row.cells.reduce((sum, cell) => sum + cell, 0),
    ]),
  )
  return (
    <Panel
      title="Activity, last 24h"
      action={
        <HStack gap={2} vAlign="center">
          {offered.length > 0 && (
            <SensorPicker
              label="Sensors"
              offered={offered}
              selected={selected}
              onChange={setSensors}
              counts={counts}
            />
          )}
          <ActionLink href="/events">Event explorer</ActionLink>
        </HStack>
      }
    >
      <SensorChips
        offered={offered}
        selected={selected}
        onChange={setSensors}
      />
      {available(rows, (all) =>
        selected.length === 0 && all.length > 0 ? (
          <Text type="supporting">
            Select one or more sensors to see their hourly activity.
          </Text>
        ) : (
          <SensorHeatmap
            rows={all.filter((row) => selected.includes(row.sensor))}
            startIso={start}
          />
        ),
      )}
    </Panel>
  )
}

function LiveView({
  recent,
  timeline,
  start,
}: {
  recent: Unavailable<HoneypotEvent[]>
  timeline: Unavailable<TimeBucket[]>
  start: string
}) {
  return (
    <VStack gap={4}>
      <ActivityPanel start={start} />
      <Panel title="Events by protocol">
        {available(timeline, (buckets) => (
          <ProtocolTimeline buckets={buckets} />
        ))}
      </Panel>
      {/* A row of its own: two tables, each with a per-sensor column and an opening split (dash#525). */}
      <AttackVectorsPanel />
      <Panel
        title="Attack origins"
        action={<ActionLink href="/ips">Attack sources</ActionLink>}
      >
        <Views fallback={<SkeletonBlock height={420} />}>
          {(views) =>
            available(views.mapPoints, (points) => <WorldMap points={points} />)
          }
        </Views>
      </Panel>
      <Panel
        title="Recent events"
        action={<ActionLink href="/events">All events</ActionLink>}
      >
        {available(recent, (rows) => (
          <Table
            data={rows}
            columns={eventColumns}
            idKey="id"
            density="compact"
            textOverflow="truncate"
            hasHover
          />
        ))}
      </Panel>
    </VStack>
  )
}

/** The live view before its data: the same panels, charts as blocks of
 * their height, the recent events as skeleton rows. */
function LiveSkeleton() {
  return (
    <VStack gap={4}>
      <Panel
        title="Activity, last 24h"
        action={<ActionLink href="/events">Event explorer</ActionLink>}
      >
        <SkeletonBlock height={560} />
      </Panel>
      <Panel title="Events by protocol">
        <SkeletonBlock height={260} />
      </Panel>
      <Panel title="Attack vectors">
        <SkeletonBlock height={260} />
      </Panel>
      <Panel
        title="Attack origins"
        action={<ActionLink href="/ips">Attack sources</ActionLink>}
      >
        <SkeletonBlock height={420} />
      </Panel>
      <Panel
        title="Recent events"
        action={<ActionLink href="/events">All events</ActionLink>}
      >
        <SkeletonTable columns={eventColumns} rows={10} density="compact" />
      </Panel>
    </VStack>
  )
}

// ---- Collection health -------------------------------------------------------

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
    width: pixel(120),
    renderCell: (row) => <FeedStateLabel state={row.state} />,
  },
  {
    key: 'documents',
    header: 'Documents',
    width: pixel(104),
    align: 'end',
    renderCell: (row) => formatNumber(row.documents),
  },
  {
    key: 'lastSeen',
    header: 'Last event',
    width: pixel(96),
    renderCell: (row) => (
      <Text type="supporting">{formatTime(row.lastSeen)}</Text>
    ),
  },
]

/** Each sensor's feed (dash#525): every sensor by default, the selection kept
 * in the URL (`feedSensors`). */
function FeedsPanel({ rows }: { rows: Unavailable<SensorFeed[]> }) {
  const raw = Route.useSearch({ select: (search) => search.feedSensors })
  const offered = rows?.map((row) => row.sensor) ?? []
  const selected = selectedSensors(raw, offered)
  const setSensors = useSetSensors('feedSensors', offered)
  return (
    <Panel
      title="Sensor feeds"
      action={
        <HStack gap={2} vAlign="center">
          {offered.length > 0 && (
            <SensorPicker
              label="Sensors"
              offered={offered}
              selected={selected}
              onChange={setSensors}
              counts={
                new Map((rows ?? []).map((row) => [row.sensor, row.documents]))
              }
            />
          )}
          <ActionLink href="/source-health">
            Source & pipeline health
          </ActionLink>
        </HStack>
      }
    >
      <SensorChips
        offered={offered}
        selected={selected}
        onChange={setSensors}
      />
      {available(rows, (all) =>
        selected.length === 0 && all.length > 0 ? (
          <Text type="supporting">
            Select one or more sensors to see their feeds.
          </Text>
        ) : (
          <Table
            data={all.filter((row) => selected.includes(row.sensor))}
            columns={feedColumns}
            idKey="sensor"
            density="compact"
          />
        ),
      )}
    </Panel>
  )
}

function HealthView({ views }: { views: OverviewViews }) {
  const showMl = useShellConfig().behavior.showMlPanels
  return (
    <VStack gap={4}>
      <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
        <FeedsPanel rows={views.feeds} />
        <MiniTable
          title="Protocols probed"
          header="Protocol"
          rows={views.protocols}
          linkTo={(p) => `/events?proto=${p}`}
        />
      </Grid>
      {showMl && (
        <Panel
          title="ML classification backlog, last 7 days"
          action={<ActionLink href="/ml-anomalies">ML anomalies</ActionLink>}
        >
          {available(views.mlBacklog, (points) => (
            <SeriesLines data={points} series={seriesOf(points)} dayTicks />
          ))}
        </Panel>
      )}
    </VStack>
  )
}

// ---- Threat landscape --------------------------------------------------------

function ThreatsView({
  views,
  section,
}: {
  views: OverviewViews
  section?: string
}) {
  const current = sectionOf(THREAT_SECTIONS, section)
  return (
    <VStack gap={4}>
      {current === 'who' && (
        <Grid columns={{ minWidth: 300, repeat: 'fit' }} gap={4}>
          <MiniTable
            title="Top source IPs"
            header="Source"
            rows={views.topIps}
            linkTo={ipLink}
          />
          <MiniTable
            title="Top targeted ports"
            header="Port"
            rows={views.topPorts}
            linkTo={(p) => `/events?port=${p}`}
          />
          <MiniTable
            title="Top countries"
            header="Country"
            rows={views.countries}
            linkTo={(c) => `/events?country=${c}`}
          />
          <MiniTable
            title="Top autonomous systems"
            header="ASN"
            rows={views.asns}
          />
          <MiniTable
            title="Network/provider classes"
            header="Class"
            rows={views.providers}
          />
        </Grid>
      )}
      {current === 'traffic' && (
        <VStack gap={4}>
          <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
            <Panel title="Traffic volume, bytes/hour, last 7 days">
              {available(views.netflowBytes, (points) => (
                <SeriesLines
                  data={points}
                  series={[{ key: 'bytes', label: 'Bytes' }]}
                  format={formatBytes}
                  dayTicks
                />
              ))}
            </Panel>
            <Panel title="Traffic volume, packets/hour, last 7 days">
              {available(views.netflowPackets, (points) => (
                <SeriesLines
                  data={points}
                  series={[{ key: 'packets', label: 'Packets' }]}
                  dayTicks
                />
              ))}
            </Panel>
          </Grid>
          <Panel title="Protocol-conformance violations by protocol">
            {available(views.conformance, (points) => (
              <SeriesLines
                data={points}
                series={conformanceSeries(points)}
                dayTicks
              />
            ))}
          </Panel>
        </VStack>
      )}
      {current === 'exploits' && <ExploitsView />}
    </VStack>
  )
}

// ---- Attacker behavior -------------------------------------------------------

/** The deep-dive bar charts, all `Unavailable<CountRow[]>` on the views. */
type CountChart =
  | 'osDistribution'
  | 'tcpClusters'
  | 'tls'
  | 'ssh'
  | 'ja4h'
  | 'ja4l'
  | 'ja4x'
  | 'decoyRequests'
  | 'decoyClients'
  | 'icsFunctions'

const FINGERPRINT_BARS: Array<[string, CountChart]> = [
  ['Attacker OS distribution', 'osDistribution'],
  ['Attacker TCP-stack clusters (JA4T)', 'tcpClusters'],
  ['TLS scanner fingerprints (JA4), wire-level, last 7 days', 'tls'],
  ['SSH client software, wire-level, last 7 days', 'ssh'],
  ['HTTP client fingerprints (JA4H), last 7 days', 'ja4h'],
  ['Connection-latency fingerprints (JA4L), last 7 days', 'ja4l'],
  ['Certificate construction fingerprints (JA4X), last 7 days', 'ja4x'],
]
const DECOY_BARS: Array<[string, CountChart]> = [
  ['Decoy requests (TLS-terminated), last 7 days', 'decoyRequests'],
  ['Who reached the decoys (JA4)', 'decoyClients'],
  ['ICS function codes: what they asked the PLCs to do', 'icsFunctions'],
]

function Bars({
  views,
  bars,
}: {
  views: OverviewViews
  bars: Array<[string, CountChart]>
}) {
  return (
    <Grid columns={{ minWidth: 320, max: 2, repeat: 'fit' }} gap={4}>
      {bars.map(([title, key]) => (
        <Panel key={key} title={title}>
          {available(views[key], (rows) => (
            <RankBars rows={rows} />
          ))}
        </Panel>
      ))}
    </Grid>
  )
}

/** The top username and password pairs, for an administrator only (D4, #3976):
 * a viewer gets the accounts alone (Top usernames), and this panel never asks
 * for the pairs. The passwords are captured values: shown here, never logged. */
function CredentialPairsPanel() {
  const pairs = usePageQuery(credentialPairsQuery())
  const columns: TableColumn<CredentialPair & { id: string }>[] = [
    {
      key: 'username',
      header: 'Username',
      width: proportional(1),
      renderCell: (row) => (
        <Text type="code" maxLines={1}>
          {row.username}
        </Text>
      ),
    },
    {
      key: 'password',
      header: 'Password',
      width: proportional(1),
      renderCell: (row) => (
        <Text type="code" maxLines={1}>
          {row.password}
        </Text>
      ),
    },
    {
      key: 'count',
      header: 'Count',
      width: pixel(88),
      align: 'end',
      renderCell: (row) => formatNumber(row.count),
    },
  ]
  return (
    <Panel title="Top credential pairs (admin)">
      {!pairs ? (
        <SkeletonTable
          columns={columns}
          rows={6}
          density="compact"
          label="Top credential pairs"
        />
      ) : pairs.length ? (
        <Table
          data={pairs.map((pair, index) => ({ ...pair, id: String(index) }))}
          columns={columns}
          idKey="id"
          density="compact"
          textOverflow="truncate"
          aria-label="Top credential pairs"
        />
      ) : (
        <Text type="supporting">Nothing recorded.</Text>
      )}
    </Panel>
  )
}

function BehaviorView({
  views,
  section,
}: {
  views: OverviewViews
  section?: string
}) {
  const current = sectionOf(BEHAVIOR_SECTIONS, section)
  const isAdmin = useIsAdmin()
  return (
    <VStack gap={4}>
      {current === 'input' && (
        <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
          <MiniTable
            title="Top usernames"
            header="Account"
            rows={views.credentials}
            isCode
          />
          {isAdmin && <CredentialPairsPanel />}
          <MiniTable
            title="Top commands"
            header="Command"
            rows={views.commands}
            decode
          />
          <MiniTable
            title="Top HTTP paths"
            header="Path"
            rows={views.paths}
            isCode
          />
          <MiniTable
            title="SSH/telnet clients"
            header="Banner"
            rows={views.clients}
            isCode
          />
        </Grid>
      )}
      {current === 'fingerprints' && (
        <VStack gap={4}>
          <MiniTable
            title="Top fingerprints (HASSH / JA3 / JA4 / User-Agent)"
            header="Fingerprint"
            rows={views.fingerprints}
            isCode
          />
          <Bars views={views} bars={FINGERPRINT_BARS} />
        </VStack>
      )}
      {current === 'decoys' && (
        <VStack gap={4}>
          <Bars views={views} bars={DECOY_BARS} />
          <Panel title="Attacker time wasted (endlessh tarpit)">
            <Text type="supporting">
              How long each tarpitted connection stayed before giving up.
            </Text>
            {available(views.endlessh, (rows) => (
              <Histogram rows={rows} />
            ))}
          </Panel>
        </VStack>
      )}
    </VStack>
  )
}

// ---- Evidence & campaigns ----------------------------------------------------

const payloadColumns: TableColumn<CapturedPayload>[] = [
  {
    key: 'hash',
    header: 'SHA-256',
    width: proportional(2),
    renderCell: (row) => (
      <EntityLink kind="payload" id={row.hash}>
        <Text type="code">{`${row.hash.slice(0, 20)}…`}</Text>
      </EntityLink>
    ),
  },
  { key: 'kind', header: 'Kind', width: pixel(112) },
  {
    key: 'sources',
    header: 'Source',
    width: pixel(120),
    renderCell: (row) => row.sources.join(' '),
  },
  { key: 'copies', header: 'Copies', width: pixel(72), align: 'end' },
  {
    key: 'verdict',
    header: 'Verdict',
    width: pixel(112),
    renderCell: (row) =>
      row.verdict ? (
        <Token
          size="sm"
          label={row.verdict.family ?? row.verdict.label}
          color={
            row.verdict.label === 'malicious'
              ? 'red'
              : row.verdict.label === 'suspicious'
                ? 'orange'
                : 'green'
          }
        />
      ) : (
        '—'
      ),
  },
  {
    key: 'lookup',
    header: '',
    width: pixel(96),
    align: 'end',
    renderCell: (row) => (
      <OpenInMenu compact links={[virusTotalLink(row.hash)]} />
    ),
  },
]

const campaignColumns: TableColumn<NetworkCampaign>[] = [
  { key: 'score', header: 'Score', width: pixel(64), align: 'end' },
  {
    key: 'cidr',
    header: 'Network',
    width: proportional(2),
    renderCell: (row) => <EntityLink kind="campaign" id={row.cidr} />,
  },
  {
    key: 'events',
    header: 'Events',
    width: pixel(80),
    align: 'end',
    renderCell: (row) => formatNumber(row.events),
  },
  { key: 'uniqueIps', header: 'IPs', width: pixel(56), align: 'end' },
  {
    key: 'sensors',
    header: 'Sensors',
    width: proportional(2),
    renderCell: (row) => row.sensors.join(' '),
  },
]

function EvidenceView({ views }: { views: OverviewViews }) {
  return (
    <VStack gap={4}>
      <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
        <MiniTable
          title="Suricata alerts"
          header="Signature"
          rows={views.alerts}
          linkTo={(sig) => `/history?q=${encodeURIComponent(sig)}`}
        />
        <MiniTable
          title="Alert categories"
          header="Category"
          rows={views.alertCategories}
        />
      </Grid>
      <Panel
        title="Captured payloads"
        action={<ActionLink href="/payloads">All payloads</ActionLink>}
      >
        {available(views.payloads, (rows) => (
          <Table
            data={rows}
            columns={payloadColumns}
            idKey="hash"
            density="compact"
          />
        ))}
      </Panel>
      <Panel
        title="Correlated campaigns, rolling 7 days"
        action={<ActionLink href="/campaigns">All campaigns</ActionLink>}
      >
        {available(views.campaigns, (rows) => (
          <Table
            data={rows}
            columns={campaignColumns}
            idKey="cidr"
            density="compact"
          />
        ))}
      </Panel>
    </VStack>
  )
}

// ---- Page --------------------------------------------------------------------

/** The range a route was given, when it is one the picker writes (APIARY#426). */
function rangeOf(raw: unknown): RangeId | undefined {
  return typeof raw === 'string' && isRange(raw) ? raw : undefined
}

function OverviewPage() {
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) => rangeOf(search.range),
  })
  const overview = usePageQuery(overviewQuery(range))
  const { view = 'live', section } = Route.useSearch()
  // The numbers follow the live stream, at most every refresh interval.
  useLiveRefresh((usePreferences()?.refreshSeconds ?? 10) * 1000)
  const windowed = range !== undefined && range !== DEFAULT_RANGE
  return (
    <PageFrame
      title="Overview"
      description={
        overview
          ? `${rangeLabel(range)} · generated ${formatDateTime(overview.generatedAt)}`
          : rangeLabel(range)
      }
    >
      <VStack gap={5}>
        {/* The headline numbers belong to the at-a-glance view; the other
            views are deep dives and start with their own content. */}
        {view === 'live' && (
          // Two to a row on a phone, so the numbers do not fill its first screen.
          <VStack gap={2}>
            <Grid columns={{ minWidth: 160, repeat: 'fit' }} gap={4}>
              {overview ? (
                KPI_ORDER.map((id) => {
                  const kpi = overview.kpis.find((k) => k.id === id)
                  return kpi ? (
                    <StatTile
                      key={id}
                      {...kpi}
                      href={KPI_HREF[id]}
                      caption={kpi.caption ?? 'Last 24h vs. previous 24h'}
                    />
                  ) : (
                    <StatTile
                      key={id}
                      label={KPI_LABEL[id]}
                      value={null}
                      href={KPI_HREF[id]}
                    />
                  )
                })
              ) : (
                <SkeletonTiles count={5} />
              )}
            </Grid>
            {/* The range moves the tiles; the timeline, the sessions tile and the lists below stay on the last 24 hours, and say so. */}
            {windowed && (
              <Text type="supporting" color="secondary">
                The tiles follow the range. The timeline, the sessions tile and
                the lists below read the last 24 hours.
              </Text>
            )}
          </VStack>
        )}
        {view === 'live' ? (
          overview ? (
            <LiveView
              recent={overview.recentEvents}
              timeline={overview.timeline}
              start={dayBefore(overview.generatedAt)}
            />
          ) : (
            <LiveSkeleton />
          )
        ) : (
          <Views fallback={<SkeletonPanels count={4} lines={6} />}>
            {(views) => (
              <>
                {view === 'health' && <HealthView views={views} />}
                {view === 'threats' && (
                  <ThreatsView views={views} section={section} />
                )}
                {view === 'behavior' && (
                  <BehaviorView views={views} section={section} />
                )}
                {view === 'evidence' && <EvidenceView views={views} />}
              </>
            )}
          </Views>
        )}
      </VStack>
    </PageFrame>
  )
}
