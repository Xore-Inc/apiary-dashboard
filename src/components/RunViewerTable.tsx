// The run viewer's bottom-panel tables (apiary-dashboard#612, steps 3 and 4):
// a Network tab (HTTP requests, connections, DNS requests, network threats;
// GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/network/{tab}), the
// Files section (.../files) or the Debug section (.../debug), as the backend
// wrote it: the table, filtered by text and "only important" and paged by
// the backend, and for Network the run's capture files (PCAPs, TLS key log).
// The Actions tab (.../behaviours, step 5) uses the same view. A row's detail
// opens beside the table, or in its place where there is no room for both.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { TextInput } from '@astryxdesign/core/TextInput'
import { SplitDetail, useReturnFocus } from '#/components/DetailRegion'
import { DisplayRegionPanel } from '#/components/DisplayRegions'
import type { Place } from '#/components/RunViewer'
import {
  runViewerBehavioursQuery,
  runViewerDebugQuery,
  runViewerFilesQuery,
  runViewerNetworkQuery,
} from '#/data/resources'
import type { DisplayRegion, RunViewerNetwork } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { keepWithin } from '#/lib/query'
import { useTableSearch } from '#/lib/useTableSearch'
import { RowDetail } from '#/components/RunViewerRowDetail'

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

const DETAIL_VIEWS = ['http', 'connections', 'threats'] as const

export function ViewerTable({
  runId,
  analyzerId,
  view,
  important,
  filter,
  onFilter,
  place,
}: {
  runId: string
  analyzerId: string
  view: ViewerTableView
  important: boolean
  /** The table's search and page, kept in the URL. */
  filter: { q?: string; page?: number }
  onFilter: (next: { q?: string; page?: number }) => void
  /** The bottom panel's tables open a row's detail (?row=). */
  place?: Place
}) {
  const [search, setSearch] = useTableSearch(filter.q, (q) => onFilter({ q }))
  const tab = place && DETAIL_VIEWS.find((t) => t === view)
  const row = tab ? place.row : undefined
  useReturnFocus(row, (closed) => `[data-viewer-row-open="${closed}"]`)
  const read = useQuery({
    ...keepWithin(
      2,
      tableQuery(
        runId,
        analyzerId,
        view,
        filter.q ?? '',
        important,
        filter.page ?? 1,
      ),
    ),
  })
  const data = read.data as TableAnswer | undefined
  const list = (
    <VStack gap={3} data-viewer-table={view}>
      <HStack gap={3} wrap="wrap" vAlign="center" hAlign="between">
        <TextInput
          label="Search this table"
          isLabelHidden
          placeholder="Search this table"
          size="sm"
          width={360}
          hasClear
          value={search}
          onChange={setSearch}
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
          onPage={(_, page) => onFilter({ page })}
          onOpen={
            tab
              ? ({ cells }) =>
                  place[row === undefined ? 'open' : 'go']({
                    row: Number(cells.detail),
                  })
              : undefined
          }
          openRow={row === undefined ? undefined : String(row)}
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
  return tab ? (
    <SplitDetail
      wideAt={1400}
      record={row}
      isLoaded={data !== undefined}
      list={list}
      detail={
        row !== undefined && (
          <RowDetail
            key={tab}
            runId={runId}
            analyzerId={analyzerId}
            tab={tab}
            row={row}
            place={place}
          />
        )
      }
    />
  ) : (
    list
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
