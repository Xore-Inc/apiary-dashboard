import { pageSsr } from '#/lib/pageSsr'
import { useEffect } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { Icon } from '@astryxdesign/core/Icon'
import { VStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { CountTable, Panel, StatTile } from '#/components/DashboardBlocks'
import { RecordList } from '#/components/RecordList'
import { RepToken } from '#/components/Reputation'
import { WorldMap } from '#/components/WorldMap'
import type { PageRequest, SourceRow } from '#/data/types'
import { apiHref } from '#/lib/apiHref'
import { ensure, usePageQuery } from '#/lib/query'
import { sourcesPageQuery } from '#/data/resources'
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
  // The backend filters, totals and pages the list (#578).
  loader: async ({ deps, context }) =>
    ensure(
      context,
      sourcesPageQuery(pageArgs(await pageRequest(context, deps.page), deps)),
    ),
  component: SourcesPage,
  pendingComponent: SourcesPage,
})

// Every cell is the backend's text (#578): the page only lays it out.
const columns: RoomyColumn<SourceRow>[] = [
  {
    key: 'ip',
    header: 'Source IP',
    width: pixel(152),
    deskWidth: 216,
    renderCell: (row) => <Text weight="semibold">{row.ip}</Text>,
  },
  {
    key: 'country',
    header: 'Country',
    width: pixel(88),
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
    width: pixel(80),
    deskWidth: 104,
    align: 'end',
    renderCell: (row) => row.events_display,
  },
  {
    key: 'logins',
    header: 'Logins',
    width: pixel(72),
    deskWidth: 96,
    align: 'end',
    renderCell: (row) => row.logins_display,
  },
  {
    key: 'sessions',
    header: 'Sessions',
    width: pixel(88),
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
    deskWidth: 152,
    renderCell: (row) => <Text type="supporting">{row.last_display}</Text>,
  },
]

/** Where attacks come from, then every source as one scannable row that
 * opens its page. */
function SourcesPage() {
  const deps = Route.useLoaderDeps()
  const navigate = useNavigate({ from: Route.fullPath })
  const request = usePageRequest(deps.page)
  const data = usePageQuery(
    request && sourcesPageQuery(pageArgs(request, deps)),
  )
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
  const stats = data?.stats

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
        <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
          <Panel
            title="Attack origins"
            action={
              <Text type="supporting">Click a country to see its events</Text>
            }
          >
            <WorldMap points={data?.map_points ?? []} />
          </Panel>
          <VStack gap={4}>
            <Grid columns={{ minWidth: 150, repeat: 'fit' }} gap={3}>
              <StatTile label="Unique source IPs" value={stats?.unique} />
              <StatTile label="Countries" value={stats?.countries} />
              <StatTile label="Sessions" value={stats?.sessions} />
              <StatTile
                label="Login attempts"
                value={stats?.logins}
                href="/events?kind=login"
              />
            </Grid>
            {data?.listed_note && (
              <Text type="supporting">{data.listed_note}</Text>
            )}
            <Panel title="By country">
              <CountTable
                header="Country"
                countHeader="Events"
                rows={data?.by_country.map((c) => ({
                  id: c.country,
                  label: c.country,
                  count: c.events,
                }))}
                linkTo={(country) =>
                  data?.by_country.find((c) => c.country === country)?.href ??
                  ''
                }
              />
            </Panel>
          </VStack>
        </Grid>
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
