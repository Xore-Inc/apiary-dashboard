// The sandbox run viewer's shell (apiary-dashboard#612, steps 1, 1a and 1b),
// one per sandbox analyzer in the run view: the header (name, hashes, guest
// system, start, run time), the verdict banner, the tags, the actions
// (Results, Download sample, Restart run), the Key findings, the tabs and the
// bottom panel's sections with their counts, and the status line with the
// latest warning. The backend computes and words every value (GET
// /api/v1/workbench/runs/{id}/viewer/{analyzer_id}, and .../results for the
// menu, read when it opens); this file only renders them. The tab, the panel
// view and "only important" are in the URL (?analyzer=&view=&important=1).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import {
  DropdownMenu,
  DropdownMenuDivider,
  DropdownMenuGroup,
  DropdownMenuItem,
} from '@astryxdesign/core/DropdownMenu'
import { Heading } from '@astryxdesign/core/Heading'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { DisplayFacts } from '#/components/DisplayRegions'
import { BrowserPages } from '#/components/RunViewerPages'
import { ProcessTree } from '#/components/RunViewerProcesses'
import { Timeline } from '#/components/RunViewerTimeline'
import { ViewerTable } from '#/components/RunViewerTable'
import type { ViewerTableView } from '#/components/RunViewerTable'
import { runViewerQuery, runViewerResultsQuery } from '#/data/resources'
import type {
  AnalyzerId,
  RunViewer as Viewer,
  RunViewerCount,
  RunViewerFilter,
  RunViewerDetailSection,
  RunViewerView,
} from '#/data/types'
import { setRunChildWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { browserTimeZone } from '#/lib/browserZone'
import { useDataMutation } from '#/lib/mutation'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'

type ViewerSearch = {
  analyzer?: string
  tab?: RunViewerView
  view?: RunViewerView
  important?: boolean
  pid?: number
  detail?: RunViewerDetailSection
  behaviour?: string
  event?: number
}

const TABS: ReadonlyArray<RunViewerView> = ['processes', 'browser', 'actions']

const TAG_COLOR: Record<string, 'blue' | 'purple' | 'gray'> = {
  type: 'gray',
  behaviour: 'purple',
  technique: 'blue',
}
const CELL_COLOR: Record<string, 'red' | 'orange' | 'gray'> = {
  malicious: 'red',
  suspicious: 'orange',
  key: 'gray',
}
const DOT: Record<
  Viewer['status_line']['tone'],
  'error' | 'warning' | 'neutral'
> = {
  error: 'error',
  warning: 'warning',
  info: 'neutral',
}

/** The viewer's place in the URL, and the way to move it. A viewer reads it
 * only when the URL names its analyzer, or names none and it is the first
 * sandbox analyzer of the run. A filter names a tab (processes, browser,
 * actions) or a bottom panel view, and the "only important" switch. */
function useViewerPlace(analyzerId: string, first: boolean) {
  const search: ViewerSearch = useSearch({ strict: false })
  const navigate = useNavigate()
  const mine = search.analyzer ? search.analyzer === analyzerId : first
  const current = {
    tab: mine ? search.tab : undefined,
    view: mine ? search.view : undefined,
    important: mine ? (search.important ?? false) : false,
    pid: mine ? search.pid : undefined,
    detail: mine ? search.detail : undefined,
    behaviour: mine ? search.behaviour : undefined,
    event: mine ? search.event : undefined,
  }
  const go = (next: {
    view?: RunViewerView
    important?: boolean
    pid?: number | null
    detail?: RunViewerDetailSection | null
    behaviour?: string | null
    event?: number | null
  }) => {
    const target = { ...current }
    if (next.view && TABS.includes(next.view)) target.tab = next.view
    else if (next.view) target.view = next.view
    if (next.important !== undefined) target.important = next.important
    if (next.pid !== undefined) target.pid = next.pid ?? undefined
    // Closing the process closes its detail; closing the detail, its dialog.
    if (next.pid === null) next = { ...next, detail: null }
    if (next.detail !== undefined) target.detail = next.detail ?? undefined
    if (next.detail === null) next = { ...next, behaviour: null }
    if (next.behaviour !== undefined) {
      target.behaviour = next.behaviour ?? undefined
      target.event = next.behaviour ? (next.event ?? 1) : undefined
    } else if (next.event !== undefined) target.event = next.event ?? undefined
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        analyzer: analyzerId,
        tab: target.tab,
        view: target.view,
        important: target.important || undefined,
        pid: target.pid,
        detail: target.detail,
        behaviour: target.behaviour,
        event: target.event && target.event > 1 ? target.event : undefined,
      }),
      replace: true,
      resetScroll: false,
    } as never)
  }
  return { ...current, go }
}

/** An administrator's read, like the run's records: for a viewer nothing is
 * fetched or shown. */
export function RunViewer({
  runId,
  analyzerId,
  first,
}: {
  runId: string
  analyzerId: string
  first: boolean
}) {
  const isAdmin = useIsAdmin()
  return isAdmin ? (
    <ViewerRegions runId={runId} analyzerId={analyzerId} first={first} />
  ) : null
}

function ViewerRegions({
  runId,
  analyzerId,
  first,
}: {
  runId: string
  analyzerId: string
  first: boolean
}) {
  const { data, error, refetch } = useQuery(
    runViewerQuery(runId, analyzerId, browserTimeZone()),
  )
  const place = useViewerPlace(analyzerId, first)
  if (error)
    return (
      <Banner
        status="error"
        title="The run viewer did not load"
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
  return (
    <VStack gap={4} data-run-viewer={analyzerId} aria-busy={!data || undefined}>
      {data?.notice && <Banner status="info" title={data.notice} />}
      {data ? <ViewerHeader data={data} /> : <HeaderSkeleton />}
      {data ? (
        <KeyFindings data={data} onFilter={(filter) => place.go(filter)} />
      ) : (
        <Skeleton height={160} />
      )}
      {data ? (
        <ViewerTabs data={data} place={place} />
      ) : (
        <Skeleton height={56} />
      )}
      {data ? (
        <BottomPanel data={data} place={place} />
      ) : (
        <Skeleton height={96} />
      )}
      {data ? (
        data.timeline && <Timeline timeline={data.timeline} />
      ) : (
        <Skeleton height={120} />
      )}
      {data ? <StatusLine data={data} /> : <Skeleton height={20} width={420} />}
    </VStack>
  )
}

function HeaderSkeleton() {
  return (
    <VStack gap={2}>
      <Skeleton height={28} width={360} />
      <Skeleton height={56} />
      <Skeleton height={120} />
    </VStack>
  )
}

function ViewerHeader({ data }: { data: Viewer }) {
  const { header, verdict, tags, links, actions } = data
  return (
    <VStack gap={3} data-viewer-region="header">
      <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Token size="sm" label={header.kind_label} />
          <Heading level={3}>{header.name}</Heading>
        </HStack>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <ResultsMenu runId={data.run_id} analyzerId={data.analyzer_id} />
          <DownloadSample action={actions.download} />
          <RestartRun
            runId={data.run_id}
            analyzerId={data.analyzer_id}
            action={actions.restart}
          />
        </HStack>
      </HStack>
      <Banner
        status={verdict.status}
        title={verdict.label}
        description={verdict.description}
        data-verdict={verdict.level}
      />
      {(tags.length > 0 || links.length > 0) && (
        <HStack gap={2} vAlign="center" wrap="wrap">
          {tags.map((tag) => (
            <Token
              key={`${tag.kind}:${tag.label}`}
              size="sm"
              color={TAG_COLOR[tag.kind] ?? 'gray'}
              label={tag.label}
            />
          ))}
          {links.map((link) => (
            <ActionLink key={link.href} href={link.href}>
              {link.label}
            </ActionLink>
          ))}
        </HStack>
      )}
      <DisplayFacts facts={header.facts} />
    </VStack>
  )
}

function DownloadSample({ action }: { action: Viewer['actions']['download'] }) {
  return action.enabled ? (
    <Button
      label={action.label}
      size="sm"
      variant="secondary"
      href={apiHref(action.href)}
    />
  ) : (
    <Button
      label={action.label}
      size="sm"
      variant="secondary"
      isDisabled
      tooltip={action.reason}
    />
  )
}

function RestartRun({
  runId,
  analyzerId,
  action,
}: {
  runId: string
  analyzerId: string
  action: Viewer['actions']['restart']
}) {
  const setChild = useDataMutation(setRunChildWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [busy, setBusy] = useState(false)
  const restart = async () => {
    setBusy(true)
    try {
      await guard(() =>
        setChild.mutateAsync([runId, analyzerId as AnalyzerId, 'retry']),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <VStack gap={1}>
      <Button
        label={action.label}
        size="sm"
        variant="secondary"
        isDisabled={!action.enabled}
        tooltip={action.enabled ? undefined : action.reason}
        isLoading={busy}
        onClick={() => void restart()}
      />
      {error && (
        <Banner
          status="error"
          title="Not restarted"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
    </VStack>
  )
}

/** The Results menu: its entries are read when it opens, each with the
 * backend's state; an entry that is not available is disabled with the
 * reason. */
function ResultsMenu({
  runId,
  analyzerId,
}: {
  runId: string
  analyzerId: string
}) {
  const [open, setOpen] = useState(false)
  const { data, error } = useQuery({
    ...runViewerResultsQuery(runId, analyzerId),
    enabled: open,
  })
  return (
    <DropdownMenu
      placement="below"
      alignment="end"
      menuWidth={360}
      onOpenChange={setOpen}
      button={{ label: 'Results', size: 'sm', variant: 'primary' }}
    >
      {error ? (
        <DropdownMenuItem
          label="The results did not load"
          description={describeError(error)}
          isDisabled
        />
      ) : !data ? (
        <DropdownMenuItem
          label={<Skeleton height={16} width={240} />}
          isDisabled
        />
      ) : (
        data.groups.map((group, index) => (
          <DropdownMenuGroup key={group.id} title={group.label}>
            {index > 0 && <DropdownMenuDivider />}
            {group.entries.map((entry) =>
              entry.state === 'unavailable' ? (
                <DropdownMenuItem
                  key={entry.id}
                  label={entry.label}
                  description={entry.reason}
                  endContent={
                    <Text type="supporting">{entry.state_label}</Text>
                  }
                  isDisabled
                />
              ) : (
                <DropdownMenuItem
                  key={entry.id}
                  label={entry.label}
                  description={entry.description}
                  endContent={
                    <Text type="supporting">{entry.state_label}</Text>
                  }
                  href={entry.download ? apiHref(entry.href) : entry.href}
                />
              ),
            )}
          </DropdownMenuGroup>
        ))
      )}
    </DropdownMenu>
  )
}

type FindingRow = Viewer['key_findings']['rows'][number]

function KeyFindings({
  data,
  onFilter,
}: {
  data: Viewer
  onFilter: (filter: RunViewerFilter) => void
}) {
  const { key_findings: findings } = data
  return (
    <Panel title={`Key findings: ${findings.title}`}>
      <VStack gap={2} data-viewer-region="key-findings">
        <Table
          data={findings.rows}
          idKey="id"
          density="compact"
          columns={[
            {
              key: 'label',
              header: 'Category',
              width: proportional(2),
              renderCell: (row: FindingRow) => (
                <Text weight="semibold">{row.label}</Text>
              ),
            },
            ...findings.columns.map((column, index) => ({
              key: column.id,
              header: column.label,
              width: pixel(120),
              renderCell: (row: FindingRow) => {
                const cell = row.cells[index]
                if (!cell.filter)
                  return <Text type="supporting">{cell.count_text}</Text>
                const filter = cell.filter
                return (
                  <Token
                    size="sm"
                    color={CELL_COLOR[cell.class] ?? 'gray'}
                    label={cell.count_text}
                    description={`${column.label} ${row.label}: show them`}
                    onClick={() => onFilter(filter)}
                  />
                )
              },
            })),
          ]}
        />
        {findings.rows.map((row) =>
          row.note ? (
            <Text
              key={row.id}
              type="supporting"
            >{`${row.label}: ${row.note}`}</Text>
          ) : null,
        )}
      </VStack>
    </Panel>
  )
}

type Place = ReturnType<typeof useViewerPlace>

/** What a tab or panel view holds, until its rows land (dash#612 steps 4–5):
 * the backend's count and its note, or the "No data" state. */
function ViewNote({ count }: { count: RunViewerCount }) {
  if (count.count === 0)
    return (
      <VStack gap={0} data-viewer-empty={count.id}>
        <Text weight="semibold">No data</Text>
        {count.note && <Text type="supporting">{count.note}</Text>}
      </VStack>
    )
  return count.note ? <Text type="supporting">{count.note}</Text> : null
}

function ViewerTabs({ data, place }: { data: Viewer; place: Place }) {
  const selected = data.tabs.find((tab) => tab.id === place.tab) ?? data.tabs[0]
  return (
    <VStack gap={2} data-viewer-region="tabs">
      <TabList
        value={selected.id}
        onChange={(view) => place.go({ view: view as RunViewerView })}
        hasDivider
      >
        {data.tabs.map((tab) => (
          <Tab key={tab.id} value={tab.id} label={tab.title} />
        ))}
      </TabList>
      {selected.id === 'processes' && data.job ? (
        <ProcessTree
          runId={data.run_id}
          analyzerId={data.analyzer_id}
          important={place.important}
          onImportant={(important) => place.go({ important })}
          pid={place.pid}
          onPid={(pid) => place.go({ pid })}
          detail={place.detail}
          behaviour={place.behaviour}
          event={place.event}
          onDetail={(next) => place.go(next)}
        />
      ) : selected.id === 'browser' && data.job && selected.count > 0 ? (
        <BrowserPages
          key="browser"
          runId={data.run_id}
          analyzerId={data.analyzer_id}
          important={place.important}
        />
      ) : selected.id === 'actions' && data.job ? (
        <ViewerTable
          key="behaviours"
          runId={data.run_id}
          analyzerId={data.analyzer_id}
          view="behaviours"
          important={place.important}
        />
      ) : (
        <ViewNote count={selected} />
      )}
    </VStack>
  )
}

function BottomPanel({ data, place }: { data: Viewer; place: Place }) {
  const section =
    data.panel.find((s) => s.tabs.some((tab) => tab.id === place.view)) ??
    data.panel[0]
  const current =
    section.tabs.find((tab) => tab.id === place.view) ?? section.tabs[0]
  return (
    <Panel title="Network, files and debug output">
      <VStack gap={2} data-viewer-region="panel">
        <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
          <SegmentedControl
            label="Panel section"
            value={section.id}
            onChange={(id) => {
              const next = data.panel.find((s) => s.id === id)
              if (next) place.go({ view: next.tabs[0].id as RunViewerView })
            }}
          >
            {data.panel.map((s) => (
              <SegmentedControlItem key={s.id} value={s.id} label={s.label} />
            ))}
          </SegmentedControl>
          <Switch
            label="Only important"
            value={place.important}
            onChange={(important) => place.go({ important })}
          />
        </HStack>
        <TabList
          value={current.id}
          onChange={(view) => place.go({ view: view as RunViewerView })}
          size="sm"
          hasDivider
        >
          {section.tabs.map((tab) => (
            <Tab key={tab.id} value={tab.id} label={tab.title} />
          ))}
        </TabList>
        {data.job ? (
          <ViewerTable
            key={current.id}
            runId={data.run_id}
            analyzerId={data.analyzer_id}
            view={current.id as ViewerTableView}
            important={place.important}
          />
        ) : (
          <ViewNote count={current} />
        )}
      </VStack>
    </Panel>
  )
}

function StatusLine({ data }: { data: Viewer }) {
  const line = data.status_line
  return (
    <HStack gap={2} vAlign="center" wrap="wrap" data-viewer-region="status">
      <StatusDot variant={DOT[line.tone]} label={line.tone} />
      {line.offset && <Text type="code">{line.offset}</Text>}
      {line.process && <Text type="supporting">{line.process}</Text>}
      <Text>{line.text}</Text>
    </HStack>
  )
}
