import { useState } from 'react'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Selector } from '@astryxdesign/core/Selector'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { ActionLink } from '../ActionLink'
import { EntityLink } from '../EntityLink'
import { RunStateToken } from './RunStateToken'
import { ANALYSIS_PATHS, filterRuns, pathLabel } from '#/data/analysisPaths'
import type { AnalysisPath } from '#/data/analysisPaths'
import { KNOWN_RUN_STATES } from '#/data/runState'
import type { AnalysisRun } from '#/data/types'
import { formatDateTime } from '#/lib/format'

const PATH_OPTIONS = [
  { value: 'all', label: 'All paths' },
  ...ANALYSIS_PATHS.map((p) => ({ value: p.id, label: p.label })),
]
const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...KNOWN_RUN_STATES.map((s) => ({ value: s, label: s })),
  { value: 'unknown', label: 'unknown (any other word)' },
]

/** Every analysis path's runs in one table, filtered by path and by status.
 * The same table serves the results page (all payloads) and a payload's own page
 * (its hash), so a run reads the same wherever it shows. */
/** `paths` limits the list (and its path filter) to those paths: an analyzer's own tab. */
export function AnalysisRunsTable({
  runs,
  hash,
  label = 'All analysis runs',
  paths,
}: {
  runs: AnalysisRun[] | undefined
  hash?: string
  label?: string
  paths?: readonly AnalysisPath[]
}) {
  const [path, setPath] = useState<AnalysisPath | 'all'>('all')
  const [status, setStatus] = useState('all')
  const columns: TableColumn<AnalysisRun>[] = [
    {
      key: 'path',
      header: 'Path',
      width: pixel(168),
      renderCell: (row) => pathLabel(row.path),
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(136),
      renderCell: (row) => <RunStateToken state={row.status} />,
    },
    {
      key: 'at',
      header: 'Time',
      width: pixel(168),
      renderCell: (row) => (
        <Text type="supporting">{formatDateTime(row.at)}</Text>
      ),
    },
    // Only when a row names its starter: an administrator's list of every account's workbench runs (APIARY#426).
    ...(runs?.some((row) => row.startedBy)
      ? [
          {
            key: 'startedBy',
            header: 'Started by',
            width: pixel(128),
            renderCell: (row: AnalysisRun) => (
              <Text>{row.startedBy ?? '—'}</Text>
            ),
          },
        ]
      : []),
    ...(hash
      ? []
      : [
          {
            key: 'hash',
            header: 'Payload',
            width: pixel(144),
            renderCell: (row: AnalysisRun) => (
              <EntityLink kind="payload" id={row.hash}>
                <Text type="code">{`${row.hash.slice(0, 16)}…`}</Text>
              </EntityLink>
            ),
          },
        ]),
    {
      key: 'model',
      header: 'Model',
      width: proportional(1),
      renderCell: (row) =>
        row.model ? <Text type="code">{row.model}</Text> : '—',
    },
    {
      key: 'summary',
      header: 'Summary',
      width: proportional(3),
      renderCell: (row) => <Text type="supporting">{row.summary || '—'}</Text>,
    },
    {
      key: 'result',
      header: 'Result',
      width: pixel(112),
      renderCell: (row) =>
        row.resultHref ? (
          <ActionLink
            href={row.resultHref}
            label={`Open result for ${pathLabel(row.path)} ${row.hash.slice(0, 12)}`}
          >
            Open result
          </ActionLink>
        ) : (
          '—'
        ),
    },
  ]
  if (!runs) return <Text type="supporting">Loading the analysis runs…</Text>
  const scoped = paths ? runs.filter((run) => paths.includes(run.path)) : runs
  const rows = filterRuns(scoped, { path, status, hash })
  return (
    <VStack gap={3}>
      <HStack gap={2} wrap="wrap" vAlign="center">
        {!paths && (
          <Selector
            label="Path"
            isLabelHidden
            size="sm"
            value={path}
            onChange={(value) => setPath(value as AnalysisPath | 'all')}
            options={PATH_OPTIONS}
          />
        )}
        <Selector
          label="Status"
          isLabelHidden
          size="sm"
          value={status}
          onChange={(value) => setStatus(value)}
          options={STATUS_OPTIONS}
        />
      </HStack>
      {rows.length === 0 ? (
        <Text type="supporting">
          {path === 'all' && status === 'all'
            ? 'No analysis run is recorded yet.'
            : 'No run matches these filters.'}
        </Text>
      ) : (
        <Table
          data={rows}
          columns={columns}
          idKey="id"
          density="compact"
          aria-label={label}
        />
      )}
    </VStack>
  )
}
