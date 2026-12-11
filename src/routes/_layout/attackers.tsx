import { pageSsr } from '#/lib/pageSsr'
import { Pending } from '#/components/Pending'
import { HStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute } from '@tanstack/react-router'
import { RecordList } from '#/components/RecordList'
import type { AttackerRow } from '#/data/types'
import { entityHref } from '#/lib/entities'
import { ensure, usePageQuery } from '#/lib/query'
import { attackersPageQuery } from '#/data/resources'
import { pageParam, pageRequest, usePageRequest } from '#/lib/paging'
import { browserTimeZone } from '#/lib/browserZone'
import type { PageRequest } from '#/data/types'

/** What the page asks the backend for: its page, at the operator's page size. */
const pageArgs = (
  request: Required<PageRequest>,
  page: number | undefined,
) => ({ page: page ?? 1, size: request.limit, tz: browserTimeZone() })

export const Route = createFileRoute('/_layout/attackers')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): { page?: number } => ({
    page: pageParam(search.page),
  }),
  loaderDeps: ({ search }) => ({ page: search.page }),
  // One page at a time: the store holds tens of thousands of identities.
  loader: async ({ deps, context }) =>
    ensure(
      context,
      attackersPageQuery(
        pageArgs(await pageRequest(context, deps.page), deps.page),
      ),
    ),
  component: AttackersPage,
  pendingComponent: AttackersPage,
})

// Every cell is the backend's text (#578): the page only lays it out.
const columns: TableColumn<AttackerRow>[] = [
  {
    key: 'id',
    header: 'Entity',
    width: pixel(112),
    renderCell: (row) => (
      <Text type="code" hasTruncateTooltip>
        {row.id_short}
      </Text>
    ),
  },
  {
    key: 'ip_count',
    header: 'IPs',
    width: pixel(56),
    align: 'end',
    renderCell: (row) => row.ip_count_display,
  },
  {
    key: 'events',
    header: 'Events',
    width: pixel(80),
    align: 'end',
    renderCell: (row) => row.events_display,
  },
  {
    key: 'sensors',
    header: 'Sensors',
    width: proportional(3),
    renderCell: (row) => (
      <HStack gap={1} vAlign="center">
        {row.sensors_shown.map((sensor) => (
          <Token key={sensor} label={sensor} size="sm" />
        ))}
        {row.sensors_more && <Text type="supporting">{row.sensors_more}</Text>}
      </HStack>
    ),
  },
  {
    key: 'last',
    header: 'Last',
    width: pixel(96),
    renderCell: (row) => <Text type="supporting">{row.last_display}</Text>,
  },
  {
    key: 'verdict',
    header: 'Flags',
    width: pixel(152),
    renderCell: (row) => (
      <HStack gap={1}>
        {row.verdict && <Token label="verdict" size="sm" color="purple" />}
        {row.scan && <Token label={row.scan} size="sm" color="orange" />}
      </HStack>
    ),
  },
]

function AttackersPage() {
  const deps = Route.useLoaderDeps()
  const request = usePageRequest(deps.page)
  const data = usePageQuery(
    request && attackersPageQuery(pageArgs(request, deps.page)),
  )
  return (
    <RecordList
      title="Attacker identities"
      description="Durable entities merged across IP churn by shared fingerprint, payload, and credential signals."
      actions={
        <>
          <Text type="supporting">
            <Pending>{data?.total_text}</Pending>
          </Text>
          <Pending>
            {data && <Token label={data.merged_text} size="sm" />}
          </Pending>
        </>
      }
      summary={
        data?.capped_text ? (
          <Text type="supporting">{data.capped_text}</Text>
        ) : undefined
      }
      rows={data?.rows}
      paging={data && { total: data.pageable, offset: data.offset }}
      columns={columns}
      getId={(row) => row.id}
      getHref={(row) => entityHref('identity', row.id)!}
      emptyState={{
        title: 'No attacker entities yet',
        description:
          'IPs sharing two or more strong signals merge into durable entities as traffic accumulates.',
      }}
    />
  )
}
