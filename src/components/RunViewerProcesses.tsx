// The run viewer's Processes tab (apiary-dashboard#612, step 2): the process
// tree from payload start. The backend picks the payload's processes, nests
// them, writes every value (start offset, spawn badge, counters, the
// important flag and why), filters by PID, name or command line and by
// importance, and pages (GET /api/v1/workbench/runs/{id}/viewer/
// {analyzer_id}/processes). This file renders one page: the tree, and the
// full record of the process picked in it.
import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { Panel } from '#/components/DashboardBlocks'
import { DisplayFacts } from '#/components/DisplayRegions'
import { runViewerProcessesQuery } from '#/data/resources'
import type { RunViewerProcess, RunViewerProcesses } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { useDebouncedValue } from '#/lib/useDebouncedValue'

/** Rows a page, as the backend pages them. */
const PAGE_SIZE = 100

export function ProcessTree({
  runId,
  analyzerId,
  important,
  onImportant,
}: {
  runId: string
  analyzerId: string
  important: boolean
  onImportant: (next: boolean) => void
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState<string>()
  const q = useDebouncedValue(search.trim(), 300)
  const read = useQuery({
    ...runViewerProcessesQuery(runId, analyzerId, q, important, page),
    placeholderData: keepPreviousData,
  })
  const data = read.data
  return (
    <VStack gap={3} data-viewer-processes={analyzerId}>
      <HStack gap={3} wrap="wrap" vAlign="center">
        <TextInput
          label="Search processes"
          isLabelHidden
          placeholder="Search by PID, name or command line"
          size="sm"
          width={360}
          hasClear
          value={search}
          onChange={(next) => {
            setSearch(next)
            setPage(1)
          }}
        />
        <Switch
          label="Only important"
          value={important}
          onChange={(next) => {
            setPage(1)
            onImportant(next)
          }}
        />
        {data && <Text type="supporting">{data.shown_text}</Text>}
      </HStack>
      {read.error ? (
        <Banner
          status="error"
          title="The process tree did not load"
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
        <TreeBody
          data={data}
          busy={read.isPlaceholderData}
          picked={picked}
          onPick={setPicked}
        />
      ) : (
        <VStack gap={1.5} aria-busy>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} width={`${70 - i * 8}%`} height={16} />
          ))}
        </VStack>
      )}
      {data && data.pages > 1 && (
        <Pagination
          page={data.page}
          onChange={setPage}
          totalItems={data.total}
          pageSize={PAGE_SIZE}
          variant="count"
        />
      )}
    </VStack>
  )
}

function TreeBody({
  data,
  busy,
  picked,
  onPick,
}: {
  data: RunViewerProcesses
  busy: boolean
  picked: string | undefined
  onPick: (key: string) => void
}) {
  const [selected, setSelected] = useState<RunViewerProcess>()
  const items = data.nodes.map(
    toItem(picked, (node) => {
      setSelected(node)
      onPick(node.key)
    }),
  )
  return (
    <VStack gap={2} aria-busy={busy || undefined}>
      {data.note && <Text type="supporting">{data.note}</Text>}
      {data.nodes.length === 0 ? (
        <VStack gap={0} data-viewer-empty="processes">
          <Text weight="semibold">No data</Text>
          <Text type="supporting">{data.empty_text}</Text>
        </VStack>
      ) : (
        <TreeList items={items} density="compact" />
      )}
      {selected && <ProcessRecord process={selected} />}
    </VStack>
  )
}

/** One node as a tree row: PID first, the name, then the badges; the
 * command line below it. */
function toItem(
  picked: string | undefined,
  onPick: (node: RunViewerProcess) => void,
) {
  const item = (node: RunViewerProcess): TreeListItemData => ({
    id: node.key,
    label: node.name || node.path || 'unnamed',
    description: node.command_line || node.path,
    startContent: <Text type="code">{String(node.pid)}</Text>,
    endContent: (
      <HStack gap={1} vAlign="center">
        {node.started && <Text type="supporting">{node.started}</Text>}
        {node.spawn && (
          <Token size="sm" color="purple" label={node.spawn.label} />
        )}
        {node.important && <Token size="sm" color="orange" label="Important" />}
        {node.continued && (
          <Token size="sm" color="gray" label="Parent on an earlier page" />
        )}
      </HStack>
    ),
    isSelected: node.key === picked,
    isExpanded: true,
    onClick: () => onPick(node),
    children: node.children.length ? node.children.map(item) : undefined,
  })
  return item
}

/** The picked process in full: every value the backend wrote for it. */
function ProcessRecord({ process }: { process: RunViewerProcess }) {
  return (
    <Panel title={`Process ${process.pid}: ${process.name || 'unnamed'}`}>
      <VStack gap={2} data-viewer-process={process.pid}>
        <DisplayFacts facts={process.facts} />
      </VStack>
    </Panel>
  )
}
