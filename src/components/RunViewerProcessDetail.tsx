// The run viewer's "Advanced details of process" (apiary-dashboard#612,
// steps 7 to 9): a full-screen view of one process of the payload's tree.
// The left side holds the navigation (Main information, Code signing,
// Process dump and the events tables, each with the backend's count or
// state) and the run's process tree to switch to another process. The right
// side shows the picked section. Clicking a behaviour opens the Behavior
// activities dialog (Details and AI Sigma rule, "N of M").
//
// The backend computes and words everything: the score and its label, the
// facts, the lifetime bar's positions, the behaviours and their grouping,
// the events' offsets, the time-segment filter, the Raw view and the paging
// (GET .../processes/{pid}/detail, .../events/{kind},
// .../behaviours/{behaviour}). This file renders the answers; each region has
// its own skeleton. The section, the behaviour and its event are in the URL
// (?detail=&behaviour=&event=).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Slider } from '@astryxdesign/core/Slider'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { ActionLink } from '#/components/ActionLink'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { Panel } from '#/components/DashboardBlocks'
import { DisplayFacts, DisplayRegionPanel } from '#/components/DisplayRegions'
import {
  runViewerBehaviourQuery,
  runViewerProcessDetailQuery,
  runViewerProcessEventsQuery,
  runViewerProcessesQuery,
} from '#/data/resources'
import type {
  RunViewerBehaviourItem,
  RunViewerDetailSection,
  RunViewerEventKind,
  RunViewerProcess,
  RunViewerProcessFull,
} from '#/data/types'
import { describeError } from '#/lib/actionError'
import { keepWithin } from '#/lib/query'
import { useDebouncedValue } from '#/lib/useDebouncedValue'

const TONE: Record<
  RunViewerProcessFull['score']['tone'],
  'gray' | 'blue' | 'orange' | 'red'
> = { neutral: 'gray', info: 'blue', warning: 'orange', danger: 'red' }
const BAR: Record<
  RunViewerProcessFull['score']['tone'],
  'neutral' | 'accent' | 'warning' | 'error'
> = { neutral: 'neutral', info: 'accent', warning: 'warning', danger: 'error' }

function Lines({ count, width = 80 }: { count: number; width?: number }) {
  return (
    <VStack gap={1.5} aria-busy>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} width={`${width - i * 6}%`} height={14} />
      ))}
    </VStack>
  )
}

function Failed({
  title,
  error,
  retry,
}: {
  title: string
  error: unknown
  retry: () => void
}) {
  return (
    <Banner
      status="error"
      title={title}
      description={describeError(error)}
      endContent={
        <Button
          label="Try again"
          size="sm"
          variant="secondary"
          onClick={retry}
        />
      }
    />
  )
}

export function ProcessDetail({
  runId,
  analyzerId,
  pid,
  section,
  behaviour,
  event,
  onSection,
  onPid,
  onBehaviour,
  onClose,
}: {
  runId: string
  analyzerId: string
  pid: number
  section: RunViewerDetailSection
  behaviour: string | undefined
  event: number | undefined
  onSection: (next: RunViewerDetailSection) => void
  onPid: (next: number) => void
  onBehaviour: (next: string | null, event?: number) => void
  onClose: () => void
}) {
  const read = useQuery(runViewerProcessDetailQuery(runId, analyzerId, pid))
  const data = read.data
  return (
    <AppDialog
      isOpen
      onClose={onClose}
      kind="fullscreen"
      aria-label={data?.title ?? `Process ${pid}`}
    >
      <Layout
        padding={4}
        header={
          <AppDialogHeader
            title={data ? data.title : `[${pid}]`}
            subtitle={
              data ? <Text type="code">{data.path}</Text> : 'Advanced details'
            }
          />
        }
        content={
          <LayoutContent>
            <div data-viewer-detail={pid}>
              <HStack gap={4} vAlign="start">
                <VStack gap={4} width={300}>
                  <Navigation
                    data={data}
                    section={section}
                    onSection={onSection}
                  />
                  <DetailTree
                    runId={runId}
                    analyzerId={analyzerId}
                    pid={pid}
                    onPid={onPid}
                  />
                </VStack>
                <StackItem size="fill">
                  {read.error ? (
                    <Failed
                      title={`Process ${pid} did not load`}
                      error={read.error}
                      retry={() => void read.refetch()}
                    />
                  ) : section === 'main' ? (
                    <MainInformation
                      data={data}
                      onBehaviour={(id) => onBehaviour(id, 1)}
                    />
                  ) : section === 'signing' ? (
                    <Signing data={data} />
                  ) : section === 'dump' ? (
                    <Dumps data={data} />
                  ) : (
                    <EventsTable
                      key={`${pid}-${section}`}
                      runId={runId}
                      analyzerId={analyzerId}
                      pid={pid}
                      kind={section}
                    />
                  )}
                </StackItem>
              </HStack>
            </div>
          </LayoutContent>
        }
      />
      {behaviour && (
        <BehaviourDialog
          runId={runId}
          analyzerId={analyzerId}
          pid={pid}
          behaviour={behaviour}
          event={event ?? 1}
          onEvent={(next) => onBehaviour(behaviour, next)}
          onClose={() => onBehaviour(null)}
        />
      )}
    </AppDialog>
  )
}

/** The left navigation: the backend's sections, each with its count or
 * state. */
function Navigation({
  data,
  section,
  onSection,
}: {
  data: RunViewerProcessFull | undefined
  section: RunViewerDetailSection
  onSection: (next: RunViewerDetailSection) => void
}) {
  if (!data) return <Lines count={8} width={90} />
  let group = ''
  return (
    <VStack gap={1} data-viewer-detail-nav>
      {data.sections.map((item) => {
        const heading = item.group !== group ? item.group : ''
        group = item.group
        return (
          <VStack key={item.id} gap={1}>
            {heading && (
              <Text type="supporting" weight="semibold">
                {heading}
              </Text>
            )}
            <Button
              label={item.label}
              size="sm"
              variant={item.id === section ? 'secondary' : 'ghost'}
              width="100%"
              tooltip={item.note || undefined}
              endContent={
                item.count_text ? (
                  <Token
                    size="sm"
                    color={item.state === 'ok' ? 'gray' : 'default'}
                    label={item.count_text}
                  />
                ) : undefined
              }
              onClick={() => onSection(item.id)}
            />
          </VStack>
        )
      })}
    </VStack>
  )
}

/** The run's process tree under the navigation, to switch process; the
 * shown process is selected. */
function DetailTree({
  runId,
  analyzerId,
  pid,
  onPid,
}: {
  runId: string
  analyzerId: string
  pid: number
  onPid: (next: number) => void
}) {
  const read = useQuery(
    runViewerProcessesQuery(runId, analyzerId, '', false, 1),
  )
  const item = (node: RunViewerProcess): TreeListItemData => ({
    id: node.key,
    label: node.name || node.path || 'unnamed',
    startContent: <Text type="code">{String(node.pid)}</Text>,
    isSelected: node.pid === pid,
    isExpanded: true,
    onClick: () => onPid(node.pid),
    children: node.children.length ? node.children.map(item) : undefined,
  })
  return (
    <Panel title="Process tree">
      {read.error ? (
        <Text type="supporting">{describeError(read.error)}</Text>
      ) : read.data ? (
        <VStack gap={1}>
          <TreeList items={read.data.nodes.map(item)} density="compact" />
          {read.data.pages > 1 && (
            <Text type="supporting">{read.data.shown_text}</Text>
          )}
        </VStack>
      ) : (
        <Lines count={4} />
      )}
    </Panel>
  )
}

function MainInformation({
  data,
  onBehaviour,
}: {
  data: RunViewerProcessFull | undefined
  onBehaviour: (id: string) => void
}) {
  if (!data)
    return (
      <VStack gap={4}>
        {[0, 1, 2].map((i) => (
          <Panel key={i} title=" ">
            <Lines count={4} />
          </Panel>
        ))}
      </VStack>
    )
  const score = data.score
  const life = data.lifetime
  return (
    <VStack gap={4} data-viewer-detail-main>
      <Panel title="Threat verdict">
        <VStack gap={2}>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Token size="md" color={TONE[score.tone]} label={score.label} />
            <StackItem size="fill">
              <ProgressBar
                label={`Score ${score.value_text}`}
                value={score.value}
                max={100}
                variant={BAR[score.tone]}
              />
            </StackItem>
            {data.tags.map((tag) => (
              <Token
                key={tag.label}
                size="sm"
                color={tag.tone}
                label={tag.label}
              />
            ))}
          </HStack>
          <Text type="supporting">{score.text}</Text>
          {score.indicators && (
            <ActionLink href={score.indicators.href}>
              {score.indicators.label}
            </ActionLink>
          )}
        </VStack>
      </Panel>
      <HStack gap={4} vAlign="start" wrap="wrap">
        <StackItem size="fill">
          <Panel title="Process information">
            <DisplayFacts facts={data.process_facts} />
          </Panel>
        </StackItem>
        <StackItem size="fill">
          <Panel title="File information">
            <DisplayFacts facts={data.file_facts} />
          </Panel>
        </StackItem>
      </HStack>
      <Panel title="Command line">
        {data.command_line ? (
          <CodeBlock code={data.command_line} isWrapped hasCopyButton />
        ) : (
          <Text type="supporting">Not recorded.</Text>
        )}
      </Panel>
      <Panel title="Process timeline">
        <VStack gap={2} data-viewer-lifetime>
          <Slider
            label={life.label}
            value={[life.start_pct, life.end_pct]}
            min={0}
            max={100}
            valueDisplay="none"
            isDisabled
          />
          <HStack gap={2} hAlign="between" wrap="wrap">
            <Text type="code">{life.start_text}</Text>
            <Text type="supporting">{life.run_text}</Text>
            <Text type="code">{life.end_text}</Text>
          </HStack>
          {life.note && <Text type="supporting">{life.note}</Text>}
        </VStack>
      </Panel>
      <Behaviours data={data} onBehaviour={onBehaviour} />
    </VStack>
  )
}

function BehaviourButton({
  item,
  onBehaviour,
}: {
  item: RunViewerBehaviourItem
  onBehaviour: (id: string) => void
}) {
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      <Button
        label={item.title}
        size="sm"
        variant="ghost"
        onClick={() => onBehaviour(item.id)}
        data-viewer-behaviour={item.id}
      />
      <Text type="supporting">{`${item.category} · ${item.events_text}`}</Text>
    </HStack>
  )
}

/** The detected behaviours: grouped by severity and technique, or the
 * backend's flat Deep list. */
function Behaviours({
  data,
  onBehaviour,
}: {
  data: RunViewerProcessFull
  onBehaviour: (id: string) => void
}) {
  const [view, setView] = useState<'group' | 'deep'>('group')
  const found = data.behaviours
  return (
    <Panel
      title={`Detected behaviours (${found.count_text})`}
      action={
        <SegmentedControl
          label="View"
          size="sm"
          value={view}
          onChange={(next) => setView(next as 'group' | 'deep')}
        >
          <SegmentedControlItem value="group" label="Group" />
          <SegmentedControlItem value="deep" label="Deep" />
        </SegmentedControl>
      }
    >
      {found.count === 0 ? (
        <Text type="supporting">{found.empty_text}</Text>
      ) : view === 'deep' ? (
        <VStack gap={1}>
          {found.deep.map((item) => (
            <HStack key={item.id} gap={2} vAlign="center" wrap="wrap">
              <Token size="sm" color="gray" label={item.severity_label} />
              {item.technique && (
                <Token size="sm" color="blue" label={item.technique} />
              )}
              <BehaviourButton item={item} onBehaviour={onBehaviour} />
            </HStack>
          ))}
        </VStack>
      ) : (
        <VStack gap={3}>
          {found.groups.map((group) => (
            <VStack key={group.severity} gap={1}>
              <HStack gap={2} vAlign="center">
                <Text weight="semibold">{group.label}</Text>
                <Token
                  size="sm"
                  color={group.tone === 'warning' ? 'orange' : 'gray'}
                  label={group.count_text}
                />
              </HStack>
              {group.techniques.map((technique) => (
                <VStack key={technique.id} gap={0.5}>
                  <Link href={technique.href} isExternalLink>
                    {technique.label}
                  </Link>
                  {technique.items.map((item) => (
                    <BehaviourButton
                      key={item.id}
                      item={item}
                      onBehaviour={onBehaviour}
                    />
                  ))}
                </VStack>
              ))}
              {group.items.map((item) => (
                <BehaviourButton
                  key={item.id}
                  item={item}
                  onBehaviour={onBehaviour}
                />
              ))}
            </VStack>
          ))}
        </VStack>
      )}
    </Panel>
  )
}

function Signing({ data }: { data: RunViewerProcessFull | undefined }) {
  return (
    <Panel title="Code signing">
      {data ? (
        <VStack gap={2} data-viewer-detail-signing>
          <Token size="md" color="gray" label={data.signing.label} />
          <Text type="supporting">{data.signing.text}</Text>
          {data.signing.chain.map((facts, i) => (
            <DisplayFacts key={i} facts={facts} />
          ))}
          {data.signing.download && (
            <ActionLink href={data.signing.download.href}>
              {data.signing.download.label}
            </ActionLink>
          )}
        </VStack>
      ) : (
        <Lines count={3} />
      )}
    </Panel>
  )
}

function Dumps({ data }: { data: RunViewerProcessFull | undefined }) {
  return (
    <Panel title="Process dump">
      {data ? (
        data.dumps.items.length === 0 ? (
          <VStack gap={0} data-viewer-empty="dump">
            <Text weight="semibold">No data</Text>
            <Text type="supporting">{data.dumps.empty_text}</Text>
          </VStack>
        ) : (
          <VStack gap={3}>
            {data.dumps.items.map((dump) => (
              <VStack key={dump.href} gap={1}>
                <DisplayFacts facts={dump.facts} />
                <ActionLink href={dump.href}>{dump.label}</ActionLink>
              </VStack>
            ))}
          </VStack>
        )
      ) : (
        <Lines count={3} />
      )}
    </Panel>
  )
}

/** One events table: the time-segment slider, the view switch and the
 * search above the backend's table. The slider moves the segment on
 * release; the backend filters the rows to it. */
function EventsTable({
  runId,
  analyzerId,
  pid,
  kind,
}: {
  runId: string
  analyzerId: string
  pid: number
  kind: RunViewerEventKind
}) {
  const [segment, setSegment] = useState<[number, number] | null>(null)
  const [dragging, setDragging] = useState<[number, number] | null>(null)
  const [view, setView] = useState<'simple' | 'raw'>('simple')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDebouncedValue(search.trim(), 300)
  const read = useQuery({
    ...keepWithin(
      4,
      runViewerProcessEventsQuery(
        runId,
        analyzerId,
        pid,
        kind,
        segment ? segment[0] : null,
        segment ? segment[1] : null,
        q,
        view,
        page,
      ),
    ),
  })
  const data = read.data
  const seg = data?.segment
  return (
    <VStack gap={3} data-viewer-events={kind}>
      {seg ? (
        <VStack gap={1}>
          <Slider
            label="Time segment"
            value={dragging ?? [seg.from, seg.to]}
            min={seg.min}
            max={seg.max}
            step={seg.step}
            valueDisplay="none"
            isDisabled={!seg.enabled}
            onChange={(next: [number, number]) => setDragging(next)}
            onChangeEnd={(next: [number, number]) => {
              setDragging(null)
              setPage(1)
              setSegment(next)
            }}
          />
          <HStack gap={2} hAlign="between" wrap="wrap">
            <Text type="code">{seg.from_text}</Text>
            {seg.note && <Text type="supporting">{seg.note}</Text>}
            <Text type="code">{seg.to_text}</Text>
          </HStack>
        </VStack>
      ) : (
        <Skeleton width="100%" height={28} />
      )}
      <HStack gap={3} wrap="wrap" vAlign="center">
        <TextInput
          label="Search the events"
          isLabelHidden
          placeholder="Search the events"
          size="sm"
          width={320}
          hasClear
          value={search}
          onChange={(next) => {
            setSearch(next)
            setPage(1)
          }}
        />
        <SegmentedControl
          label="View"
          size="sm"
          value={view}
          onChange={(next) => {
            setPage(1)
            setView(next as 'simple' | 'raw')
          }}
        >
          {(data?.views ?? []).map((v) => (
            <SegmentedControlItem key={v.id} value={v.id} label={v.label} />
          ))}
        </SegmentedControl>
        {seg?.narrowed && (
          <Button
            label="Whole run"
            size="sm"
            variant="ghost"
            onClick={() => {
              setPage(1)
              setSegment(null)
            }}
          />
        )}
      </HStack>
      {read.error ? (
        <Failed
          title="The events did not load"
          error={read.error}
          retry={() => void read.refetch()}
        />
      ) : data ? (
        <DisplayRegionPanel
          region={data.region}
          busy={read.isPlaceholderData}
          onPage={(_, next) => setPage(next)}
        />
      ) : (
        <Lines count={6} />
      )}
    </VStack>
  )
}

/** The Behavior activities dialog: Details (one evidence event, "N of M",
 * previous and next) and AI Sigma rule (the run's rules for the
 * behaviour's technique with their gate result). */
function BehaviourDialog({
  runId,
  analyzerId,
  pid,
  behaviour,
  event,
  onEvent,
  onClose,
}: {
  runId: string
  analyzerId: string
  pid: number
  behaviour: string
  event: number
  onEvent: (next: number) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'details' | 'sigma'>('details')
  const read = useQuery({
    ...keepWithin(
      4,
      runViewerBehaviourQuery(runId, analyzerId, pid, behaviour, event),
    ),
  })
  const data = read.data
  // The neighbours belong to the event on screen: not while another loads.
  const step = (to: number | null) => {
    if (to !== null && !read.isPlaceholderData) onEvent(to)
  }
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        padding={4}
        header={
          <AppDialogHeader
            title="Behavior activities"
            subtitle={data ? data.process : `Process ${pid}`}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3} data-viewer-behaviour-dialog={behaviour}>
              <TabList
                value={tab}
                onChange={(next) => setTab(next as 'details' | 'sigma')}
                role="tablist"
                hasDivider
              >
                <Tab
                  value="details"
                  label="Details"
                  panelId="viewer-behaviour-panel"
                />
                <Tab
                  value="sigma"
                  label="AI Sigma rule"
                  panelId="viewer-behaviour-panel"
                />
              </TabList>
              <div id="viewer-behaviour-panel" role="tabpanel">
                {read.error ? (
                  <Failed
                    title="The behaviour did not load"
                    error={read.error}
                    retry={() => void read.refetch()}
                  />
                ) : !data ? (
                  <Lines count={6} />
                ) : tab === 'details' ? (
                  <VStack
                    gap={3}
                    aria-busy={read.isPlaceholderData || undefined}
                  >
                    <Text type="supporting">{data.category}</Text>
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      <Text weight="semibold">{data.title}</Text>
                      <Token
                        size="sm"
                        color={data.tone === 'warning' ? 'orange' : 'gray'}
                        label={data.severity_label}
                      />
                      {data.technique && (
                        <Link href={data.technique.href} isExternalLink>
                          {`${data.technique.id} ${data.technique.name}`}
                        </Link>
                      )}
                    </HStack>
                    <HStack gap={2} vAlign="center">
                      <Button
                        label="Previous"
                        size="sm"
                        variant="secondary"
                        isDisabled={data.prev === null}
                        onClick={() => step(data.prev)}
                      />
                      {read.isPlaceholderData ? (
                        <Skeleton width={72} height={16} />
                      ) : (
                        <Text data-viewer-position>{data.position_text}</Text>
                      )}
                      <Button
                        label="Next"
                        size="sm"
                        variant="secondary"
                        isDisabled={data.next === null}
                        onClick={() => step(data.next)}
                      />
                    </HStack>
                    {/* Another event: its own evidence or none (#688). */}
                    {read.isPlaceholderData ? (
                      <Lines count={6} />
                    ) : (
                      <>
                        <DisplayFacts facts={data.event.facts} />
                        <CodeBlock
                          code={data.event.raw}
                          isWrapped
                          hasCopyButton
                        />
                      </>
                    )}
                  </VStack>
                ) : (
                  <VStack gap={3}>
                    <Text type="supporting">{data.sigma.text}</Text>
                    {data.sigma.rules.map((rule) => (
                      <Panel key={rule.title} title={rule.title}>
                        <VStack gap={2}>
                          <HStack gap={2} vAlign="center" wrap="wrap">
                            {rule.level && (
                              <Token
                                size="sm"
                                color="gray"
                                label={rule.level}
                              />
                            )}
                            <Token
                              size="sm"
                              color={rule.gate_passed ? 'green' : 'gray'}
                              label={
                                rule.gate_passed ? 'Gate passed' : 'Not gated'
                              }
                            />
                          </HStack>
                          <Text type="supporting">{rule.gate_text}</Text>
                          <CodeBlock
                            code={rule.rule}
                            language="yaml"
                            hasCopyButton
                          />
                        </VStack>
                      </Panel>
                    ))}
                  </VStack>
                )}
              </div>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}
