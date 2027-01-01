// The sandbox run viewer's shell (apiary-dashboard#612, steps 1, 1a and 1b),
// one per sandbox analyzer in the run view: the header (name, hashes, guest
// system, start, run time), the verdict banner, the tags, the actions
// (Results, Download sample, Run again), the Key findings, the tabs and the
// bottom panel's sections with their counts, and the status line with the
// latest warning. The backend computes and words every value (GET
// /api/v1/workbench/runs/{id}/viewer/{analyzer_id}, and .../results for the
// menu, read when it opens); this file only renders them. The tab, the panel
// view and "only important" are in the URL (?analyzer=&view=&important=1).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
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
import { useReturnFocus } from '#/components/DetailRegion'
import { ProcessDetail } from '#/components/RunViewerProcessDetail'
import { viewerSearch } from '#/components/payloadRunsArgs'
import { DisplayFacts } from '#/components/DisplayRegions'
import { RunViewerNavigation } from '#/components/RunViewerNavigation'
import { BrowserPages } from '#/components/RunViewerPages'
import { RunAgain } from '#/components/RunAgain'
import { RunCoverage } from '#/components/RunCoverage'
import { ProcessTree } from '#/components/RunViewerProcesses'
import { Timeline } from '#/components/RunViewerTimeline'
import { ViewerTable } from '#/components/RunViewerTable'
import type { ViewerTableView } from '#/components/RunViewerTable'
import { runViewerQuery, runViewerResultsQuery } from '#/data/resources'
import type {
  RunViewer as Viewer,
  RunViewerCount,
  RunViewerFilter,
  RunViewerView,
} from '#/data/types'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { browserTimeZone } from '#/lib/browserZone'
import { nextPlace } from '#/lib/runViewerPlace'
import type { ViewerPlace, ViewerStep } from '#/lib/runViewerPlace'
import { useIsAdmin } from '#/lib/session'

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
 * sandbox analyzer of the run. Opening a record is a step in the browser's
 * history (`open`), so Back leads to the list as it was; `back` takes that
 * step back, or closes the record of a link opened directly. */
function useViewerPlace(analyzerId: string, first: boolean) {
  const { analyzer, ...search }: ReturnType<typeof viewerSearch> = useSearch({
    strict: false,
    select: viewerSearch,
  })
  const navigate = useNavigate()
  const router = useRouter()
  const mine = analyzer ? analyzer === analyzerId : first
  const current: ViewerPlace = mine ? search : {}
  const move = (step: ViewerStep, push: boolean) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...viewerSearch({}),
        ...nextPlace(current, step),
        analyzer: analyzerId,
      }),
      state: push
        ? (prev: object) => ({ ...prev, viewerStep: true })
        : (prev: object) => prev,
      replace: !push,
      resetScroll: false,
    } as never)
  return {
    ...current,
    go: (step: ViewerStep) => move(step, false),
    open: (step: ViewerStep) => move(step, true),
    back: (closed: ViewerStep) =>
      'viewerStep' in router.state.location.state
        ? router.history.back()
        : move(closed, false),
  }
}

export type Place = ReturnType<typeof useViewerPlace>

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
  const detail =
    place.pid !== undefined && place.detail
      ? { pid: place.pid, section: place.detail }
      : undefined
  useReturnFocus(detail?.pid, () => '[data-viewer-more-info]')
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
      {data?.job && detail ? (
        <ProcessDetail
          runId={runId}
          analyzerId={analyzerId}
          pid={detail.pid}
          section={detail.section}
          place={place}
        />
      ) : data ? (
        <>
          <KeyFindings data={data} onFilter={place.go} />
          <RunCoverage rows={data.coverage} />
          <ViewerTabs data={data} place={place} />
          <BottomPanel data={data} place={place} />
          {data.timeline && <Timeline timeline={data.timeline} />}
        </>
      ) : (
        [160, 56, 96, 120].map((height) => (
          <Skeleton key={height} height={height} />
        ))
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
          <RunAgain
            runId={data.run_id}
            analyzerId={data.analyzer_id}
            label={actions.restart.label}
            blocked={actions.restart.reason}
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
          place={place}
        />
      ) : selected.id === 'browser' && data.job && selected.count > 0 ? (
        <BrowserData
          // Another run starts with its own search and page.
          key={`browser:${data.run_id}:${data.analyzer_id}`}
          runId={data.run_id}
          analyzerId={data.analyzer_id}
          place={place}
        />
      ) : selected.id === 'actions' && data.job ? (
        <ViewerTable
          key="behaviours"
          runId={data.run_id}
          analyzerId={data.analyzer_id}
          view="behaviours"
          important={place.important ?? false}
          filter={{ q: place.tq, page: place.tp }}
          onFilter={({ q, page }) => place.go({ tq: q, tp: page })}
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
            value={place.important ?? false}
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
            important={place.important ?? false}
            filter={{ q: place.vq, page: place.vp }}
            onFilter={({ q, page }) => place.go({ vq: q, vp: page })}
            place={place}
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

/** The Browser data tab: the pages, or the steps between them (#735). */
function BrowserData({
  runId,
  analyzerId,
  place,
}: {
  runId: string
  analyzerId: string
  place: Place
}) {
  return (
    <VStack gap={3}>
      <HStack>
        <SegmentedControl
          label="Browser data view"
          size="sm"
          value={place.nav ?? 'pages'}
          onChange={(value) =>
            place.go({ nav: value === 'pages' ? null : (value as 'tree') })
          }
        >
          <SegmentedControlItem value="pages" label="Pages" />
          <SegmentedControlItem value="tree" label="How they were reached" />
          <SegmentedControlItem value="time" label="In order of time" />
        </SegmentedControl>
      </HStack>
      {place.nav ? (
        <RunViewerNavigation
          runId={runId}
          analyzerId={analyzerId}
          order={place.nav}
          selected={place.visit}
          onSelect={(visit) => place.open({ visit })}
          onClose={() => place.go({ visit: null })}
        />
      ) : (
        <BrowserPages
          runId={runId}
          analyzerId={analyzerId}
          important={place.important ?? false}
        />
      )}
    </VStack>
  )
}
