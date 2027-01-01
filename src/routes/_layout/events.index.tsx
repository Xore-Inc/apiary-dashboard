import { facetHint } from '#/lib/facetHint'
import { hashKey } from '@tanstack/react-query'
import { memo, useMemo, useState, useSyncExternalStore } from 'react'
import { useToast } from '@astryxdesign/core/Toast'
import { CredentialStateToken } from '#/components/CredentialStateToken'
import { credentialStateOf } from '#/lib/credentialState'
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden'
import { pageSsr } from '#/lib/pageSsr'
import { Pending } from '#/components/Pending'
import { ensure, usePageQuery } from '#/lib/query'
import { useDeferredData } from '#/lib/pending'
import { DEFAULT_RANGE, isRange } from '#/lib/range'
import { listParam, toNumericParam, toParam } from '#/lib/searchParams'
import { FILTER_KEYS, eventFilters, filterChip } from '#/lib/eventFilters'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { ArrowDownTrayIcon, BookmarkIcon } from '@heroicons/react/24/outline'
import { entityHref } from '#/lib/entities'
import { createFileRoute } from '@tanstack/react-router'
import { RecordList } from '#/components/RecordList'
import { SeverityToken } from '#/components/SeverityToken'
import { eventsQuery, facetsQuery, filterValuesQuery } from '#/data/resources'
import { isBackendGap } from '#/lib/backendGap'
import { FilterSelect } from '#/components/FilterSelect'
import type { FilterOption } from '#/components/FilterSelect'
import type {
  EventFilters,
  EventsPage,
  Facets,
  FilterValues,
  HoneypotEvent,
} from '#/data/types'
import { apiHref } from '#/lib/apiHref'
import { downloadEvents, downloadJson } from '#/lib/export'
import { formatClock, formatNumber } from '#/lib/format'
import { ClaimedSource } from '#/components/ClaimedSource'
import { EntityLink } from '#/components/EntityLink'
import {
  IndicatorContext,
  IndicatorContextBatch,
  useHeldWhileReading,
} from '#/components/IndicatorContext'
import {
  ReadingLine,
  RecordedLine,
  useTapeColumns,
} from '#/components/LineReading'
import { useLiveRefresh } from '#/lib/live'
import { ZoneHeader } from '#/components/ZoneHeader'
import { OpenInMenu } from '#/components/OpenInMenu'
import { useShellConfig } from '#/lib/session'
import { eventToolLinks } from '#/lib/toolLinks'
import { pageParam, pageRequest, usePageRequest } from '#/lib/paging'
import { InvestigationsDialog } from '#/components/dialogs/InvestigationsDialog'
import {
  getInvestigations,
  getServerInvestigations,
  savedAs,
  subscribe,
} from '#/lib/investigations'
import { useHandedState } from '#/lib/useTypedText'
import type { RoomyColumn } from '#/lib/columns'

// Each value filter lists every value seen, with counts, under the field.
const FILTERS: Array<{
  key:
    | 'ip'
    | 'sensor'
    | 'persona'
    | 'provider'
    | 'country'
    | 'city'
    | 'proto'
    | 'port'
    | 'kind'
  label: string
  width: number
  field: Exclude<keyof Facets, 'coverage'>
}> = [
  { key: 'ip', label: 'Source IP', width: 170, field: 'sources' },
  { key: 'sensor', label: 'Sensor', width: 170, field: 'sensors' },
  {
    key: 'persona',
    label: 'Decoy persona',
    width: 190,
    field: 'personas',
  },
  {
    key: 'provider',
    label: 'Provider',
    width: 130,
    field: 'providers',
  },
  { key: 'country', label: 'Country', width: 130, field: 'countries' },
  { key: 'city', label: 'City', width: 140, field: 'cities' },
  { key: 'proto', label: 'Protocol', width: 130, field: 'protocols' },
  { key: 'port', label: 'Port', width: 110, field: 'ports' },
  { key: 'kind', label: 'Kind', width: 130, field: 'kinds' },
]

/** The search keys the events read takes. */
const filtersOf = (search: EventFilters): EventFilters =>
  Object.fromEntries(FILTER_KEYS.map((key) => [key, search[key]]))

export const Route = createFileRoute('/_layout/events/')({
  ssr: pageSsr,
  // Deep links from other pages arrive here pre-scoped, e.g.
  // /events?ip=…, ?kind=login, ?country=CN, ?since=24h.
  validateSearch: (
    search: Record<string, unknown>,
  ): EventFilters & { page?: number } => ({
    ...eventFilters(search),
    // A deep link's window (?since=24h, ?since=all, a custom span); the app-wide range is the control.
    since: isRange(search.since) ? search.since : undefined,
    page: pageParam(search.page),
  }),
  // Only what the read takes: the filters, the window and the page. An explicit
  // ?since= wins; otherwise the app-wide range applies, and the default is the
  // picker's own default. (Not the whole search: the settings modal would refetch the events.)
  loaderDeps: ({ search }) => ({
    ...filtersOf(search),
    since: search.since ?? search.range ?? DEFAULT_RANGE,
    page: search.page,
  }),
  // One page at a time: the query filters and pages, as the real API does.
  // The counted facets are unavailable until the backend serves them
  // (#3524); the explorer still runs without them, on the vocabulary the
  // rows carry (facetsQuery answers a gap).
  loader: async ({ deps: { page, ...filters }, context }) => {
    const [events, facets] = await Promise.all([
      pageRequest(context, page).then((request) =>
        ensure(context, eventsQuery({ ...filters, ...request })),
      ),
      ensure(context, facetsQuery('events', filters)),
    ])
    // Only without the counted facets does a picker need the vocabulary,
    // and that read is `slow`: a revisit does not ask for it again.
    if (isBackendGap(facets)) await ensure(context, filterValuesQuery())
    return { ...events, facets }
  },
  component: EventsPage,
  pendingComponent: EventsPage,
})

/** A filter's picker options. With the counted facets, their lists. Without
 * them, the filter-values vocabulary: keys, no counts, for the four filters
 * it covers. The rest offer no list, and the two that take any value still
 * accept a typed one. */
function optionsOf(
  key: (typeof FILTERS)[number]['key'],
  facets: Facets | { gap: string } | undefined,
  values: FilterValues | undefined,
): FilterOption[] {
  if (!facets) return []
  if (!isBackendGap(facets))
    return facets[FILTERS.find((f) => f.key === key)!.field]
  if (!values) return []
  switch (key) {
    case 'sensor':
      return values.sensors.map((value) => ({ value }))
    case 'country':
      return values.countries.map((value) => ({ value }))
    case 'proto':
      return values.protos.map((value) => ({ value }))
    case 'port':
      return values.ports.map((value) => ({ value: String(value) }))
    default:
      return []
  }
}

const columns: RoomyColumn<HoneypotEvent>[] = [
  {
    key: 'timestamp',
    header: <ZoneHeader label="Time" />,
    width: pixel(120),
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
  {
    key: 'sensor',
    header: 'Sensor',
    width: pixel(144),
    // The sensor, and the decoy asset it was wearing when hit.
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{row.sensor}</Text>
        {row.asset && <Text type="supporting">{row.asset}</Text>}
      </VStack>
    ),
  },
  {
    key: 'srcIp',
    header: 'Source',
    width: pixel(152),
    deskWidth: 184,
    renderCell: (row) => (
      // Wraps, so that an address of full length (IPv6) does not push the
      // country out of the cell: it goes under the address.
      <HStack gap={1.5} vAlign="center" wrap="wrap">
        <EntityLink kind="source" id={row.srcIp} />
        <IndicatorContext kind="ip" value={row.srcIp} />
        <Text type="supporting">{row.country ?? '—'}</Text>
        {row.srcIpClaimed && <ClaimedSource claimed={row.srcIpClaimed} />}
      </HStack>
    ),
  },
  {
    key: 'dstPort',
    header: 'Port',
    width: pixel(104),
    renderCell: (row) =>
      row.protocol ? `${row.dstPort}/${row.protocol}` : `${row.dstPort}`,
  },
  {
    key: 'summary',
    header: 'Detail',
    width: proportional(3),
    // The #3213 credential facts, for the two decoys that carry them (#271).
    renderCell: (row) => (
      <VStack gap={0.5}>
        <RecordedLine text={row.summary ?? '—'} reading={row.reading} />
        {credentialStateOf(row) && <CredentialStateToken event={row} />}
        <ReadingLine reading={row.reading} />
      </VStack>
    ),
  },
  {
    key: 'openIn',
    header: <VisuallyHidden>Open in</VisuallyHidden>,
    width: pixel(72),
    align: 'end',
    renderCell: (row) => <EventOpenIn event={row} />,
  },
]

function EventOpenIn({ event }: { event: HoneypotEvent }) {
  return (
    <OpenInMenu compact links={eventToolLinks(event, useShellConfig().links)} />
  )
}

function EventsPage() {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const { page, ...filters } = Route.useLoaderDeps()
  const request = usePageRequest(page)
  const counts = facetsQuery('events', filters)
  const facets = usePageQuery(counts)
  const rows = usePageQuery(request && eventsQuery({ ...filters, ...request }))
  // Keep the table visible during live refreshes, but discard deferred
  // rows as soon as the filter scope or page changes.
  const scope = hashKey([...counts.queryKey, page])
  const tapeColumns = useTapeColumns(columns, 'summary')
  const current = useMemo(() => ({ scope, rows }), [scope, rows])
  const deferred = useDeferredData(current)
  const live = deferred?.scope === scope ? deferred : undefined
  const [held, onReading] = useHeldWhileReading(live)
  const events = (held?.scope === scope ? held : live)?.rows
  const vocabulary = usePageQuery(
    facets && isBackendGap(facets) ? filterValuesQuery() : undefined,
  )
  const data = events && facets && { ...events, facets }
  // New events join the list as they arrive, a few seconds at a time; the
  // filter counts (a 30 s aggregate) follow at their own pace.
  const arrived = useLiveRefresh(3000, { staleOnly: true })

  return (
    <IndicatorContextBatch
      onReading={onReading}
      indicators={(data?.rows ?? []).map((row) => ({
        kind: 'ip',
        value: row.srcIp,
      }))}
    >
      <RecordList
        title="Event explorer"
        description="Every normalized honeypot event, newest first. Filter by source, sensor, service, or time window."
        actions={
          <>
            <Text type="supporting">
              <Pending>
                {data &&
                  `${formatNumber(data.total)} events${arrived ? ` · ${formatNumber(arrived)} arrived live` : ''}`}
              </Pending>
            </Text>
            <InvestigationsButton />
            <Button
              data-replay
              label="CSV"
              size="sm"
              variant="secondary"
              icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
              tooltip="Export matching events up to the configured row limit"
              isDisabled={exporting}
              onClick={async () => {
                setExporting(true)
                try {
                  const body = await downloadEvents(
                    apiHref('/api/export/events.csv', filters),
                  )
                  toast({ body })
                } catch {
                  toast({
                    type: 'error',
                    body: 'CSV export failed. Try again.',
                  })
                } finally {
                  setExporting(false)
                }
              }}
            />
            <Button
              data-replay
              label="JSON"
              size="sm"
              variant="secondary"
              icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
              tooltip="The loaded rows' full records"
              isDisabled={!data}
              onClick={() => data && downloadJson('events.json', data.rows)}
            />
          </>
        }
        // The filters re-render with the filter counts and the address, not
        // with every live refresh of the rows (#578).
        toolbar={<EventFilterBar facets={facets} vocabulary={vocabulary} />}
        rows={data?.rows}
        paging={data}
        columns={tapeColumns}
        getHref={(row) => entityHref('event', row.id)!}
        getId={(row) => row.id}
        emptyState={{
          title: 'No events match these filters',
          description: 'Remove a filter or widen the time window.',
        }}
      />
    </IndicatorContextBatch>
  )
}

/** The saved investigations, and which of them this view is. */
function InvestigationsButton() {
  const { page: _page, since, ...filters } = Route.useLoaderDeps()
  const range = isRange(since) ? since : DEFAULT_RANGE
  const list = useSyncExternalStore(
    subscribe,
    getInvestigations,
    getServerInvestigations,
  )
  const [isOpen, setOpen] = useHandedState('investigations open', false)
  const current = savedAs(list, filters, range)
  return (
    <>
      <Button
        data-replay
        label={current ? current.title : 'Investigations'}
        aria-label={
          current
            ? `Saved investigations, this view is ${current.title}`
            : undefined
        }
        size="sm"
        variant="secondary"
        icon={<Icon icon={BookmarkIcon} size="sm" />}
        tooltip="Save this view, or open a saved one"
        onClick={() => setOpen(true)}
      />
      <InvestigationsDialog
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        list={list}
        search={filters}
        range={range}
      />
    </>
  )
}

/** The explorer's filters and the active-filter tokens. */
const EventFilterBar = memo(function EventFilterBar({
  facets,
  vocabulary,
}: {
  facets: Facets | { gap: string } | undefined
  vocabulary: FilterValues | undefined
}) {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  // A new filter starts again at the first page.
  const setFilter = (patch: EventFilters) =>
    void navigate({
      search: (prev) => ({ ...prev, ...patch, page: undefined }),
    })
  const active = FILTER_KEYS.filter((key) => search[key] !== undefined)
  return (
    <VStack gap={3}>
      {facets && isBackendGap(facets) && vocabulary && (
        <Text type="supporting">
          Filter choices are global. Counts unavailable.
        </Text>
      )}
      <HStack gap={2} wrap="wrap" vAlign="center">
        {FILTERS.map((f) => (
          <FilterSelect
            key={f.key}
            label={f.label}
            isLabelHidden
            size="sm"
            width={f.width}
            placeholder={f.label}
            options={optionsOf(f.key, facets, vocabulary)}
            coverageHint={
              facets && !isBackendGap(facets)
                ? facetHint(facets.coverage?.[f.field])
                : undefined
            }
            allowCustom={f.key === 'ip' || f.key === 'port'}
            value={listParam(search[f.key])}
            onChange={(values) =>
              setFilter({
                [f.key]:
                  f.key === 'port' ? toNumericParam(values) : toParam(values),
              })
            }
          />
        ))}
      </HStack>
      {active.length > 0 && (
        <HStack gap={1.5} wrap="wrap" vAlign="center">
          {active.map((key) => (
            <Token
              key={key}
              size="sm"
              color="blue"
              label={filterChip(key, search[key])}
              onRemove={() => setFilter({ [key]: undefined })}
            />
          ))}
          <Button
            label="Clear all"
            size="sm"
            variant="ghost"
            onClick={() => void navigate({ search: {} })}
          />
        </HStack>
      )}
    </VStack>
  )
})
