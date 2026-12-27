import { pageSsr } from '#/lib/pageSsr'
import { ActionLink } from '#/components/ActionLink'
import { useEffect, useMemo, useState } from 'react'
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
import { useDeskWidths, wholeValues } from '#/lib/columns'
import type { RoomyColumn } from '#/lib/columns'
import { eventWindow, isRange, rangeLabel } from '#/lib/range'
import { browserTimeZone } from '#/lib/browserZone'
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
  WrittenTile,
} from '#/components/DashboardBlocks'
import { SkeletonBlock, SkeletonPanels } from '#/components/EntityBlocks'
import { SkeletonTable } from '#/components/SkeletonTable'
import { ensure, startQuery, usePageQuery } from '#/lib/query'
import { Deferred } from '#/components/Deferred'
import { PanelBackendGap } from '#/components/PanelBackendGap'
import { isBackendGap } from '#/lib/backendGap'
import { useDeferredData } from '#/lib/pending'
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
  credentialPairsQuery,
  overviewPageQuery,
  overviewViewsQuery,
} from '#/data/resources'
import type {
  CapturedPayload,
  CredentialPair,
  NetworkCampaign,
  OverviewEventRow,
  OverviewHead,
  OverviewViews,
  SensorFeed,
  SeriesPoint,
  Unavailable,
} from '#/data/types'
import { formatNumber, formatTime } from '#/lib/format'
import { EntityLink } from '#/components/EntityLink'
import {
  RecordedLine,
  RecordedValue,
  useTapeColumns,
} from '#/components/LineReading'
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

/** The view and, where it has sections, the one shown: what the deep-dive read
 * and its cache entry are keyed by (APIARY#4679). */
const selectionOf = (view: View, section: unknown): [View, string] => {
  const tab = VIEWS.find((v) => v.id === view)
  return [
    view,
    tab && 'sections' in tab ? sectionOf(tab.sections, section) : '',
  ]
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
  // The live view's regions each read their own part of the overview page
  // (#578): the head (tiles, timeline, recent events) is the page's first
  // content and the loader waits for it; the heatmap, the map and the attack
  // vectors start here and fill in under their own skeletons. A deep-dive
  // view reads only what its open section draws, and its subtitle.
  // The tiles and the attack vectors follow the app-wide range (?range=,
  // APIARY#426, dash#525).
  loaderDeps: ({ search }) => ({
    range: search.range,
    view: search.view,
    section: search.section,
    vectorSensors: search.vectorSensors,
    activitySensors: search.activitySensors,
  }),
  loader: async ({ deps, context }) => {
    const window = eventWindow(rangeOf(deps.range))
    const tz = browserTimeZone()
    if (deps.view !== undefined) {
      startQuery(
        context,
        overviewViewsQuery(...selectionOf(deps.view, deps.section)),
      )
      startQuery(
        context,
        overviewPageQuery.description({ part: 'description', tz, ...window }),
      )
      return
    }
    startQuery(
      context,
      overviewPageQuery.activity({
        part: 'activity',
        sensors: deps.activitySensors,
      }),
    )
    startQuery(context, overviewPageQuery.origins({ part: 'origins' }))
    startQuery(
      context,
      overviewPageQuery.vectors({
        part: 'vectors',
        tz,
        ...window,
        sensors: deps.vectorSensors,
      }),
    )
    await ensure(
      context,
      overviewPageQuery.head({ part: 'head', tz, ...window }),
    )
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

/** The deep-dive views' read, under its own Suspense boundary: `fallback`
 * while it loads, the panel's backend gap if the backend has no answer. */
function Views({
  view,
  section,
  fallback,
  children,
}: {
  view: View
  section?: string
  fallback: ReactNode
  children: (views: OverviewViews) => ReactNode
}) {
  return (
    <Deferred query={overviewViewsQuery(...selectionOf(view, section))}>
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

// ---- Live operations ---------------------------------------------------------
// Every region reads its own part of GET /api/v1/overview/page (#578): the
// backend composes it, filters it by the selection and writes every value
// out; the page lays it out, a skeleton in each region until it answers.

/** The recent events' columns: every cell is the backend's text. */
const eventColumns = (zone: string): RoomyColumn<OverviewEventRow>[] => [
  {
    key: 'time',
    header: `Time (${zone})`,
    width: pixel(120),
    renderCell: (row) => <Text type="supporting">{row.time_display}</Text>,
  },
  {
    key: 'severity',
    header: 'Severity',
    width: pixel(96),
    renderCell: (row) => <SeverityToken severity={row.severity ?? undefined} />,
  },
  { key: 'sensor', header: 'Sensor', width: pixel(144) },
  // EntityLink: an event with no source address shows a dash, not an empty link to /sources.
  {
    key: 'src_ip',
    header: 'Source',
    width: pixel(152),
    deskWidth: 184,
    renderCell: (row) => (
      // The Event explorer's cell: the country goes under a full IPv6 address.
      <HStack gap={1.5} vAlign="center" wrap="wrap">
        <EntityLink kind="source" id={row.src_ip ?? ''} />
        <Text type="supporting">{row.country_display}</Text>
      </HStack>
    ),
  },
  // The Event explorer's widths, so the same rows read the same.
  { key: 'port_display', header: 'Port', width: pixel(104) },
  {
    key: 'summary_display',
    header: 'Detail',
    width: proportional(3),
    renderCell: (row) => (
      <EntityLink kind="event" id={row.id} recorded>
        <RecordedLine text={row.summary_display} reading={undefined} />
      </EntityLink>
    ),
  },
]

// One object for the table's life: a new one would draw every row again.
const EVENT_PLUGINS = { whole: wholeValues<OverviewEventRow>() }

/** The columns before the zone is known: the skeleton's. */
const skeletonEventColumns = eventColumns('…')

/** The columns stay the same array while the zone does, so Table draws only
 * the rows that changed (dash#709). */
function RecentEvents({
  rows,
  zone,
}: {
  rows: OverviewEventRow[]
  zone: string
}) {
  const columns = useDeskWidths(
    useTapeColumns(
      useMemo(() => eventColumns(zone), [zone]),
      'summary_display',
    ),
  )
  return (
    <Table
      data={rows}
      columns={columns}
      idKey="id"
      density="compact"
      textOverflow="truncate"
      plugins={EVENT_PLUGINS}
      hasHover
    />
  )
}

/** The query of one region over the page's range and a selection. */
function useRegionArgs() {
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) => rangeOf(search.range),
  })
  return { range, window: eventWindow(range), tz: browserTimeZone() }
}

/** A selection the operator just picked, shown at once while the backend
 * answers for it, so a quick second pick starts from the first (no lost
 * clicks). The backend's selection takes over when its answer arrives. */
function usePicked(answered: string[] | undefined, settled: boolean) {
  const [picked, setPicked] = useState<string[] | undefined>(undefined)
  useEffect(() => {
    if (settled) setPicked(undefined)
  }, [settled, answered])
  return [picked ?? answered ?? [], setPicked] as const
}

/** The KPI tiles and the windowed note. */
function HeadTiles({ head }: { head: OverviewHead | undefined }) {
  return (
    // Two to a row on a phone, so the numbers do not fill its first screen.
    <VStack gap={2}>
      <Grid columns={{ minWidth: 160, repeat: 'fit' }} gap={4}>
        {head ? (
          head.tiles.map((tile) => <WrittenTile key={tile.id} tile={tile} />)
        ) : (
          <SkeletonTiles count={5} />
        )}
      </Grid>
      {/* The range moves the tiles; the timeline, the sessions tile and the lists below stay on the last 24 hours, and say so. */}
      {head?.windowed_note && (
        <Text type="supporting" color="secondary">
          {head.windowed_note}
        </Text>
      )}
    </VStack>
  )
}

/** The ports and protocols of the selected sensors counted together, in the
 * page's range (dash#525). The selection is in the URL (`vectorSensors`),
 * every sensor that reported in the range by default; the backend answers
 * it however many are picked, and each row opens to the count each sensor
 * contributed. A new selection keeps the picker where it was put. */
function AttackVectorsPanel() {
  const { window, tz } = useRegionArgs()
  const raw = Route.useSearch({ select: (search) => search.vectorSensors })
  const { data, isError, isPlaceholderData } = useQuery({
    ...overviewPageQuery.vectors({
      part: 'vectors',
      tz,
      ...window,
      sensors: raw,
    }),
    placeholderData: keepPreviousData,
  })
  // Rendered as a transition (dash#578): the region draws its answer in
  // slices the browser can interrupt, not one long task when it lands.
  const read = useDeferredData(data)
  const offered = read?.sensors ?? []
  const [selected, setPicked] = usePicked(read?.selected, !isPlaceholderData)
  const setSensors = useSetSensors('vectorSensors', offered)
  const pick = (next: string[]) => {
    setPicked(next)
    setSensors(next)
  }
  const title = 'Attack vectors'
  if (isError || read?.sensors === null)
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
  const vectors = read.vectors
  return (
    <Panel
      title={title}
      action={
        offered.length > 0 && (
          <SensorPicker
            label="Sensors"
            offered={offered}
            selected={selected}
            onChange={pick}
          />
        )
      }
    >
      <SensorChips offered={offered} selected={selected} onChange={pick} />
      {read.empty_text ? (
        <Text type="supporting">{read.empty_text}</Text>
      ) : isPlaceholderData ? (
        <SkeletonBlock height={260} />
      ) : vectors === null ? (
        <NotAvailable />
      ) : (
        <VStack gap={3}>
          <Text type="supporting">{vectors.summary_text}</Text>
          <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
            {/* Each table its own container, or both bleed to the card's edges and overlap. */}
            <Card variant="transparent" padding={0}>
              <VStack gap={2}>
                <Text type="supporting">Targeted ports, top 12</Text>
                <AttackVectorTable
                  header="Port"
                  label={`Targeted ports, ${vectors.of}`}
                  rows={vectors.ports}
                />
              </VStack>
            </Card>
            <Card variant="transparent" padding={0}>
              <VStack gap={2}>
                <Text type="supporting">Protocols, top 12</Text>
                <AttackVectorTable
                  header="Protocol"
                  label={`Protocols, ${vectors.of}`}
                  rows={vectors.protocols}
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
function ActivityPanel() {
  const raw = Route.useSearch({ select: (search) => search.activitySensors })
  const { data, isError, isPlaceholderData } = useQuery({
    ...overviewPageQuery.activity({ part: 'activity', sensors: raw }),
    placeholderData: keepPreviousData,
  })
  // Rendered as a transition (dash#578): the region draws its answer in
  // slices the browser can interrupt, not one long task when it lands.
  const read = useDeferredData(data)
  const offered = read?.offered ?? []
  const [selected, setPicked] = usePicked(read?.selected, !isPlaceholderData)
  const setSensors = useSetSensors('activitySensors', offered)
  const pick = (next: string[]) => {
    setPicked(next)
    setSensors(next)
  }
  return (
    <Panel
      title="Activity, last 24h"
      action={
        <HStack gap={2} vAlign="center" wrap="wrap">
          {offered.length > 0 && (
            <SensorPicker
              label="Sensors"
              offered={offered}
              selected={selected}
              onChange={pick}
              options={read?.options}
            />
          )}
          <ActionLink href="/events">Event explorer</ActionLink>
        </HStack>
      }
    >
      <SensorChips offered={offered} selected={selected} onChange={pick} />
      {isError || read?.rows === null ? (
        <NotAvailable />
      ) : read === undefined || isPlaceholderData ? (
        <SkeletonBlock height={560} />
      ) : read.empty_text ? (
        <Text type="supporting">{read.empty_text}</Text>
      ) : (
        <SensorHeatmap rows={read.rows} startIso={read.start ?? ''} />
      )}
    </Panel>
  )
}

/** The map's pins: the backend's, under their own skeleton. */
function OriginsPanel() {
  const { data, isError } = useQuery(
    overviewPageQuery.origins({ part: 'origins' }),
  )
  // Rendered as a transition (dash#578): the region draws its answer in
  // slices the browser can interrupt, not one long task when it lands.
  const read = useDeferredData(data)
  return (
    <Panel
      title="Attack origins"
      action={<ActionLink href="/ips">Attack sources</ActionLink>}
    >
      {isError || read?.points === null ? (
        <NotAvailable />
      ) : read === undefined ? (
        <SkeletonBlock height={420} />
      ) : (
        <WorldMap points={read.points} />
      )}
    </Panel>
  )
}

function LiveView({ head }: { head: OverviewHead | undefined }) {
  return (
    <VStack gap={4}>
      <ActivityPanel />
      <Panel title="Events by protocol">
        {head === undefined ? (
          <SkeletonBlock height={260} />
        ) : (
          available(head.timeline, (buckets) => (
            <ProtocolTimeline buckets={buckets} />
          ))
        )}
      </Panel>
      {/* A row of its own: two tables, each with a per-sensor column and an opening split (dash#525). */}
      <AttackVectorsPanel />
      <OriginsPanel />
      <Panel
        title="Recent events"
        action={<ActionLink href="/events">All events</ActionLink>}
      >
        {head === undefined ? (
          <SkeletonTable
            columns={skeletonEventColumns}
            rows={10}
            density="compact"
          />
        ) : (
          available(head.recent, (rows) => (
            <RecentEvents rows={rows} zone={head.zone} />
          ))
        )}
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
        <HStack gap={2} vAlign="center" wrap="wrap">
          {offered.length > 0 && (
            <SensorPicker
              label="Sensors"
              offered={offered}
              selected={selected}
              onChange={setSensors}
              options={(rows ?? []).map((row) => ({
                value: row.sensor,
                count: row.documents,
              }))}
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
            <RankBars rows={rows} label={title} />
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
      renderCell: (row) => <RecordedValue>{row.username}</RecordedValue>,
    },
    {
      key: 'password',
      header: 'Password',
      width: proportional(1),
      renderCell: (row) => <RecordedValue>{row.password}</RecordedValue>,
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
            recorded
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
            recorded
          />
          <MiniTable
            title="SSH/telnet clients"
            header="Banner"
            rows={views.clients}
            isCode
            recorded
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
  const { window, tz } = useRegionArgs()
  const { view = 'live', section } = Route.useSearch()
  // The head is the live view's: the other views ask for the subtitle alone.
  const live = view === 'live'
  const head = useDeferredData(
    usePageQuery(
      live
        ? overviewPageQuery.head({ part: 'head', tz, ...window })
        : undefined,
    ),
  )
  const about = usePageQuery(
    live
      ? undefined
      : overviewPageQuery.description({ part: 'description', tz, ...window }),
  )
  // The numbers follow the live stream, at most every refresh interval; the
  // slow-moving reads only when their own freshness has run out (dash#344).
  useLiveRefresh((usePreferences()?.refreshSeconds ?? 10) * 1000, {
    staleOnly: true,
  })
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) => rangeOf(search.range),
  })
  return (
    <PageFrame
      title="Overview"
      description={head?.description ?? about?.description ?? rangeLabel(range)}
    >
      <VStack gap={5}>
        {/* The headline numbers belong to the at-a-glance view; the other
            views are deep dives and start with their own content. */}
        {view === 'live' ? (
          <>
            <HeadTiles head={head} />
            <LiveView head={head} />
          </>
        ) : (
          <Views
            view={view}
            section={section}
            fallback={<SkeletonPanels count={4} lines={6} />}
          >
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
