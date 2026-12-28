// The runs of other samples that share exact evidence with the shown run
// (apiary-dashboard#732, APIARY#4704). Read only when it is opened; the
// backend finds, ranks, pages and words everything (GET
// /api/v1/workbench/runs/{id}/related), over the runs the caller may open.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Link } from '@astryxdesign/core/Link'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import {
  Table,
  pixel,
  proportional,
  useTableRowExpansion,
} from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { relatedRunsQuery } from '#/data/resources'
import type { RelatedRunRow } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { browserTimeZone } from '#/lib/browserZone'
import { keepWithin } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'

const TITLE = 'Related runs of other samples'

type Evidence = RelatedRunRow['evidence'][number]

const EVIDENCE: TableColumn<Evidence>[] = [
  { key: 'label', header: 'In common', width: proportional(1) },
  {
    key: 'value',
    header: 'Value',
    width: proportional(3),
    renderCell: (row) => <Text type="code">{row.value}</Text>,
  },
  { key: 'here', header: 'In this run', width: proportional(1) },
  { key: 'there', header: 'In the other run', width: proportional(1) },
]

function Why({ row }: { row: RelatedRunRow }) {
  return (
    <VStack gap={2}>
      <Table
        data={row.evidence}
        columns={EVIDENCE}
        idKey="id"
        density="compact"
        aria-label={`What ${row.name} shares with this run`}
      />
      {row.evidence_note && <Text type="supporting">{row.evidence_note}</Text>}
      {row.differs.map((part) => (
        <Text key={part.kind}>{part.text}</Text>
      ))}
      {row.not_recorded.map((text) => (
        <Text key={text}>{text}</Text>
      ))}
      <Text>{row.setup.text}</Text>
      {!row.setup.comparable && (
        <Text type="supporting">
          This run: {row.setup.here}. The other run: {row.setup.there}.
        </Text>
      )}
    </VStack>
  )
}

const COLUMNS: TableColumn<RelatedRunRow>[] = [
  {
    key: 'name',
    header: 'Sample',
    width: proportional(2),
    renderCell: (row) => (
      <VStack gap={0}>
        <Link href={row.href}>{row.name}</Link>
        <Text type="code">{row.sha256}</Text>
      </VStack>
    ),
  },
  {
    key: 'reason',
    header: 'Why it is here',
    width: proportional(2),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{row.reason}</Text>
        <Text type="supporting">{row.shared_text}</Text>
      </VStack>
    ),
  },
  {
    key: 'started',
    header: 'Run',
    width: pixel(208),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{row.started}</Text>
        <Text type="supporting">{row.runs_text}</Text>
      </VStack>
    ),
  },
]

/** An administrator's read, like the run's records. */
export function RunRelated({ runId }: { runId: string }) {
  const isAdmin = useIsAdmin()
  const [isOpen, setIsOpen] = useState(false)
  if (!isAdmin) return null
  return (
    <Collapsible trigger={TITLE} isOpen={isOpen} onOpenChange={setIsOpen}>
      {isOpen && <RelatedRegion key={runId} runId={runId} />}
    </Collapsible>
  )
}

function RelatedRegion({ runId }: { runId: string }) {
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const { data, error, refetch, isPlaceholderData } = useQuery(
    keepWithin(1, relatedRunsQuery(runId, page, browserTimeZone())),
  )
  const expansion = useTableRowExpansion<RelatedRunRow>({
    expandedKeys: expanded,
    onToggle: (key) =>
      setExpanded((prev) => {
        const next = new Set(prev)
        if (!next.delete(key)) next.add(key)
        return next
      }),
    getRowKey: (row) => row.id,
    getIsItemExpandable: () => true,
    renderExpanded: (row) => <Why row={row} />,
  })
  if (error)
    return (
      <Banner
        status="error"
        title="The related runs did not load"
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
    <VStack
      gap={3}
      data-related-runs
      aria-busy={isPlaceholderData || undefined}
    >
      {data.notice ? (
        <Banner status="info" title={data.notice} />
      ) : (
        <>
          <Text>{data.compared.text}</Text>
          <Text type="supporting">{data.basis}</Text>
          {data.rows.length === 0 ? (
            <Text>{data.empty_text}</Text>
          ) : (
            <Table
              data={data.rows}
              columns={COLUMNS}
              idKey="id"
              aria-label={TITLE}
              plugins={{ expansion }}
            />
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
          <Collapsible trigger="What was compared" defaultIsOpen={false}>
            <VStack gap={1}>
              {data.recorded.map((part) => (
                <Text key={part.kind}>
                  {part.label}: {part.text}
                </Text>
              ))}
              {data.not_counted.map((part) => (
                <Text key={`${part.kind} ${part.value}`} type="supporting">
                  {part.value}: {part.text}
                </Text>
              ))}
            </VStack>
          </Collapsible>
        </>
      )}
    </VStack>
  )
}
