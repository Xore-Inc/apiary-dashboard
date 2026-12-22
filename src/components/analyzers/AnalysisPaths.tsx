import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { ActionLink } from '../ActionLink'
import { RunStateToken } from './RunStateToken'
import { SkeletonTable } from '../SkeletonTable'
import { analysisPathsQuery } from '#/data/resources'
import type { AnalysisPathRow } from '#/data/types'
import type { RunState } from '#/data/runState'
import { browserTimeZone } from '#/lib/browserZone'
import { orPending } from '#/lib/pending'

const columns: TableColumn<AnalysisPathRow>[] = [
  { key: 'label', header: 'Path', width: pixel(184) },
  {
    key: 'status',
    header: 'Status',
    width: pixel(136),
    renderCell: (row) =>
      row.status ? (
        <RunStateToken state={row.status as RunState} />
      ) : (
        <Text type="supporting">—</Text>
      ),
  },
  {
    key: 'at_display',
    header: 'Latest run',
    width: pixel(168),
    renderCell: (row) => <Text type="supporting">{row.at_display}</Text>,
  },
  {
    key: 'detail',
    header: 'Detail',
    width: proportional(3),
    renderCell: (row) => <Text type="supporting">{row.detail}</Text>,
  },
  {
    key: 'result_href',
    header: '',
    width: pixel(112),
    renderCell: (row) =>
      row.result_href ? (
        // The name has the visible text in it ("YARA result", WCAG 2.5.3).
        <ActionLink href={row.result_href} label={row.result_label ?? ''}>
          Result
        </ActionLink>
      ) : null,
  },
]

/** Every analysis path for one payload, with its latest run, or why it has
 * none. The backend merges the runs, reads the readiness catalog and writes
 * every row out (#579); this renders its answer under its own skeleton. */
export function AnalysisPaths({ hash }: { hash: string }) {
  const paths = useQuery({
    ...analysisPathsQuery(hash, browserTimeZone()),
    enabled: Boolean(hash),
  })
  const answer = orPending(paths.data)
  if (!answer && paths.error)
    return (
      <Banner
        status="warning"
        title="The analysis paths did not load"
        description={
          paths.error instanceof Error
            ? paths.error.message
            : String(paths.error)
        }
      />
    )
  return (
    <VStack gap={2}>
      {answer?.missing_notice && (
        <Banner status="warning" {...answer.missing_notice} />
      )}
      {answer ? (
        <Table
          data={answer.rows}
          columns={columns}
          idKey="id"
          density="compact"
          aria-label="Analysis paths on this payload"
        />
      ) : (
        <SkeletonTable columns={columns} rows={11} density="compact" />
      )}
    </VStack>
  )
}
