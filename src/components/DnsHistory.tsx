// What the runs recorded about one DNS name (APIARY#4734). Read only when it
// is opened; the backend chooses the runs the caller may open, groups, counts,
// pages and words everything (GET /api/v1/dns/history).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Link } from '@astryxdesign/core/Link'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { dnsHistoryQuery } from '#/data/resources'
import type { DnsHistoryRow } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { browserTimeZone } from '#/lib/browserZone'
import { keepWithin } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'

const TITLE = 'DNS records in the runs'

const COLUMNS: TableColumn<DnsHistoryRow>[] = [
  // As recorded: the name asked for, or an alias that points at it.
  {
    key: 'name',
    header: 'Name',
    width: proportional(2, { minWidth: 140 }),
    renderCell: (row) => <Text type="code">{row.name}</Text>,
  },
  {
    key: 'type',
    header: 'Type',
    width: pixel(72),
    renderCell: (row) => <Text type="code">{row.type || '—'}</Text>,
  },
  {
    key: 'data',
    header: 'Answer',
    width: proportional(2, { minWidth: 140 }),
    renderCell: (row) =>
      row.data_href ? (
        <Link href={row.data_href}>{row.data}</Link>
      ) : (
        <Text type="code">{row.data || '—'}</Text>
      ),
  },
  {
    key: 'origin',
    header: 'Origin',
    width: pixel(176),
    renderCell: (row) => (
      <Token
        size="sm"
        color={row.origin === 'recorded' ? 'blue' : 'gray'}
        label={row.origin_label}
      />
    ),
  },
  {
    key: 'first_seen',
    header: 'First seen',
    width: proportional(1, { minWidth: 96 }),
  },
  {
    key: 'last_seen',
    header: 'Last seen',
    width: proportional(1, { minWidth: 96 }),
  },
  {
    key: 'records_text',
    header: 'Records',
    width: pixel(104),
    renderCell: (row) => <Link href={row.run_href}>{row.records_text}</Link>,
  },
]

/** An administrator's read, like the run's records. */
export function DnsHistory({
  name,
  defaultOpen = false,
}: {
  name: string
  /** Open from the start: the records are all the page has about the name. */
  defaultOpen?: boolean
}) {
  const isAdmin = useIsAdmin()
  // The reader's own choice, once made, wins over the page's.
  const [chosen, setChosen] = useState<boolean | null>(null)
  const isOpen = chosen ?? defaultOpen
  if (!isAdmin) return null
  return (
    <Collapsible trigger={TITLE} isOpen={isOpen} onOpenChange={setChosen}>
      {isOpen && <HistoryRegion key={name} name={name} />}
    </Collapsible>
  )
}

function HistoryRegion({ name }: { name: string }) {
  const [page, setPage] = useState(1)
  const { data, error, refetch, isPlaceholderData } = useQuery(
    keepWithin(1, dnsHistoryQuery(name, page, browserTimeZone())),
  )
  if (error)
    return (
      <Banner
        status="error"
        title="The DNS records did not load"
        description={describeError(error)}
        endContent={
          <Button
            label="Try again"
            size="sm"
            variant="secondary"
            onClick={() => void refetch()}
          />
        }
      />
    )
  if (!data)
    return (
      <VStack gap={2} aria-busy>
        <Skeleton height={24} width={360} />
        <Skeleton height={160} />
      </VStack>
    )
  return (
    <VStack gap={3} aria-busy={isPlaceholderData || undefined}>
      <Text type="supporting">{data.basis}</Text>
      {data.rows.length === 0 ? (
        <Text>{data.empty_text}</Text>
      ) : (
        // An Astryx table bleeds to the edges of the nearest container: without
        // one of its own it lies over the block below.
        <Card variant="transparent" padding={0}>
          <Table
            data={data.rows}
            columns={COLUMNS}
            idKey="id"
            density="compact"
            aria-label={TITLE}
          />
        </Card>
      )}
      {data.pager.pages > 1 && (
        <Pagination
          page={page}
          onChange={setPage}
          totalItems={data.pager.total}
          pageSize={data.pager.size}
          variant="count"
        />
      )}
    </VStack>
  )
}
