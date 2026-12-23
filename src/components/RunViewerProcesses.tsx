// The run viewer's Processes tab (apiary-dashboard#612, step 2): the process
// tree from payload start. The backend picks the payload's processes, nests
// them, writes every value (start offset, spawn badge, counters, the
// important flag and why), filters by PID, full image path or command line and by
// importance, and pages (GET /api/v1/workbench/runs/{id}/viewer/
// {analyzer_id}/processes). This file renders one page of the tree, and the
// summary (step 2a) of the process picked in it (?pid=, read from
// .../processes/{pid}). Its "More info" opens the process's detail in the
// viewer's place (steps 7 to 9, RunViewerProcessDetail.tsx; ?detail=). The
// search and the page are in the URL (?tq=&tp=), so Back finds them again.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Code } from '@astryxdesign/core/Code'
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
import { useReadings } from '#/components/LineReading'
import { DisplayFacts } from '#/components/DisplayRegions'
import { SplitDetail } from '#/components/DetailRegion'
import type { Place } from '#/components/RunViewer'
import {
  runViewerProcessQuery,
  runViewerProcessesQuery,
} from '#/data/resources'
import type {
  RunViewerProcess,
  RunViewerProcessDetail,
  RunViewerProcesses,
} from '#/data/types'
import { describeError } from '#/lib/actionError'
import { keepWithin } from '#/lib/query'
import { useTableSearch } from '#/lib/useTableSearch'

/** Rows a page, as the backend pages them. */
const PAGE_SIZE = 100

/** The tree as it is filtered: the tab, and the index beside an opened
 * process, read the same page of it. */
export function useProcessTree(
  runId: string,
  analyzerId: string,
  place: Pick<Place, 'tq' | 'tp' | 'important'>,
) {
  return useQuery({
    ...keepWithin(
      2,
      runViewerProcessesQuery(
        runId,
        analyzerId,
        place.tq ?? '',
        place.important ?? false,
        place.tp ?? 1,
      ),
    ),
  })
}

export function ProcessTree({
  runId,
  analyzerId,
  place,
}: {
  runId: string
  analyzerId: string
  place: Place
}) {
  const { pid } = place
  const [search, setSearch] = useTableSearch(place.tq, (tq) => place.go({ tq }))
  const read = useProcessTree(runId, analyzerId, place)
  const data = read.data
  return (
    <VStack gap={3} data-viewer-processes={analyzerId}>
      <HStack gap={3} wrap="wrap" vAlign="center">
        <TextInput
          label="Search processes"
          isLabelHidden
          placeholder="Search by PID, path or command line"
          size="sm"
          width={360}
          hasClear
          value={search}
          onChange={setSearch}
        />
        <Switch
          label="Only important"
          value={place.important ?? false}
          onChange={(important) => place.go({ important })}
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
      ) : (
        <SplitDetail
          wideAt={960}
          record={pid}
          isLoaded={data !== undefined}
          list={
            data ? (
              <VStack gap={3}>
                <TreeBody
                  data={data}
                  busy={read.isPlaceholderData}
                  picked={pid}
                  onPick={(next) => place.go({ pid: next })}
                />
                {data.pages > 1 && (
                  <Pagination
                    page={data.page}
                    onChange={(tp) => place.go({ tp })}
                    totalItems={data.total}
                    pageSize={PAGE_SIZE}
                    variant="count"
                  />
                )}
              </VStack>
            ) : (
              <VStack gap={1.5} aria-busy>
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} width={`${70 - i * 8}%`} height={16} />
                ))}
              </VStack>
            )
          }
          detail={
            pid !== undefined && (
              <ProcessSummary
                runId={runId}
                analyzerId={analyzerId}
                pid={pid}
                onClose={() => place.go({ pid: null })}
                onMore={() => place.open({ detail: 'main' })}
              />
            )
          }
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
  picked: number | undefined
  onPick: (pid: number) => void
}) {
  const items = data.nodes.map(toItem(picked, onPick, useReadings()))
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
    </VStack>
  )
}

/** One node as a tree row: PID first, the name, then the badges; the
 * command line below it. */
function toItem(
  picked: number | undefined,
  onPick: (pid: number) => void,
  onTape: boolean,
) {
  const item = (node: RunViewerProcess): TreeListItemData => ({
    id: node.key,
    // In the new look the command line is recorded text: on tape and whole,
    // under the name. Else the row's description, as it has always been.
    ...(onTape
      ? {
          label: (
            <VStack gap={0.5}>
              <Text weight="semibold">
                {node.name || node.path || 'unnamed'}
              </Text>
              {(node.command_line || node.path) && (
                <Code>{node.command_line || node.path}</Code>
              )}
            </VStack>
          ),
        }
      : {
          label: node.name || node.path || 'unnamed',
          description: node.command_line || node.path,
        }),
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
    isSelected: node.pid === picked,
    isExpanded: true,
    onClick: () => onPick(node.pid),
    children: node.children.length ? node.children.map(item) : undefined,
  })
  return item
}

const SCORE_COLOR: Record<
  NonNullable<RunViewerProcessDetail['score']['tone']>,
  'gray' | 'blue' | 'orange' | 'red'
> = { neutral: 'gray', info: 'blue', warning: 'orange', danger: 'red' }

/** The summary beside the tree, or in its place where it is narrow (step 2a): the picked process as the
 * backend wrote it, with its own skeleton. */
function ProcessSummary({
  runId,
  analyzerId,
  pid,
  onClose,
  onMore,
}: {
  runId: string
  analyzerId: string
  pid: number
  onClose: () => void
  onMore: () => void
}) {
  const read = useQuery(runViewerProcessQuery(runId, analyzerId, pid))
  const data = read.data
  const close = (
    <Button label="Close" size="sm" variant="secondary" onClick={onClose} />
  )
  if (read.error)
    return (
      <Banner
        status="error"
        title={`Process ${pid} did not load`}
        description={describeError(read.error)}
        endContent={close}
      />
    )
  return (
    <Panel
      title={data ? `Process ${data.pid}: ${data.name}` : `Process ${pid}`}
      action={close}
    >
      {data ? (
        <VStack gap={3} data-viewer-process={data.pid}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Token
              size="sm"
              color={SCORE_COLOR[data.score.tone ?? 'neutral']}
              label={data.score.label}
            />
            <Text type="supporting">{data.score.text}</Text>
          </HStack>
          <DisplayFacts facts={data.facts} />
          <VStack gap={1}>
            <Text weight="semibold">Behaviours</Text>
            {data.behaviours.groups.length === 0 ? (
              <Text type="supporting">{data.behaviours.empty_text}</Text>
            ) : (
              data.behaviours.groups.map((group) => (
                <VStack key={group.severity} gap={0.5}>
                  <Text weight="semibold">{group.label}</Text>
                  {group.items.map((behaviour) => (
                    <HStack key={behaviour.label} gap={1} vAlign="center">
                      <Text>{behaviour.label}</Text>
                      {behaviour.technique && (
                        <Token
                          size="sm"
                          color="blue"
                          label={behaviour.technique}
                        />
                      )}
                    </HStack>
                  ))}
                </VStack>
              ))
            )}
          </VStack>
          {data.more_info.enabled ? (
            <HStack gap={2} vAlign="center">
              <Button
                label={data.more_info.label}
                size="sm"
                variant="secondary"
                onClick={onMore}
                data-viewer-more-info
              />
            </HStack>
          ) : (
            <HStack gap={2} vAlign="center">
              <Button
                label={data.more_info.label}
                size="sm"
                variant="secondary"
                isDisabled
              />
              <Text type="supporting">{data.more_info.reason}</Text>
            </HStack>
          )}
        </VStack>
      ) : (
        <VStack gap={1.5} aria-busy>
          <Skeleton width={160} height={20} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} width={`${80 - i * 6}%`} height={14} />
          ))}
        </VStack>
      )}
    </Panel>
  )
}
