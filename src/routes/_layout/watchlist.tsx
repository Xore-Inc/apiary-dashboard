import { pageSsr } from '#/lib/pageSsr'
import { orPending } from '#/lib/pending'
import { useSyncExternalStore } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Link } from '@astryxdesign/core/Link'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute } from '@tanstack/react-router'
import { RecordList } from '#/components/RecordList'
import { RunUpdates } from '#/components/RunUpdates'
import type { WatchlistSearch } from '#/components/RunUpdates'
import { formatDateTime } from '#/lib/format'
import { watchlistTabs } from '#/lib/navFamilies'
import { pageParam } from '#/lib/paging'
import { getPins, getServerPins, subscribe, unpin } from '#/lib/watchlist'
import type { Pin } from '#/lib/watchlist'

// Pins live in this browser: the server renders the list's skeleton.
export const Route = createFileRoute('/_layout/watchlist')({
  ssr: pageSsr,
  // The Updates tab (#728): which subscription, only the unread, which page.
  validateSearch: (search: Record<string, unknown>): WatchlistSearch => ({
    view: search.view === 'updates' ? 'updates' : undefined,
    subscription:
      typeof search.subscription === 'string' &&
      /^sub_[0-9a-f]{32}$/.test(search.subscription)
        ? search.subscription
        : undefined,
    unread:
      search.unread === true || search.unread === 'true' ? true : undefined,
    page: pageParam(search.page),
  }),
  staticData: { viewTabs: watchlistTabs },
  component: WatchlistPage,
  pendingComponent: () => <WatchlistList pins={undefined} />,
})

type Row = Pin & Record<string, unknown>

const columns: TableColumn<Row>[] = [
  {
    key: 'title',
    header: 'Entity',
    width: proportional(3),
    renderCell: (row) => <Link href={row.href}>{row.title}</Link>,
  },
  {
    key: 'kind',
    header: 'Kind',
    width: pixel(200),
    renderCell: (row) => <Token size="sm" label={row.kind} />,
  },
  {
    key: 'pinnedAt',
    header: 'Pinned',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.pinnedAt)}</Text>
    ),
  },
  {
    key: 'href',
    header: '',
    width: pixel(96),
    renderCell: (row) => (
      <Button
        label="Unpin"
        size="sm"
        variant="ghost"
        onClick={() => unpin(row.href)}
      />
    ),
  },
]

function WatchlistPage() {
  const search = Route.useSearch()
  return search.view === 'updates' ? <RunUpdates search={search} /> : <Pins />
}

/** Entities pinned from their pages, newest first. Kept in this browser. */
function Pins() {
  return (
    <WatchlistList
      pins={orPending(useSyncExternalStore(subscribe, getPins, getServerPins))}
    />
  )
}

function WatchlistList({ pins }: { pins: Row[] | undefined }) {
  return (
    <RecordList
      title="Watchlist"
      description="Entities you pinned with the bookmark button on their page. Pins are kept in this browser and follow nothing."
      rows={pins}
      columns={columns}
      getId={(row) => row.href}
      getHref={(row) => row.href}
      emptyState={{
        title: 'Nothing pinned yet',
        description:
          'Open any source, session, payload, campaign or indicator and use the bookmark button in its header.',
      }}
    />
  )
}
