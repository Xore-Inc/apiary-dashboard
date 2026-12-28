import { pageSsr } from '#/lib/pageSsr'
import { useEffect } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { RecordList } from '#/components/RecordList'
import { RepToken } from '#/components/Reputation'
import { SourcesSummary } from '#/components/SourcesSummary'
import type { PageRequest, SourceRow } from '#/data/types'
import { apiHref } from '#/lib/apiHref'
import { orPending } from '#/lib/pending'
import { ensure, keepWithin, startQuery } from '#/lib/query'
import { sourcesGeographyQuery, sourcesPageQuery } from '#/data/resources'
import { pageParam, pageRequest, usePageRequest } from '#/lib/paging'
import { textParam } from '#/lib/searchParams'
import { browserTimeZone } from '#/lib/browserZone'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
import { useQueryDraft } from '#/lib/useQueryDraft'
import type { RoomyColumn } from '#/lib/columns'

type SourcesSearch = { q?: string; page?: number }

/** What the page asks the backend for: the operator's filter and the page,
 * at their page size. */
const pageArgs = (request: Required<PageRequest>, search: SourcesSearch) => ({
  q: search.q,
  page: search.page ?? 1,
  size: request.limit,
  tz: browserTimeZone(),
})

export const Route = createFileRoute('/_layout/ips')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): SourcesSearch => ({
    q: textParam(search.q),
    page: pageParam(search.page),
  }),
  loaderDeps: ({ search }) => ({ q: search.q, page: search.page }),
  // The backend filters, totals and pages the list (#578). The map does not
  // follow the filter or the page, so it is read apart (#715) and asked again
  // only once its answer is old. A new filter or page does not wait here: the
  // router would show a second copy of the page meanwhile, with a new map.
  loader: async ({ cause, deps, context }) => {
    startQuery(context, sourcesGeographyQuery(browserTimeZone()))
    const list = sourcesPageQuery(
      pageArgs(await pageRequest(context, deps.page), deps),
    )
    if (cause === 'stay') startQuery(context, list)
    else await ensure(context, list)
  },
  component: SourcesPage,
  pendingComponent: SourcesPage,
})

// Every cell is the backend's text (#578): the page only lays it out.
const columns: RoomyColumn<SourceRow>[] = [
  {
    key: 'ip',
    header: 'Source IP',
    width: pixel(152),
    deskWidth: 184,
    renderCell: (row) => <Text weight="semibold">{row.ip}</Text>,
  },
  {
    key: 'country',
    header: 'Country',
    width: pixel(80),
    renderCell: (row) => <Token size="sm" color="blue" label={row.country} />,
  },
  {
    key: 'org',
    header: 'Provider',
    width: proportional(2),
    // The address and the dates beside it are whole at a desk, so this
    // column is the one that gives way: a long name takes up to three lines
    // (the longest seen, 65 characters, needs them).
    renderCell: (row) => (
      <Text maxLines={3} textWrap="wrap">
        {row.org}
      </Text>
    ),
  },
  {
    key: 'events',
    header: 'Events',
    width: pixel(96),
    deskWidth: 96,
    align: 'end',
    renderCell: (row) => row.events_display,
  },
  {
    key: 'logins',
    header: 'Logins',
    width: pixel(96),
    deskWidth: 96,
    align: 'end',
    renderCell: (row) => row.logins_display,
  },
  {
    key: 'sessions',
    header: 'Sessions',
    width: pixel(96),
    deskWidth: 96,
    align: 'end',
    renderCell: (row) => row.sessions_display,
  },
  {
    key: 'sensors',
    header: 'Sensors',
    width: pixel(80),
    align: 'end',
    renderCell: (row) => row.sensors_display,
  },
  {
    key: 'rep',
    header: 'Rep',
    width: pixel(132),
    renderCell: (row) => <RepToken rep={row.rep ?? undefined} />,
  },
  {
    key: 'last',
    header: 'Last seen',
    width: pixel(104),
    deskWidth: 128,
    renderCell: (row) => <Text type="supporting">{row.last_display}</Text>,
  },
]

/** Where attacks come from, then every source as one scannable row that
 * opens its page. */
function SourcesPage() {
  const deps = Route.useLoaderDeps()
  const navigate = useNavigate({ from: Route.fullPath })
  const request = usePageRequest(deps.page)
  // The totals cover every source, so the last ones stay while a filter or a
  // page loads; the rows never show under a filter they were not read for.
  const { data: answer, isPlaceholderData } = useQuery({
    ...keepWithin(
      0,
      sourcesPageQuery(pageArgs(request ?? { limit: 0, offset: 0 }, deps)),
    ),
    enabled: request !== undefined,
    // A list that cannot be read is the page's error, as from the loader.
    throwOnError: (_, query) => query.state.data === undefined,
  })
  const shown = orPending(answer)
  const data = isPlaceholderData ? undefined : shown
  // The filter lives in the address; typing settles before the page asks again.
  const [filter, setFilter, onSubmit, field] = useQueryDraft(deps.q)
  const settled = useDebouncedValue(filter.trim(), 300)
  useEffect(() => {
    // A settled value that is no longer what the box shows is a pending edit
    // that a navigation replaced: it must not undo the navigation (#687).
    if (settled !== filter.trim() || settled === (deps.q ?? '')) return
    onSubmit(settled)
    void navigate({
      search: (prev) => ({ ...prev, q: settled || undefined, page: undefined }),
      replace: true,
    })
  }, [settled, filter, deps.q, navigate])

  return (
    <RecordList
      title="Attack sources"
      description="Every source address the sensors observed, with event volume, location, and activity window."
      actions={
        <Button
          data-replay
          label="CSV"
          size="sm"
          variant="secondary"
          icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
          href={apiHref('/api/export/ips.csv', { q: deps.q })}
        />
      }
      summary={
        <SourcesSummary
          stats={shown?.stats}
          note={shown?.listed_note}
          geography={sourcesGeographyQuery(browserTimeZone())}
        />
      }
      toolbar={
        <TextInput
          ref={field}
          label="Filter sources"
          isLabelHidden
          size="sm"
          width={320}
          placeholder="Filter by IP, provider, or country code"
          value={filter}
          onChange={setFilter}
        />
      }
      rows={data?.rows}
      paging={data && { total: data.total, offset: data.offset }}
      columns={columns}
      getId={(row) => row.ip}
      getHref={(row) => row.href}
      emptyState={{
        title: deps.q ? 'No sources match' : 'No sources yet',
        description: data?.empty_text ?? '',
      }}
    />
  )
}
