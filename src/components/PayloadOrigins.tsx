// Where a captured file came from, and what its runs left behind
// (apiary-dashboard#664, APIARY#4663). One hop in each direction, one backend
// read each: GET /api/v1/payloads/{hash}/derivations finds, orders and pages
// the links. Nothing here opens an archive or starts a run.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Panel } from '#/components/DashboardBlocks'
import { EntityLink } from '#/components/EntityLink'
import { ForwardPager } from '#/components/ForwardPager'
import type {
  DerivationDirection,
  DerivationRowWire,
} from '#/data/contracts/evidence'
import { derivationsQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { formatBytes, formatDateTime } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { keepWithin } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'

/** Where each direction's page is kept in the address. */
export type OriginsSearch = { parents?: string; children?: string }

const OPERATIONS: Record<string, string> = {
  dropped: 'Dropped',
  extracted: 'Extracted',
  downloaded: 'Downloaded in the browser',
  written: 'Written during the run',
}
const RUN_KINDS: Record<string, { label: string; report: string }> = {
  cape: { label: 'CAPE', report: '/reports/cape/' },
  sandbox: { label: 'Sandbox', report: '/reports/sandbox/' },
}

function RunCell({ row, sample }: { row: Row; sample: string | null }) {
  const kind = RUN_KINDS[row.kind] as (typeof RUN_KINDS)[string] | undefined
  return (
    <VStack gap={0}>
      {kind ? (
        <Link href={kind.report + encodeURIComponent(row.run)}>
          {`${kind.label} report`}
        </Link>
      ) : (
        <Text>{row.kind}</Text>
      )}
      {row.run_id && sample && (
        <Link
          href={`/payloads/${encodeURIComponent(sample)}/runs?run=${encodeURIComponent(row.run_id)}`}
        >
          Analysis run
        </Link>
      )}
      <Text type="supporting">
        {row.analyzer_version
          ? `Version ${row.analyzer_version}`
          : 'Version not recorded'}
      </Text>
    </VStack>
  )
}

type Row = DerivationRowWire

const evidence: TableColumn<Row>[] = [
  {
    key: 'operation',
    header: 'How it was recorded',
    width: proportional(2, { minWidth: 220 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{OPERATIONS[row.operation] ?? row.operation}</Text>
        {(row.path || row.name) && (
          <Text type="code" wordBreak="break-all">
            {row.path || row.name}
          </Text>
        )}
        <Text type="supporting" wordBreak="break-all">
          {row.pid !== null
            ? `Process ${row.pid}`
            : row.process
              ? `Process ${row.process}`
              : 'No process recorded'}
        </Text>
        {row.reported_by === 'guest' && (
          <Token size="sm" label="Reported by the guest" />
        )}
      </VStack>
    ),
  },
  {
    key: 'size',
    header: 'Size',
    width: pixel(104),
    align: 'end',
    renderCell: (row) => (
      <Text type="supporting">
        {row.size === null ? 'Not recorded' : formatBytes(row.size)}
      </Text>
    ),
  },
  {
    key: 'at',
    header: 'Run recorded',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.at)}</Text>
    ),
  },
]

const parentColumns: TableColumn<Row>[] = [
  {
    key: 'sha256',
    header: 'Sample that ran',
    width: proportional(2, { minWidth: 220 }),
    renderCell: (row) =>
      row.sha256 ? (
        <EntityLink kind="payload" id={row.sha256} />
      ) : (
        <Text>No file: the run opened a web address</Text>
      ),
  },
  {
    key: 'run',
    header: 'Run',
    width: pixel(168),
    renderCell: (row) => <RunCell row={row} sample={row.sha256} />,
  },
  ...evidence,
]

const childColumns = (hash: string): TableColumn<Row>[] => [
  {
    key: 'sha256',
    header: 'File',
    width: proportional(2, { minWidth: 220 }),
    renderCell: (row) => (
      <VStack gap={1}>
        <EntityLink kind="payload" id={row.sha256 ?? ''} />
        {row.same_as_parent && (
          <Token size="sm" label="Same content as this sample" />
        )}
      </VStack>
    ),
  },
  {
    key: 'run',
    header: 'Run',
    width: pixel(168),
    renderCell: (row) => <RunCell row={row} sample={hash} />,
  },
  ...evidence,
]

/** The same file name twice is two rows, as is one file from two processes. */
const rowKey = (row: Row) =>
  [
    row.evidence,
    row.sha256,
    row.operation,
    row.path,
    row.name,
    row.pid,
    row.process,
  ].join('\n')

const TEXT: Record<
  DerivationDirection,
  { title: string; of: string; empty: string }
> = {
  parents: {
    title: 'Produced by',
    of: 'runs that produced this file',
    empty: 'No recorded run produced exactly this file.',
  },
  children: {
    title: 'Produced files',
    of: 'files produced by this sample',
    empty: 'No run of this sample recorded a produced file with its checksum.',
  },
}

function useDirection(
  hash: string,
  direction: DerivationDirection,
  search: OriginsSearch,
  enabled: boolean,
) {
  const { data, error, refetch, isPlaceholderData } = useQuery({
    ...keepWithin(
      2,
      derivationsQuery(hash, direction, search[direction] ?? ''),
    ),
    enabled,
  })
  return {
    data: orPending(data),
    error: orPending(error),
    refetch,
    isPlaceholderData,
  }
}

/** Both directions, one read each. Administrators only, like a run's own
 * files: for anyone else nothing is asked. */
export function usePayloadOriginsPage(hash: string, search: OriginsSearch) {
  const isAdmin = useIsAdmin()
  return {
    isAdmin,
    parents: useDirection(hash, 'parents', search, isAdmin),
    children: useDirection(hash, 'children', search, isAdmin),
  }
}
type OriginsPage = ReturnType<typeof usePayloadOriginsPage>

function Direction({
  hash,
  direction,
  search,
  page: { data, error, refetch, isPlaceholderData },
}: {
  hash: string
  direction: DerivationDirection
  search: OriginsSearch
  page: OriginsPage[DerivationDirection]
}) {
  const after = search[direction]
  const text = TEXT[direction]
  // The other direction stays on its own page.
  const at = (cursor?: string) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({
      ...search,
      [direction]: cursor,
    }))
      if (value) params.set(key, value)
    const query = params.toString()
    return `/payloads/${encodeURIComponent(hash)}/origins${query ? `?${query}` : ''}`
  }
  return (
    <Panel title={text.title}>
      <VStack gap={3} aria-busy={(!data && !error) || isPlaceholderData}>
        {error ? (
          <Banner
            status="error"
            title={`“${text.title}” did not load`}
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
        ) : !data ? (
          <Skeleton height={160} />
        ) : data.sha256 === null ? (
          <Text>
            This capture is known only by its MD5. Files are matched by SHA-256,
            so its origin cannot be looked up.
          </Text>
        ) : (
          <>
            {data.truncated && (
              <Banner
                status="warning"
                title="Not every run was read"
                description="More runs match than one lookup reads. Only the newest are listed."
              />
            )}
            {data.rows.length === 0 ? (
              <Text>{text.empty}</Text>
            ) : (
              <Table
                data={data.rows}
                columns={
                  direction === 'parents' ? parentColumns : childColumns(hash)
                }
                idKey={rowKey}
                density="compact"
                verticalAlign="top"
                aria-label={text.title}
              />
            )}
          </>
        )}
        <ForwardPager
          of={text.of}
          first={after ? at() : undefined}
          next={!error && data?.next ? at(data.next) : undefined}
        />
      </VStack>
    </Panel>
  )
}

/** The overview of a file that was never captured: which recorded runs made it,
 * under what name and with what size. One read. */
export function PayloadProducedBy({ hash }: { hash: string }) {
  const isAdmin = useIsAdmin()
  const page = useDirection(hash, 'parents', {}, isAdmin)
  if (!isAdmin) return null
  return (
    <VStack gap={3}>
      <Banner
        status="info"
        title="Never captured"
        description="This file was not captured itself, so there is nothing to analyse or download. It is known because a recorded run produced it; the runs are listed here. A checksum marked “Reported by the guest” was taken inside the machine the sample ran on, so the sample could have falsified it."
      />
      <Direction hash={hash} direction="parents" search={{}} page={page} />
    </VStack>
  )
}

export function PayloadOrigins({
  hash,
  search,
  page,
}: {
  hash: string
  search: OriginsSearch
  page: OriginsPage
}) {
  if (!page.isAdmin)
    return (
      <EmptyState
        title="For administrators"
        description="Which runs produced a file, and which files a sample produced, is shown to administrators only."
      />
    )
  return (
    <VStack gap={4}>
      <Text type="supporting">
        Files are linked by the SHA-256 of their whole content, never by name. A
        checksum marked “Reported by the guest” was taken inside the machine the
        sample ran on, so the sample could have falsified it. One without the
        mark was taken by the analysis host from the file itself. Older runs
        recorded no checksums for the files they wrote, nor does a file over the
        size limit or, on Windows, one that is not a program, so those are
        missing here. Content a run received from the web is not counted as a
        produced file. A link says that the run left the file behind, not that
        the sample itself wrote it.
      </Text>
      <Direction
        hash={hash}
        direction="parents"
        search={search}
        page={page.parents}
      />
      <Direction
        hash={hash}
        direction="children"
        search={search}
        page={page.children}
      />
    </VStack>
  )
}
