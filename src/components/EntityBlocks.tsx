import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { SkeletonTable } from './SkeletonTable'
import { ActionLink } from '#/components/ActionLink'
import { useEffect, useMemo, useState } from 'react'
import type { RefCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Pagination } from '@astryxdesign/core/Pagination'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Link } from '@astryxdesign/core/Link'
import { List, ListItem } from '@astryxdesign/core/List'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Grid } from '@astryxdesign/core/Grid'
import { getRouteApi } from '@tanstack/react-router'
import { inRange } from '#/data/queries'
import { identityIndicatorsQuery, timelinePageQuery } from '#/data/resources'
import type {
  CountRow,
  HoneypotEvent,
  IndicatorKind,
  SessionSummary,
  SharedSignal,
  SourceGroup,
  SourceProfile,
  TimelineEntity,
  TimelineItem,
  TimelineKind,
  TimelineMove,
} from '#/data/types'
import { describeError } from '#/lib/actionError'
import { orPending } from '#/lib/pending'
import { keepWithin } from '#/lib/query'
import { rangeLabel } from '#/lib/range'
import {
  formatClock,
  formatDateTime,
  formatDay,
  formatNumber,
  now,
} from '#/lib/format'
import { isBackendGap } from '#/lib/backendGap'
import type { BackendGap } from '#/lib/backendGap'
import { useTypedText } from '#/lib/useTypedText'
import { CursorPager } from './CursorPager'
import { MiniTable, Panel, StatTile } from './DashboardBlocks'
import { EventsPanel } from './DetailBlocks'
import { ReadingLine, RecordedLine, tiesOf } from './LineReading'
import { EntityLink } from './EntityLink'
import { PanelBackendGap } from './PanelBackendGap'
import { SeverityToken } from './SeverityToken'
import { CommandValue } from './CommandValue'

const KIND_LABEL: Record<TimelineKind, string> = {
  event: 'Event',
  capture: 'Payload capture',
  anomaly: 'ML anomaly',
  llm: 'LLM analysis',
  canary: 'Canarytoken',
  auth: 'Auth failure',
  alert: 'Alert',
}

/** The entries under the hour they fall in, in the order they came. */
function byHour(items: TimelineItem[]): Map<string, TimelineItem[]> {
  const groups = new Map<string, TimelineItem[]>()
  for (const item of items) {
    const hour = `${formatDay(item.at)} ${formatClock(item.at).slice(0, 2)}:00`
    if (!groups.has(hour)) groups.set(hour, [])
    groups.get(hour)!.push(item)
  }
  return groups
}

/** The entries of one hour. */
function TimelineRows({
  items,
  showKinds,
}: {
  items: TimelineItem[]
  showKinds: boolean
}) {
  // The number that ties a line's marked parts to its sentences: counted
  // through the lines that stand together under one hour.
  const ties = new Map<TimelineItem, number>()
  let next = 1
  for (const item of items) {
    const count = tiesOf(item.reading)
    if (count === 0) continue
    ties.set(item, next)
    next += count
  }
  return (
    <List density="compact" hasDividers>
      {items.map((item) => (
        <ListItem
          key={`${item.kind}-${item.id}`}
          // Titles carry attacker strings (long paths without spaces): they break anywhere.
          label={
            item.recorded ? (
              // Their words: on tape and whole, the reading under them.
              <VStack gap={0.5}>
                <RecordedLine
                  text={item.title}
                  reading={item.reading}
                  tie={ties.get(item)}
                  href={item.href}
                />
                <ReadingLine reading={item.reading} tie={ties.get(item)} />
              </VStack>
            ) : (
              <Text color="inherit" maxLines={2} wordBreak="break-all">
                {item.href ? (
                  <Link href={item.href}>{item.title}</Link>
                ) : (
                  item.title
                )}
              </Text>
            )
          }
          // As a node, so that it may take a second line where one does not
          // hold it (a phone): a plain string is cut to one.
          description={
            item.detail && (
              <Text type="supporting" maxLines={2}>
                {item.detail}
              </Text>
            )
          }
          startContent={<Text type="supporting">{formatClock(item.at)}</Text>}
          endContent={
            <HStack gap={1}>
              {showKinds && <Token size="sm" label={KIND_LABEL[item.kind]} />}
              {item.severity && <SeverityToken severity={item.severity} />}
            </HStack>
          }
        />
      ))}
    </List>
  )
}

function TimelineSkeleton() {
  return (
    <VStack gap={4} aria-busy>
      {[0, 1, 2].map((hour) => (
        <VStack key={hour} gap={2}>
          <Skeleton width={140} height={14} />
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} width={`${80 - row * 12}%`} height={16} />
          ))}
        </VStack>
      ))}
    </VStack>
  )
}

/** Where a timeline starts: what its route's loader reads. */
export const TIMELINE_START: TimelineMove = { kind: 'all', page: 1 }

/** An entity's timeline, newest first, 50 entries at a time (#450). The
 * backend merges, counts, filters by kind and cuts the pages. */
export function EntityTimeline(props: {
  kind: TimelineEntity
  id: string
  range: string | undefined
}) {
  // Another entity or range starts at its first page.
  return (
    <TimelinePages
      key={`${props.kind} ${props.id} ${props.range}`}
      {...props}
    />
  )
}

function TimelinePages({
  kind,
  id,
  range,
}: {
  kind: TimelineEntity
  id: string
  range: string | undefined
}) {
  const [move, setMove] = useState(TIMELINE_START)
  // The page before stays on screen while the next one loads.
  const read = useQuery(keepWithin(3, timelinePageQuery(kind, id, range, move)))
  const page = orPending(read.data)
  if (read.error) return <PanelBackendGap detail={describeError(read.error)} />
  if (isBackendGap(page)) return <PanelBackendGap detail={page.gap} />
  if (page === undefined) return <TimelineSkeleton />
  if (!page || (page.items.length === 0 && move.kind === 'all'))
    return <Text type="supporting">Nothing happened in this time range.</Text>
  // "All" and one kind: nothing to choose between.
  const showKinds = page.kinds.length > 2
  return (
    <VStack gap={4} aria-busy={read.isPlaceholderData || undefined}>
      {showKinds && (
        // Many kinds do not fit a phone: the control scrolls in its own row,
        // at its own width (dash#844).
        <StackItem isScrollable>
          <HStack>
            <StackItem size="static">
              <SegmentedControl
                label="Timeline kinds"
                size="sm"
                value={move.kind}
                onChange={(value) => setMove({ kind: value, page: 1 })}
              >
                {page.kinds.map((k) => (
                  <SegmentedControlItem
                    key={k.value}
                    value={k.value}
                    label={k.label}
                  />
                ))}
              </SegmentedControl>
            </StackItem>
          </HStack>
        </StackItem>
      )}
      <Text type="supporting">
        {page.note
          ? `${page.paging.rangeText}. ${page.note}`
          : page.paging.rangeText}
      </Text>
      {[...byHour(page.items)].map(([hour, list]) => (
        <VStack key={hour} gap={1}>
          <Text type="label" color="secondary">
            {hour} UTC · {list.length} on this page
          </Text>
          <TimelineRows items={list} showKinds={showKinds} />
        </VStack>
      ))}
      <CursorPager
        paged={page.paging}
        onMove={(to) => setMove({ kind: move.kind, ...to })}
      />
    </VStack>
  )
}

/** Everything that happened, newest first, grouped by hour; filter by kind.
 * Each item links to its own page. */
export function Timeline({
  items: loaded,
  empty = 'Nothing happened in this time range.',
}: {
  items: TimelineItem[] | BackendGap | undefined
  empty?: string
}) {
  const [kind, setKind] = useState<'all' | TimelineKind>('all')
  if (isBackendGap(loaded)) return <PanelBackendGap detail={loaded.gap} />
  // Still loading: a few hours of entries as skeletons.
  if (!loaded) return <TimelineSkeleton />
  const items = loaded
  const kinds = [...new Set(items.map((i) => i.kind))]
  const shown = kind === 'all' ? items : items.filter((i) => i.kind === kind)
  const groups = byHour(shown.slice(0, 300))

  if (items.length === 0) return <Text type="supporting">{empty}</Text>
  return (
    <VStack gap={4}>
      {kinds.length > 1 && (
        // Many kinds do not fit a phone: the control scrolls in its own row.
        // It stands in a row as an item of its own size, because on its own
        // it takes the width it is given and cuts its labels to fit (the
        // counts went first, dash#844); this way it keeps its width and the
        // row scrolls.
        <StackItem isScrollable>
          <HStack>
            <StackItem size="static">
              <SegmentedControl
                label="Timeline kinds"
                size="sm"
                value={kind}
                onChange={(value) => setKind(value as 'all' | TimelineKind)}
              >
                <SegmentedControlItem
                  value="all"
                  label={`All (${items.length})`}
                />
                {kinds.map((k) => (
                  <SegmentedControlItem
                    key={k}
                    value={k}
                    label={`${KIND_LABEL[k]} (${items.filter((i) => i.kind === k).length})`}
                  />
                ))}
              </SegmentedControl>
            </StackItem>
          </HStack>
        </StackItem>
      )}
      {[...groups].map(([hour, list]) => (
        <VStack key={hour} gap={1}>
          <Text type="label" color="secondary">
            {hour} UTC · {list.length}
          </Text>
          <TimelineRows items={list} showKinds={kinds.length > 1} />
        </VStack>
      ))}
      {shown.length > 300 && (
        <Text type="supporting">
          Showing the newest 300 of {formatNumber(shown.length)}.
        </Text>
      )}
    </VStack>
  )
}

const sessionColumns: TableColumn<SessionSummary>[] = [
  {
    key: 'id',
    header: 'Session',
    width: pixel(152),
    renderCell: (row) => <EntityLink kind="session" id={row.id} />,
  },
  {
    key: 'first',
    header: 'Started',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.first)}</Text>
    ),
  },
  { key: 'events', header: 'Events', width: pixel(72), align: 'end' },
  {
    key: 'logins',
    header: 'Logins',
    width: pixel(72),
    align: 'end',
    renderCell: (row) =>
      row.logins === undefined ? '—' : formatNumber(row.logins),
  },
  {
    key: 'commands',
    header: 'Commands',
    // The head needs 96: at 88 it read "Comman…".
    width: pixel(96),
    align: 'end',
    renderCell: (row) =>
      row.commands === undefined ? '—' : formatNumber(row.commands),
  },
  {
    key: 'downloads',
    header: 'Downloads',
    width: pixel(96),
    align: 'end',
    renderCell: (row) =>
      row.downloads === undefined ? '—' : formatNumber(row.downloads),
  },
  {
    key: 'sensors',
    header: 'Sensors',
    width: proportional(2),
    renderCell: (row) => (row.sensors.length ? row.sensors.join(' ') : '—'),
  },
  {
    key: 'recordingShasum',
    header: 'Recording',
    width: pixel(96),
    renderCell: (row) =>
      row.recordingShasum ? (
        <EntityLink kind="recording" id={row.recordingShasum}>
          replay
        </EntityLink>
      ) : (
        '—'
      ),
  },
]

export function SessionsTable({
  sessions,
}: {
  sessions: SessionSummary[] | undefined
}) {
  if (!sessions)
    return <SkeletonTable columns={sessionColumns} rows={8} density="compact" />
  return sessions.length ? (
    <Table
      data={sessions}
      columns={sessionColumns}
      idKey="id"
      density="compact"
      hasHover
    />
  ) : (
    <Text type="supporting">No sessions in this time range.</Text>
  )
}

/** A titled list of values that each open their own page. */
/** Values per page of an indicator list: one screenful, never the whole list. */
const VALUE_PAGE = 25

type EntityKind = Parameters<typeof EntityLink>[0]['kind']

const INDICATOR_ENTITY: Record<IndicatorKind, EntityKind> = {
  fingerprints: 'fingerprint',
  payloads: 'payload',
  credentials: 'credential',
  sensors: 'sensor',
}

/** The value a search matches, case-insensitively, as a substring. */
const matchesValue = (needle: string) => (value: string) =>
  value.toLowerCase().includes(needle)

/** The value of `input` after `ms` without a change: a search that waits for the typing to settle. */
function useSettled<T>(input: T, ms: number): T {
  const [settled, setSettled] = useState(input)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(input), ms)
    return () => clearTimeout(timer)
  }, [input, ms])
  return settled
}

/** One indicator list: a search field, one page of values as entity links,
 * and the pager. Shared by the client-paged and the server-paged lists. */
function ValuePanel({
  title,
  kind,
  count,
  rows,
  total,
  page,
  onPage,
  query,
  onQuery,
  field,
  empty,
}: {
  title: string
  kind: EntityKind
  /** The total shown in the heading; undefined while it loads. */
  count: number | undefined
  /** The page's values; undefined while it loads. */
  rows: string[] | undefined
  /** How many values match, across all pages. */
  total: number
  page: number
  onPage: (page: number) => void
  query: string
  onQuery: (query: string) => void
  field: RefCallback<HTMLInputElement>
  empty: string
}) {
  const label = title.toLowerCase()
  return (
    <Panel
      title={count === undefined ? title : `${title} (${formatNumber(count)})`}
    >
      <VStack gap={2}>
        <TextInput
          ref={field}
          label={`Search ${label}`}
          isLabelHidden
          placeholder={`Search ${label}`}
          size="sm"
          width="100%"
          hasClear
          value={query}
          onChange={onQuery}
        />
        {rows === undefined ? (
          <VStack gap={1.5}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} width="60%" height={14} />
            ))}
          </VStack>
        ) : rows.length ? (
          <VStack gap={1}>
            {rows.map((v) => (
              <EntityLink key={v} kind={kind} id={v}>
                {kind === 'command' ? <CommandValue raw={v} /> : undefined}
              </EntityLink>
            ))}
          </VStack>
        ) : (
          <Text type="supporting">
            {query.trim() ? 'Nothing matches this search.' : empty}
          </Text>
        )}
        {total > VALUE_PAGE && (
          <Pagination
            page={page}
            onChange={onPage}
            totalItems={total}
            pageSize={VALUE_PAGE}
            variant="count"
          />
        )}
      </VStack>
    </Panel>
  )
}

/** An indicator list already loaded in full on the page: searched and paged
 * on the client, so only one page of links is ever rendered. */
export function ValueList({
  title,
  kind,
  values,
  empty = 'Nothing recorded.',
}: {
  title: string
  kind: EntityKind
  values: string[] | undefined
  empty?: string
}) {
  const [page, setPage] = useState(1)
  const [query, setQuery, field] = useTypedText(`search ${title}`)
  const matching = useMemo(() => {
    if (!values) return undefined
    const needle = query.trim().toLowerCase()
    return needle ? values.filter(matchesValue(needle)) : values
  }, [values, query])
  const pageCount = Math.max(1, Math.ceil((matching?.length ?? 0) / VALUE_PAGE))
  const current = Math.min(page, pageCount)
  const rows = useMemo(
    () => matching?.slice((current - 1) * VALUE_PAGE, current * VALUE_PAGE),
    [matching, current],
  )
  return (
    <ValuePanel
      title={title}
      kind={kind}
      count={values?.length}
      rows={rows}
      total={matching?.length ?? 0}
      page={current}
      onPage={setPage}
      query={query}
      field={field}
      onQuery={(next) => {
        setQuery(next)
        setPage(1)
      }}
      empty={empty}
    />
  )
}

/** One indicator list of an attacker identity, paged and searched on the
 * server (`getIdentityIndicators`): the page never holds the full list. */
export function IndicatorList({
  title,
  kind,
  identity,
  count,
  empty = 'Nothing recorded.',
}: {
  title: string
  kind: IndicatorKind
  identity: string
  /** The full count of the list, from the identity document. */ count:
    | number
    | undefined
  empty?: string
}) {
  const [page, setPage] = useState(1)
  const [query, setQuery, field] = useTypedText(`search ${title}`)
  const settled = useSettled(query.trim(), 250)
  const offset = (page - 1) * VALUE_PAGE
  const { data } = useQuery({
    ...keepWithin(
      2,
      identityIndicatorsQuery(identity, kind, offset, VALUE_PAGE, settled),
    ),
  })
  return (
    <ValuePanel
      title={title}
      kind={INDICATOR_ENTITY[kind]}
      count={settled ? data?.total : (count ?? data?.total)}
      rows={data?.rows}
      total={data?.total ?? 0}
      page={page}
      onPage={setPage}
      query={query}
      field={field}
      onQuery={(next) => {
        setQuery(next)
        setPage(1)
      }}
      empty={empty}
    />
  )
}

const layout = getRouteApi('/_layout')

/** The app-wide range, for pages that filter data they already loaded. */
export function useRange() {
  return layout.useSearch({ select: (search) => search.range })
}

export const eventTimeline = (events: HoneypotEvent[]): TimelineItem[] =>
  events.map((e) => ({
    id: e.id,
    at: e.timestamp,
    kind: 'event',
    title: e.summary ?? '—',
    detail: [
      e.srcIp,
      e.sensor,
      e.protocol && `${e.protocol.toUpperCase()} ${e.dstPort}`,
    ]
      .filter(Boolean)
      .join(' · '),
    severity: e.severity,
    href: `/events/${e.id}`,
  }))

/** A group's events inside the app-wide range, as a timeline. */
export function RangeTimeline({
  events,
}: {
  events: HoneypotEvent[] | undefined
}) {
  const range = useRange()
  if (!events) return <SkeletonBlock height={320} />
  return (
    <Timeline
      items={eventTimeline(
        events.filter((e) => inRange(e.timestamp, range, now())),
      )}
    />
  )
}

/** A group's events inside the app-wide range, newest first. */
export function RangeEvents({
  events,
  action,
}: {
  events: HoneypotEvent[] | undefined
  action?: React.ReactNode
}) {
  const range = useRange()
  if (!events)
    return (
      <EventsPanel
        title={`Events · ${rangeLabel(range).toLowerCase()}`}
        events={undefined}
        showSource
        action={action}
      />
    )
  const shown = events.filter((e) => inRange(e.timestamp, range, now()))
  return (
    <VStack gap={2}>
      <EventsPanel
        title={`Events · ${rangeLabel(range).toLowerCase()} (${formatNumber(shown.length)})`}
        events={shown.slice(0, 200)}
        showSource
        action={action}
        empty="No events in this time range."
      />
      {shown.length > 200 && (
        <Text type="supporting">
          Showing the newest 200. Open the Event explorer for all of them.
        </Text>
      )}
    </VStack>
  )
}

const sourceColumns: TableColumn<SourceProfile>[] = [
  {
    key: 'ip',
    header: 'Address',
    width: pixel(152),
    renderCell: (row) => <EntityLink kind="source" id={row.ip} />,
  },
  { key: 'country', header: 'Country', width: pixel(80) },
  { key: 'org', header: 'Provider', width: proportional(1) },
  { key: 'events', header: 'Events', width: pixel(80), align: 'end' },
  { key: 'sessions', header: 'Sessions', width: pixel(88), align: 'end' },
  {
    key: 'sensors',
    header: 'Sensors',
    width: proportional(2),
    renderCell: (row) => (row.sensors.length ? row.sensors.join(' ') : '—'),
  },
  {
    key: 'last',
    header: 'Last seen',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.last)}</Text>
    ),
  },
]

/** Source IPs, busiest first, each opening its own page. */
export function SourcesTable({
  sources,
  empty = 'No source addresses.',
}: {
  sources: SourceProfile[] | undefined
  empty?: string
}) {
  if (!sources)
    return <SkeletonTable columns={sourceColumns} rows={10} density="compact" />
  return sources.length ? (
    <Table
      data={sources}
      columns={sourceColumns}
      idKey="ip"
      density="compact"
      hasHover
    />
  ) : (
    <Text type="supporting">{empty}</Text>
  )
}

const SIGNAL_KIND = {
  credential: 'credential',
  fingerprint: 'fingerprint',
  payload: 'payload',
  network: 'network',
  asn: 'asn',
} as const

const signalColumns: TableColumn<SharedSignal>[] = [
  {
    key: 'kind',
    header: 'Signal',
    width: pixel(112),
    renderCell: (row) => <Token size="sm" label={row.kind} />,
  },
  {
    key: 'value',
    header: 'Value',
    width: proportional(2),
    renderCell: (row) => (
      <EntityLink kind={SIGNAL_KIND[row.kind]} id={row.value} />
    ),
  },
  {
    key: 'members',
    header: 'Shared by',
    width: proportional(2),
    renderCell: (row) => (
      <HStack gap={2} wrap="wrap">
        {row.members.slice(0, 4).map((ip) => (
          <EntityLink key={ip} kind="source" id={ip} />
        ))}
        {row.members.length > 4 && (
          <Text type="supporting">+{row.members.length - 4}</Text>
        )}
      </HStack>
    ),
  },
]

/** Why these addresses are one group: the signals two or more share. */
export function SharedSignalsTable({
  signals,
}: {
  signals: SharedSignal[] | undefined
}) {
  if (!signals)
    return <SkeletonTable columns={signalColumns} rows={5} density="compact" />
  return signals.length ? (
    <Table
      data={signals}
      columns={signalColumns}
      idKey="id"
      density="compact"
    />
  ) : (
    <Text type="supporting">No signal is shared by two or more members.</Text>
  )
}

/** p0f's OS guesses over the portbridge tunnel, as a tile caption. */
export function osGuessCaption(guesses: string[]): string {
  return guesses.length
    ? `p0f: ${guesses.slice(0, 3).join(', ')}`
    : 'no p0f OS guess'
}

/** What a group page opens with: the headline numbers and its newest
 * events. The leaderboards live on the Breakdown tab. `sourcesTab` and
 * `eventsTab` name this entity's tabs for those lists, when it has them. */
export function GroupOverview({
  group,
  base,
  sourcesTab,
  eventsTab,
}: {
  group: SourceGroup | undefined
  base: string
  sourcesTab?: string
  eventsTab?: string
}) {
  return (
    <VStack gap={4}>
      <Grid columns={{ minWidth: 170, repeat: 'fit' }} gap={4}>
        <StatTile
          label="Source IPs"
          value={group?.members.length}
          href={sourcesTab && `${base}/${sourcesTab}`}
        />
        <StatTile
          label="Events"
          value={group?.events.length}
          href={eventsTab && `${base}/${eventsTab}`}
        />
        <StatTile
          label="Total matches"
          value={group?.totalMatches}
          caption="honeypot, Suricata, portbridge"
        />
        <StatTile
          label="Tunnel connections"
          value={group?.tunnelConnections}
          caption={group ? osGuessCaption(group.tunnelOsGuesses) : ''}
        />
        <StatTile
          label="Sensors reached"
          value={group && (group.sensorsTotal ?? group.sensors.length)}
          href={`${base}/breakdown`}
        />
      </Grid>
      <EventsPanel
        title="Newest events"
        events={group?.events.slice(0, 5)}
        rows={5}
        showSource
        action={
          eventsTab && (
            <ActionLink href={`${base}/${eventsTab}`}>All events</ActionLink>
          )
        }
        empty="No events."
      />
    </VStack>
  )
}

/** Where the group's traffic went and what it tried, as leaderboards.
 * `networks`, when given, replaces the group's own networks: an indicator's
 * come from its own read (apiary-dashboard#634), and its table shows a
 * skeleton until that answers. */
export function GroupBreakdown({
  group,
  networks = { rows: group?.networks },
}: {
  group: SourceGroup | undefined
  networks?: { rows: CountRow[] | undefined }
}) {
  return (
    <Grid columns={{ minWidth: 300, repeat: 'fit' }} gap={4}>
      <MiniTable
        title="Sensors"
        header="Sensor"
        rows={group?.sensors}
        entity="sensor"
      />
      <MiniTable
        title="Targeted ports"
        header="Port"
        rows={group?.ports}
        entity="port"
      />
      <MiniTable
        title="Credentials tried"
        header="user:password"
        rows={group?.credentials.slice(0, 10)}
        entity="credential"
      />
      <MiniTable
        title="Commands"
        header="Command"
        rows={group?.commands.slice(0, 10)}
        entity="command"
        decode
      />
      <MiniTable
        title="Networks"
        header="Prefix"
        rows={networks.rows?.slice(0, 10)}
        entity="network"
      />
      <MiniTable
        title="Countries"
        header="Country"
        rows={group?.countries}
        entity="country"
      />
    </Grid>
  )
}

/** A block of content still loading, at its real height. */
export function SkeletonBlock({ height }: { height: number }) {
  return <Skeleton height={height} />
}

/** A detail page's body still loading: `count` panels of skeleton lines. */
export function SkeletonPanels({
  count = 2,
  lines = 5,
}: {
  count?: number
  lines?: number
}) {
  return (
    <Grid columns={{ minWidth: 340, repeat: 'fit' }} gap={4}>
      {Array.from({ length: count }, (_panel, i) => (
        <Panel key={i} title={<Skeleton width={160} height={18} />}>
          <VStack gap={2} aria-busy>
            {Array.from({ length: lines }, (_, j) => (
              <Skeleton key={j} width={`${90 - j * 9}%`} height={14} />
            ))}
          </VStack>
        </Panel>
      ))}
    </Grid>
  )
}

/** Lines of text still loading. */
export function SkeletonLines({ count = 4 }: { count?: number }) {
  return (
    <VStack gap={2} aria-busy>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} width={`${92 - (i % 4) * 11}%`} height={14} />
      ))}
    </VStack>
  )
}

/** A record as JSON, or a skeleton of its height while it loads. */
export function JsonBlock({
  value,
  maxHeight = 640,
}: {
  value: unknown
  maxHeight?: number
}) {
  if (value === undefined) return <Skeleton height={Math.min(maxHeight, 360)} />
  return (
    <CodeBlock
      isWrapped
      code={JSON.stringify(value, null, 2)}
      language="json"
      maxHeight={maxHeight}
    />
  )
}
