// The run viewer's bottom-panel tables (apiary-dashboard#612, steps 3 and 4):
// a Network tab (HTTP requests, connections, DNS requests, network threats;
// GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/network/{tab}), the
// Files section (.../files) or the Debug section (.../debug), as the backend
// wrote it: the table, filtered by text and "only important" and paged by
// the backend, and for Network the run's capture files (PCAPs, TLS key log).
// The Actions tab (.../behaviours, step 5) uses the same view.
import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { TextInput } from '@astryxdesign/core/TextInput'
import { DisplayRegionPanel } from '#/components/DisplayRegions'
import {
  runViewerBehavioursQuery,
  runViewerDebugQuery,
  runViewerFilesQuery,
  runViewerNetworkQuery,
} from '#/data/resources'
import type { DisplayRegion, RunViewerNetwork } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
import { RowDialog } from '#/components/RunViewerRowDialog'

export type ViewerTableView =
  | RunViewerNetwork['tab']
  | 'files'
  | 'debug'
  | 'behaviours'

/** What every table answer holds; Network adds the captures. */
type TableAnswer = {
  region: DisplayRegion
  captures?: RunViewerNetwork['captures']
}

const tableQuery = (
  runId: string,
  analyzerId: string,
  view: ViewerTableView,
  q: string,
  important: boolean,
  page: number,
) =>
  (view === 'files'
    ? runViewerFilesQuery(runId, analyzerId, q, important, page)
    : view === 'debug'
      ? runViewerDebugQuery(runId, analyzerId, q, important, page)
      : view === 'behaviours'
        ? runViewerBehavioursQuery(runId, analyzerId, q, important, page)
        : runViewerNetworkQuery(
            runId,
            analyzerId,
            view,
            q,
            important,
            page,
          )) as unknown as ReturnType<typeof runViewerFilesQuery> & {
    queryFn: () => Promise<TableAnswer>
  }

export function ViewerTable({
  runId,
  analyzerId,
  view,
  important,
}: {
  runId: string
  analyzerId: string
  view: ViewerTableView
  important: boolean
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<number | null>(null)
  const q = useDebouncedValue(search.trim(), 300)
  const dialogTab =
    view === 'http' || view === 'connections' || view === 'threats'
      ? view
      : null
  const read = useQuery({
    ...tableQuery(runId, analyzerId, view, q, important, page),
    placeholderData: keepPreviousData,
  })
  const data = read.data as TableAnswer | undefined
  return (
    <VStack gap={3} data-viewer-table={view}>
      {dialogTab && open !== null && (
        <RowDialog
          runId={runId}
          analyzerId={analyzerId}
          tab={dialogTab}
          row={open}
          onClose={() => setOpen(null)}
        />
      )}
      <HStack gap={3} wrap="wrap" vAlign="center" hAlign="between">
        <TextInput
          label="Search this table"
          isLabelHidden
          placeholder="Search this table"
          size="sm"
          width={360}
          hasClear
          value={search}
          onChange={(next) => {
            setSearch(next)
            setPage(1)
          }}
        />
        {data?.captures && <Captures captures={data.captures} />}
      </HStack>
      {read.error ? (
        <Banner
          status="error"
          title="The table did not load"
          description={describeError(read.error)}
          endContent={
            <Button
              label="Try again"
              size="sm"
              variant="secondary"
              onClick={() => void read.refetch()}
            />
          }
        />
      ) : data ? (
        <DisplayRegionPanel
          region={data.region}
          busy={read.isPlaceholderData}
          onPage={(_, next) => setPage(next)}
          onOpen={
            dialogTab ? (row) => setOpen(Number(row.cells.detail)) : undefined
          }
        />
      ) : (
        <VStack gap={1.5} aria-busy>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} width={`${80 - i * 8}%`} height={16} />
          ))}
        </VStack>
      )}
    </VStack>
  )
}

/** The run's capture files: each downloads, or is disabled with the
 * backend's reason. */
function Captures({ captures }: { captures: RunViewerNetwork['captures'] }) {
  return (
    <DropdownMenu
      button={{ label: 'Captures', size: 'sm', variant: 'secondary' }}
    >
      {captures.map((capture) =>
        capture.enabled && capture.href ? (
          <DropdownMenuItem
            key={capture.id}
            label={capture.label}
            description={capture.size}
            href={apiHref(capture.href)}
          />
        ) : (
          <DropdownMenuItem
            key={capture.id}
            label={capture.label}
            description={capture.reason}
            isDisabled
          />
        ),
      )}
    </DropdownMenu>
  )
}
