import { useQuery } from '@tanstack/react-query'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { ActionLink } from '../ActionLink'
import { RunStateToken } from './RunStateToken'
import { ANALYSIS_PATHS } from '#/data/analysisPaths'
import { analysisResultsQuery, analyzerCatalogQuery } from '#/data/resources'
import type { AnalyzerInfo } from '#/data/types'
import type { RunState } from '#/data/runState'
import { formatDateTime } from '#/lib/format'

type Row = {
  id: string
  label: string
  latest?: { status: RunState; at: string; resultHref?: string }
  detail: string
}

/** Why a path has no run here: the readiness catalog's own reason, or that it
 * does not apply to this payload. */
function whyNoRun(
  info: (AnalyzerInfo & { applicable: boolean; reason?: string }) | undefined,
): string {
  if (!info) return 'No run recorded on this payload.'
  if (!info.applicable)
    return `Not applicable to this payload${info.reason ? `: ${info.reason}` : '.'}`
  if (info.availability !== 'available')
    return `unavailable: ${info.availabilityNote ?? info.reason ?? 'not ready on this host'}`
  return 'No run recorded on this payload.'
}

/** Every analysis path for one payload, with its latest run, or why it has
 * none: the readiness catalog's reason for an unavailable path, so every path
 * shows even when nothing has run. */
export function AnalysisPaths({ hash }: { hash: string }) {
  const runs = useQuery({ ...analysisResultsQuery(), enabled: Boolean(hash) })
  const catalog = useQuery({
    ...analyzerCatalogQuery(hash),
    enabled: Boolean(hash),
  })
  const mine = (runs.data?.analysisRuns ?? []).filter(
    (run) => run.hash === hash,
  )
  const entries = catalog.data?.analyzers ?? []
  const rows: Row[] = ANALYSIS_PATHS.map((path) => {
    const latest = mine.find((run) => run.path === path.id)
    const info = path.catalog
      ? entries.find((entry) => entry.wireId === path.catalog)
      : undefined
    return {
      id: path.id,
      label: path.label,
      ...(latest
        ? {
            latest: {
              status: latest.status,
              at: latest.at,
              ...(latest.resultHref ? { resultHref: latest.resultHref } : {}),
            },
          }
        : {}),
      detail: latest ? latest.summary : whyNoRun(info),
    }
  })
  const columns: TableColumn<Row>[] = [
    { key: 'label', header: 'Path', width: pixel(184) },
    {
      key: 'status',
      header: 'Status',
      width: pixel(136),
      renderCell: (row) =>
        row.latest ? (
          <RunStateToken state={row.latest.status} />
        ) : (
          <Text type="supporting">—</Text>
        ),
    },
    {
      key: 'at',
      header: 'Latest run',
      width: pixel(168),
      renderCell: (row) =>
        row.latest ? (
          <Text type="supporting">{formatDateTime(row.latest.at)}</Text>
        ) : (
          '—'
        ),
    },
    {
      key: 'detail',
      header: 'Detail',
      width: proportional(3),
      renderCell: (row) => <Text type="supporting">{row.detail}</Text>,
    },
    {
      key: 'result',
      header: '',
      width: pixel(112),
      renderCell: (row) =>
        row.latest?.resultHref ? (
          <ActionLink
            href={row.latest.resultHref}
            label={`${row.label} result`}
          >
            Open result
          </ActionLink>
        ) : null,
    },
  ]
  return (
    <VStack gap={2}>
      <Table
        data={rows}
        columns={columns}
        idKey="id"
        density="compact"
        aria-label="Analysis paths on this payload"
      />
    </VStack>
  )
}
