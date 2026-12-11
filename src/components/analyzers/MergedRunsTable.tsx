import { Banner } from '@astryxdesign/core/Banner'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { ActionLink } from '../ActionLink'
import { EntityLink } from '../EntityLink'
import { SkeletonTable } from '../SkeletonTable'
import { RunStateToken } from './RunStateToken'
import type { RunState } from '#/data/runState'
import type { AnalysisRunRow, AnalysisRunsPage } from '#/data/types'

/** What the operator changes: a filter, or the page. */
export type RunListChange = { path?: string; status?: string; page?: number }

/** Every column the backend's rows can fill; `columns` in its answer says
 * which of the optional ones this list shows. */
function columnsOf(
  page: AnalysisRunsPage | undefined,
): TableColumn<AnalysisRunRow>[] {
  return [
    {
      key: 'path',
      header: 'Path',
      width: pixel(168),
      renderCell: (row) => row.path_label,
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(136),
      // The backend sends the state as the page shows it: a known word or
      // `unknown (<word>)`.
      renderCell: (row) => <RunStateToken state={row.status as RunState} />,
    },
    {
      key: 'at',
      header: 'Time',
      width: pixel(168),
      renderCell: (row) => (
        <span title={row.at_title}>
          <Text type="supporting">{row.at_display}</Text>
        </span>
      ),
    },
    ...(page?.columns.started_by
      ? [
          {
            key: 'started_by',
            header: 'Started by',
            width: pixel(128),
            renderCell: (row: AnalysisRunRow) => (
              <Text>{row.started_by_display}</Text>
            ),
          },
        ]
      : []),
    ...(page?.columns.payload !== false
      ? [
          {
            key: 'hash',
            header: 'Payload',
            width: pixel(144),
            renderCell: (row: AnalysisRunRow) => (
              <EntityLink kind="payload" id={row.hash}>
                <Text type="code">{row.hash_display}</Text>
              </EntityLink>
            ),
          },
        ]
      : []),
    {
      key: 'model',
      header: 'Model',
      width: proportional(1),
      renderCell: (row) =>
        row.model ? <Text type="code">{row.model_display}</Text> : '—',
    },
    {
      key: 'summary',
      header: 'Summary',
      width: proportional(3),
      renderCell: (row) => <Text type="supporting">{row.summary_display}</Text>,
    },
    {
      key: 'result',
      header: 'Result',
      width: pixel(112),
      renderCell: (row) =>
        row.result_href ? (
          <ActionLink href={row.result_href} label={row.result_label ?? ''}>
            Open result
          </ActionLink>
        ) : (
          '—'
        ),
    },
  ]
}

/** One page of the merged analysis runs, as the backend lists, filters,
 * counts and formats them (#578): the filters, the rows and the pager. Each
 * part draws its own skeleton while the page loads, and while another page
 * or filter loads the current rows stay (marked busy) until it answers. */
export function MergedRunsTable({
  page,
  busy = false,
  label,
  onChange,
}: {
  page: AnalysisRunsPage | undefined
  busy?: boolean
  label: string
  onChange: (change: RunListChange) => void
}) {
  const columns = columnsOf(page)
  return (
    <VStack gap={3}>
      {page?.capped_notice && (
        <Banner
          status="info"
          title="Older runs are not listed"
          description={page.capped_notice}
        />
      )}
      <HStack gap={2} wrap="wrap" vAlign="center">
        {page ? (
          <>
            {page.options.show_path_filter && (
              <Selector
                label="Path"
                isLabelHidden
                size="sm"
                value={page.filters.path}
                onChange={(path) => onChange({ path, page: 1 })}
                options={page.options.paths}
              />
            )}
            <Selector
              label="Status"
              isLabelHidden
              size="sm"
              value={page.filters.status}
              onChange={(status) => onChange({ status, page: 1 })}
              options={page.options.statuses}
            />
            <Text type="supporting">{page.range_text}</Text>
          </>
        ) : (
          <>
            <Skeleton width={160} height={32} />
            <Skeleton width={160} height={32} />
          </>
        )}
      </HStack>
      {!page ? (
        <SkeletonTable columns={columns} rows={8} density="compact" />
      ) : page.rows.length === 0 ? (
        <Text type="supporting">{page.empty_text}</Text>
      ) : (
        <div aria-busy={busy || undefined}>
          <Table
            data={page.rows}
            columns={columns}
            idKey="id"
            density="compact"
            aria-label={label}
          />
        </div>
      )}
      {page && page.pages > 1 && (
        <HStack hAlign="end">
          <Pagination
            page={page.page}
            onChange={(next) => onChange({ page: next })}
            totalItems={page.total}
            pageSize={page.size}
            variant="count"
          />
        </HStack>
      )}
    </VStack>
  )
}
