// The live workspace's right panel (APIARY#4338): the target and its guest,
// the session timer with Add time and Stop, who drives (take control, hand
// back), CPU and memory, and the Processes / Browser data / Actions tabs.
import { useEffect, useMemo, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { ActionLink } from '#/components/ActionLink'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { Panel } from '#/components/DashboardBlocks'
import { Sparkline } from '#/components/charts'
import { attackTechniquesQuery } from '#/data/resources'
import { liveControlWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { formatBytes, formatNumber } from '#/lib/format'
import { connRows, countdown, fileTechniques, httpRows, indicatorsOf, isInstrumentation, matches, procRows, processTree, startOf, techniquesOf, timeshift } from '#/lib/liveWorkspace'
import type { Indicator, ProcRow, SourceState, TechniqueHit, WorkspaceState } from '#/lib/liveWorkspace'
import { useDataMutation } from '#/lib/mutation'
import { usePageQuery } from '#/lib/query'

const ROUTE_LABEL: Record<string, string> = { 'windows-sandbox': 'Windows', 'linux-sandbox': 'Linux', cape: 'CAPE (Windows)' }
const INDICATOR_LABEL: Record<Indicator, string> = {
  network: 'network',
  script: 'script',
  persistence: 'persistence',
  'tmp-exec': 'runs from temp',
  discovery: 'discovery',
  evasion: 'evasion',
  permissions: 'permissions',
  privilege: 'privilege',
}
const INDICATOR_COLOR: Partial<Record<Indicator, 'red' | 'orange' | 'blue'>> = { persistence: 'red', evasion: 'red', 'tmp-exec': 'orange', network: 'orange', privilege: 'red', script: 'blue' }

export function SourceGap({ source }: { source: SourceState | undefined }) {
  if (!source || source.live) return source?.note ? <Text type="supporting">{source.note}</Text> : null
  return <Banner status="info" title="Not live for this run" description={source.reason} />
}

/** Ticks once a second while mounted. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function RunFacts({ s, target }: { s: WorkspaceState; target: string }) {
  const route = s.hello?.route ?? s.grant?.analyzerId ?? ''
  const start = startOf(s)
  return (
    <MetadataList orientation="vertical">
      <MetadataListItem label="Target">{target || '—'}</MetadataListItem>
      <MetadataListItem label="Guest">
        <Token size="sm" label={ROUTE_LABEL[route] ?? (route || '—')} />
      </MetadataListItem>
      <MetadataListItem label="Started">{start ? new Date(start * 1000).toLocaleTimeString() : 'Starting'}</MetadataListItem>
      <MetadataListItem label="Control">{(s.control?.controlMode || s.grant?.controlMode || 'automatic').replace(/^./, (c) => c.toUpperCase())}</MetadataListItem>
      {s.grant?.automationProfile && <MetadataListItem label="Automation profile">{s.grant.automationProfile.name}</MetadataListItem>}
    </MetadataList>
  )
}

const EXTEND_STEPS = [60, 120, 300]

export function SessionControls({ s }: { s: WorkspaceState }) {
  const now = useNow()
  const control = useDataMutation(liveControlWrite())
  const [error, setError] = useState('')
  const [step, setStep] = useState('120')
  const c = s.control
  const grant = s.grant
  const run = grant?.runId ?? s.hello?.run ?? ''
  const route = grant?.analyzerId ?? s.hello?.route ?? ''
  const endsBy = c?.endsBy || (s.hello ? s.hello.endsBy : 0)
  const controllable = Boolean(c?.controllable && grant?.mayControl && !s.ended)
  const left = c ? Math.max(0, (c.capEndsBy || 0) - (c.endsBy || 0)) : 0
  const act = (action: 'take' | 'release' | 'extend' | 'stop', seconds = 0) => {
    setError('')
    control.mutateAsync([run, route, action, seconds]).catch((failure: unknown) => setError(describeError(failure)))
  }
  const steps = EXTEND_STEPS.filter((n) => n <= Math.min(left, grant?.extendMaxSeconds ?? 0))
  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <VStack gap={0}>
          <Text type="supporting">{c?.controllable ? 'Session ends in' : 'About'}</Text>
          <Text type="display-3" weight="semibold">{s.ended ? '0:00' : endsBy ? countdown(endsBy, now) : '—'}</Text>
        </VStack>
        {c?.stopping && <Token size="sm" color="blue" label="stopping" />}
      </HStack>
      {c?.controllable && <Text type="supporting">{`Up to ${countdown(c.capEndsBy, c.endsBy)} more can be added.`}</Text>}
      {!c?.controllable && !s.ended && <Text type="supporting">Automatic runs keep the duration they were started with; Add time and Stop are for manual and hybrid runs.</Text>}
      {controllable ? (
        <VStack gap={2}>
          <HStack gap={2} wrap="wrap" vAlign="end">
            <Selector
              label="Add"
              size="sm"
              options={steps.length ? steps.map((n) => ({ value: String(n), label: n >= 60 ? `${n / 60} min` : `${n} s` })) : [{ value: '0', label: 'Cap reached' }]}
              value={steps.length ? (steps.includes(Number(step)) ? step : String(steps[0])) : '0'}
              onChange={(v) => v && setStep(v)}
              isDisabled={!steps.length}
            />
            <Button label="Add time" size="sm" variant="secondary" isDisabled={!steps.length || c?.stopping} onClick={() => act('extend', steps.includes(Number(step)) ? Number(step) : steps[0])} />
            <Button label="Stop" size="sm" variant="secondary" isDisabled={c?.stopping} onClick={() => act('stop')} />
          </HStack>
          {s.hello?.interactive && (
            <HStack gap={2} wrap="wrap" vAlign="center">
              {c?.mode === 'analyst' ? (
                <Button label="Hand back to automation" size="sm" variant="primary" isDisabled={c.stopping} onClick={() => act('release')} />
              ) : (
                <Button label="Take control" size="sm" variant="primary" isDisabled={c?.stopping} onClick={() => act('take')} />
              )}
              <Text type="supporting">
                {c?.mode === 'analyst'
                  ? `You drive. After ${formatNumber(c.idleFallback)} s without input the automation takes over.`
                  : 'The automation drives; your mouse and keyboard wait until you take control.'}
              </Text>
            </HStack>
          )}
        </VStack>
      ) : (
        c?.controllable && !grant?.mayControl && <Text type="supporting">Only the run's owner or an admin controls this run; you watch it.</Text>
      )}
      {error && <Banner status="error" title="The sandbox host refused" description={error} />}
    </VStack>
  )
}

export function GuestStats({ s }: { s: WorkspaceState }) {
  const cpu = s.stats.map((p) => p.cpu ?? 0)
  const rss = s.stats.map((p) => (p.rssKib ?? 0) / 1024)
  const last = s.stats.at(-1)
  if (!s.hello?.sources.stats.live && !s.stats.length) return <SourceGap source={s.hello?.sources.stats} />
  return (
    <HStack gap={4} wrap="wrap">
      <VStack gap={1}>
        <Text type="supporting">{`CPU ${last?.cpu === null || last?.cpu === undefined ? '—' : `${last.cpu.toFixed(0)} %`}`}</Text>
        <Sparkline data={cpu.length ? cpu : [0]} />
      </VStack>
      <VStack gap={1}>
        <Text type="supporting">{`Memory held on the host ${last?.rssKib ? formatBytes(last.rssKib * 1024) : "—"}`}</Text>
        <Sparkline data={rss.length ? rss : [0]} />
      </VStack>
    </HStack>
  )
}

type SideTab = 'processes' | 'browser' | 'actions'

export function SideTabs({ s }: { s: WorkspaceState }) {
  const [tab, setTab] = useState<SideTab>('processes')
  const procCount = s.procOrder.length
  return (
    <VStack gap={3}>
      <TabList value={tab} onChange={(v) => setTab(v as SideTab)} size="sm">
        <Tab value="processes" label={`Processes (${formatNumber(procCount)})`} />
        <Tab value="browser" label="Browser data" />
        <Tab value="actions" label={`Actions (${formatNumber(s.actions.length)})`} />
      </TabList>
      {tab === 'processes' && <Processes s={s} />}
      {tab === 'browser' && <BrowserData s={s} />}
      {tab === 'actions' && <Actions s={s} />}
    </VStack>
  )
}

function Processes({ s }: { s: WorkspaceState }) {
  const [filter, setFilter] = useState('')
  const [onlyImportant, setOnlyImportant] = useState(false)
  const [picked, setPicked] = useState<ProcRow | null>(null)
  const nodes = useMemo(() => processTree(s, filter, onlyImportant), [s, filter, onlyImportant])
  if (!s.hello?.sources.processes.live && !procCountOf(s)) return <SourceGap source={s.hello?.sources.processes} />
  const items = toItems(nodes, setPicked)
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <TextInput label="Filter processes" isLabelHidden placeholder="PID or name" value={filter} onChange={setFilter} size="sm" />
        <Switch label="Only important" value={onlyImportant} onChange={setOnlyImportant} size="sm" />
      </HStack>
      <Text type="supporting">New processes since the guest monitor started (from its process table, once a second).</Text>
      {items.length ? <TreeList items={items} density="compact" /> : <Text type="supporting">No processes match yet.</Text>}
      <ProcessDetails proc={picked} s={s} onClose={() => setPicked(null)} />
    </VStack>
  )
}

const procCountOf = (s: WorkspaceState) => s.procOrder.length

function toItems(nodes: ReturnType<typeof processTree>, open: (p: ProcRow) => void): TreeListItemData[] {
  // Rebuild nesting from the depth-first list.
  const root: TreeListItemData[] = []
  const stack: Array<{ depth: number; item: TreeListItemData }> = []
  for (const node of nodes) {
    const p = node.proc
    const item: TreeListItemData = {
      id: String(p.pid),
      label: (
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text weight="semibold">{p.name || 'unnamed'}</Text>
          <Text type="code">{`pid ${p.pid}`}</Text>
          {p.exited !== null && <Token size="sm" label="exited" />}
          {isInstrumentation(p) && <Token size="sm" label="sandbox tooling" />}
          {node.indicators.map((i) => (
            <Token key={i} size="sm" color={INDICATOR_COLOR[i] ?? 'gray'} label={INDICATOR_LABEL[i]} />
          ))}
        </HStack>
      ),
      description: p.cmd,
      isExpanded: true,
      onClick: () => open(p),
    }
    while (stack.length && stack[stack.length - 1].depth >= node.depth) stack.pop()
    const parent = stack.at(-1)
    if (parent) parent.item.children = [...(parent.item.children ?? []), item]
    else root.push(item)
    stack.push({ depth: node.depth, item })
  }
  return root
}

function ProcessDetails({ proc, s, onClose }: { proc: ProcRow | null; s: WorkspaceState; onClose: () => void }) {
  const hits: TechniqueHit[] = proc ? techniquesOf(proc) : []
  const ids = hits.map((h) => h.id)
  const known = usePageQuery(ids.length ? attackTechniquesQuery(ids) : undefined)
  if (!proc) return null
  const children = procRows(s).filter((p) => p.ppid === proc.pid)
  const validated = hits.flatMap((h) => {
    const t = known?.find((k) => k.id === h.id)
    return t ? [{ ...h, name: t.name, url: t.url, tactics: t.tactics }] : []
  })
  const indicators = indicatorsOf(proc)
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={<AppDialogHeader title={`${proc.name} (pid ${proc.pid})`} hasDivider={false} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              <MetadataList orientation="vertical">
                <MetadataListItem label="Command line">
                  <Text type="code">{proc.cmd}</Text>
                </MetadataListItem>
                <MetadataListItem label="Executable">{proc.exe || '—'}</MetadataListItem>
                <MetadataListItem label="Working directory">{proc.cwd || '—'}</MetadataListItem>
                <MetadataListItem label="Parent">{`pid ${proc.ppid}${s.procs[proc.ppid] ? ` (${s.procs[proc.ppid]?.name ?? ''})` : ''}`}</MetadataListItem>
                <MetadataListItem label="User">{proc.uid === 0 ? 'root (0)' : proc.uid >= 0 ? String(proc.uid) : '—'}</MetadataListItem>
                <MetadataListItem label="Seen">{`${timeshift(proc.t, startOf(s))}${proc.exited ? `, exited ${timeshift(proc.exited, startOf(s))}` : ''}`}</MetadataListItem>
                <MetadataListItem label="Children">{children.length ? children.map((c) => `${c.name} (${c.pid})`).join(', ') : 'none'}</MetadataListItem>
              </MetadataList>
              <HStack gap={2} wrap="wrap">
                {indicators.length ? indicators.map((i) => <Token key={i} size="sm" color={INDICATOR_COLOR[i] ?? 'gray'} label={INDICATOR_LABEL[i]} />) : <Text type="supporting">No indicators in its command line.</Text>}
              </HStack>
              <Text weight="semibold">MITRE ATT&CK, from this process's observed command line</Text>
              {validated.length ? (
                <Table
                  data={validated.map((v) => ({ ...v, rowId: v.id }))}
                  idKey="rowId"
                  density="compact"
                  columns={[
                    { key: 'id', header: 'Technique', width: pixel(110), renderCell: (v) => <ActionLink href={v.url || `https://attack.mitre.org/techniques/${v.id.replace('.', '/')}/`}>{v.id}</ActionLink> },
                    { key: 'name', header: 'Name', width: proportional(1), renderCell: (v) => <Text>{v.name}</Text> },
                    { key: 'evidence', header: 'Observed', width: proportional(2), renderCell: (v) => <Text type="code">{v.evidence}</Text> },
                  ]}
                />
              ) : (
                <Text type="supporting">{hits.length && !known ? 'Checking the techniques against the ATT&CK knowledge index…' : 'No technique follows from what this process was seen doing.'}</Text>
              )}
              <Text type="supporting">Only ids the ATT&CK knowledge index defines are listed; behaviour the monitor cannot attribute to a process (file writes) is on the Files tab.</Text>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

function BrowserData({ s }: { s: WorkspaceState }) {
  const source = s.hello?.sources.browser
  const pages = httpRows(s).filter((r) => /text\/html/i.test(r.contentType) || r.reqHeaders.some((h) => h.name.toLowerCase() === 'accept' && /text\/html/.test(h.value)))
  const hosts = [...new Set(connRows(s).map((c) => c.sni).filter(Boolean))]
  if (!source?.live) return <SourceGap source={source} />
  return (
    <VStack gap={3}>
      <SourceGap source={source} />
      <Text weight="semibold">{`Pages (${formatNumber(pages.length)})`}</Text>
      {pages.length ? (
        <Table
          data={pages.map((p) => ({ ...p, rowId: p.id }))}
          idKey="rowId"
          density="compact"
          columns={[
            { key: 't', header: 'Time', width: pixel(80), renderCell: (p) => <Text type="code">{timeshift(p.t, startOf(s))}</Text> },
            { key: 'status', header: 'Status', width: pixel(64), renderCell: (p) => <Text type="code">{p.status ? String(p.status) : '…'}</Text> },
            { key: 'url', header: 'URL', width: proportional(1), renderCell: (p) => <Text type="code">{p.url}</Text> },
          ]}
        />
      ) : (
        <Text type="supporting">No page loads in the plaintext traffic yet.</Text>
      )}
      <Text weight="semibold">{`TLS sites (${formatNumber(hosts.length)})`}</Text>
      <Text type="code">{hosts.length ? hosts.join('\n') : 'None yet.'}</Text>
    </VStack>
  )
}

function Actions({ s }: { s: WorkspaceState }) {
  const [filter, setFilter] = useState('')
  const rows = s.actions.filter((a) => matches(filter, a.action, a.actor, JSON.stringify(a.detail)))
  if (!s.hello?.sources.actions.live && !s.actions.length) return <SourceGap source={s.hello?.sources.actions} />
  return (
    <VStack gap={2}>
      <TextInput label="Filter actions" isLabelHidden placeholder="Action or who" value={filter} onChange={setFilter} size="sm" />
      {s.hello?.route === 'windows-sandbox' && <Text type="supporting">Steps the automation takes inside the Windows guest (clicks, documents opened) are read when the run ends and appear in the report; this list has the session's control actions.</Text>}
      {rows.length ? (
        <Table
          data={rows}
          idKey="id"
          density="compact"
          columns={[
            { key: 't', header: 'Time', width: pixel(80), renderCell: (a) => <Text type="code">{timeshift(a.t, startOf(s))}</Text> },
            { key: 'by', header: 'By', width: pixel(96), renderCell: (a) => <Token size="sm" color={a.by === 'analyst' ? 'orange' : a.by === 'automation' ? 'green' : 'gray'} label={a.by === 'analyst' ? a.actor : a.by} /> },
            { key: 'action', header: 'Action', width: proportional(1), renderCell: (a) => <Text>{actionText(a.action, a.detail)}</Text> },
          ]}
        />
      ) : (
        <Text type="supporting">No actions yet.</Text>
      )}
    </VStack>
  )
}

export function actionText(action: string, d: Record<string, unknown>): string {
  switch (action) {
    case 'session':
      return `Session started (${String(d.control_mode)}; ${String(d.drives)} drives${d.extend_max ? `; up to ${String(d.extend_max)} s may be added` : ''})`
    case 'extend':
      return `Added ${String(d.seconds)} s`
    case 'stop':
      return `Stop (${String(d.reason)})`
    case 'take-control':
      return 'Took control'
    case 'hand-back':
      return 'Handed control back to the automation'
    case 'idle-fallback':
      return `No input for ${String(d.idle_seconds)} s: the automation took over`
    case 'refused':
      return `Refused ${String(d.request)}: ${String(d.reason)}`
    case 'session-end':
      return `Session ended (${String(d.reason)})`
    default:
      return action
  }
}

/** Behaviour of the whole run that no process carries (file writes). */
export function RunTechniques({ s }: { s: WorkspaceState }) {
  const hits = fileTechniques(s.files)
  const known = usePageQuery(hits.length ? attackTechniquesQuery(hits.map((h) => h.id)) : undefined)
  const shown = hits.filter((h) => known?.some((k) => k.id === h.id))
  if (!shown.length) return null
  return (
    <Panel title="Run behaviour (files)">
      <VStack gap={1}>
        {shown.map((h) => (
          <HStack key={h.id} gap={2} wrap="wrap" vAlign="center">
            <Token size="sm" color="orange" label={h.id} />
            <Text>{known?.find((k) => k.id === h.id)?.name}</Text>
            <Text type="supporting">{h.evidence}</Text>
          </HStack>
        ))}
      </VStack>
    </Panel>
  )
}
