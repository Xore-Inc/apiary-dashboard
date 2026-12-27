// The live workspace's right column (APIARY#4338, addenda 2 and 3): narrow and
// dense. The threat banner with the key findings; the target (copy), its mode,
// the guest, start and total or remaining time; tags and indicator icons from
// observed behaviour; Results and Run again; while live, the session timer with
// Add time and Stop and who drives; CPU and RAM as bars over the run; and the
// Processes / Browser data / Actions tabs with counts and one search box.
import { actionText } from '#/lib/runActions'
import { useEffect, useMemo, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Thumbnail } from '@astryxdesign/core/Thumbnail'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import {
  ArrowPathRoundedSquareIcon,
  ClipboardDocumentIcon,
  CodeBracketIcon,
  CommandLineIcon,
  DocumentArrowDownIcon,
  EyeSlashIcon,
  GlobeAltIcon,
  KeyIcon,
  MagnifyingGlassIcon,
  ShieldExclamationIcon,
} from '@heroicons/react/24/outline'
import type { ComponentType, SVGProps } from 'react'
import { ActionLink } from '#/components/ActionLink'
import { EChart } from '#/components/EChart'
import { artifactHref } from '#/data/runArtifacts'
import { useIsAdmin } from '#/lib/session'
import { liveControlWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import type { ChartTheme } from '#/lib/chartTheme'
import { formatBytes, formatNumber } from '#/lib/format'
import type { BehaviourTag } from '#/lib/behaviourTags'
import {
  countdown,
  httpRows,
  isInstrumentation,
  matches,
  processTree,
  startOf,
  timeshift,
} from '#/lib/liveWorkspace'
import type {
  Indicator,
  ProcessCounts,
  Sources,
  ProcRow,
  SourceState,
  WorkspaceState,
} from '#/lib/liveWorkspace'
import { useDataMutation } from '#/lib/mutation'
import { VERDICT_PILL } from '#/lib/webPages'
import type { WebPages } from '#/lib/webPages'
import { resourceBarsOption } from '#/lib/workspaceCharts'
import type { RunVerdict } from './WorkspaceTopBar'

export const INDICATOR_LABEL: Record<Indicator, string> = {
  network: 'network',
  script: 'script',
  persistence: 'persistence',
  'tmp-exec': 'runs from temp',
  discovery: 'discovery',
  evasion: 'evasion',
  permissions: 'permissions',
  privilege: 'privilege',
}
export const INDICATOR_COLOR: Partial<
  Record<Indicator, 'red' | 'orange' | 'blue'>
> = {
  persistence: 'red',
  evasion: 'red',
  'tmp-exec': 'orange',
  network: 'orange',
  privilege: 'red',
  script: 'blue',
}
const INDICATOR_ICON: Record<
  Indicator,
  ComponentType<SVGProps<SVGSVGElement>>
> = {
  network: GlobeAltIcon,
  script: CodeBracketIcon,
  persistence: ArrowPathRoundedSquareIcon,
  'tmp-exec': CommandLineIcon,
  discovery: MagnifyingGlassIcon,
  evasion: EyeSlashIcon,
  permissions: KeyIcon,
  privilege: ShieldExclamationIcon,
}

export function SourceGap({ source }: { source: SourceState | undefined }) {
  if (!source || source.live)
    return source?.note ? <Text type="supporting">{source.note}</Text> : null
  return (
    <Banner
      status="info"
      title="Not recorded for this run"
      description={source.reason}
    />
  )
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

/** No threats / Suspicious / Malicious activity, with what the run showed. */
export function ThreatBanner({
  verdict,
  findings,
}: {
  verdict: RunVerdict
  findings: string[]
}) {
  const status =
    verdict.color === 'red'
      ? 'error'
      : verdict.color === 'orange'
        ? 'warning'
        : verdict.color === 'green'
          ? 'success'
          : 'info'
  return (
    <Banner status={status} title={verdict.label} collapsible={false}>
      {findings.length ? (
        <VStack gap={1}>
          <Text weight="semibold">Key findings</Text>
          {findings.slice(0, 5).map((f) => (
            <Text key={f} type="supporting">
              {f}
            </Text>
          ))}
        </VStack>
      ) : (
        <Text type="supporting">Nothing notable observed so far.</Text>
      )}
    </Banner>
  )
}

const OS_LABEL: Partial<Record<string, string>> = {
  win11: 'Windows 11 64-bit',
  win10: 'Windows 10 64-bit',
  ubuntu: 'Ubuntu 26.04 64-bit',
  'debian-arm64': 'Debian 13 ARM64',
  android14: 'Android 14',
}
const ROUTE_OS: Partial<Record<string, string>> = {
  'windows-sandbox': 'Windows 64-bit',
  'linux-sandbox': 'Linux 64-bit',
  cape: 'Windows (CAPE)',
}

export function RunHeader({
  s,
  target,
  mode,
  guestImage,
  startedAt,
  totalSeconds,
  finished,
}: {
  s: WorkspaceState
  target: string
  mode: string
  guestImage: string
  startedAt: number
  totalSeconds: number
  finished: boolean
}) {
  const now = useNow()
  const [copied, setCopied] = useState(false)
  const route = s.hello?.route ?? s.grant?.analyzerId ?? ''
  const endsBy = s.control?.endsBy || s.hello?.endsBy || 0
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(target)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  const time =
    finished || s.hello?.recorded
      ? totalSeconds
        ? `Total ${countdown(startedAt + totalSeconds, startedAt)}`
        : 'Finished'
      : endsBy
        ? `Remaining ${countdown(endsBy, now)}`
        : 'Starting'
  return (
    <VStack gap={1}>
      <HStack gap={1} vAlign="center">
        <StackItem size="fill">
          <Text type="code" maxLines={1}>
            {target || '—'}
          </Text>
        </StackItem>
        <IconButton
          label={copied ? 'Copied' : 'Copy the target'}
          tooltip={copied ? 'Copied' : 'Copy'}
          icon={<ClipboardDocumentIcon />}
          size="sm"
          variant="ghost"
          onClick={() => void copy()}
          isDisabled={!target}
        />
      </HStack>
      <HStack gap={1} vAlign="center" wrap="wrap">
        <Token size="sm" label={mode} />
        <Token
          size="sm"
          label={OS_LABEL[guestImage] ?? ROUTE_OS[route] ?? (route || 'guest')}
        />
        <Text type="supporting">
          {startedAt ? new Date(startedAt * 1000).toLocaleString() : 'Starting'}
        </Text>
        <Text type="supporting">{time}</Text>
        {!finished && !s.hello?.recorded && s.control?.rebootAllowance ? (
          <Text type="supporting">
            {`+${formatNumber(s.control.rebootAllowance)} s for the automation's reboot`}
          </Text>
        ) : null}
      </HStack>
    </VStack>
  )
}

/** Tags and indicator icons from what the run was seen doing, never guessed
 * (APIARY#4400: the sample's own process tree only). One entry per tag: a tag an
 * indicator also names (persistence, network tools) carries the indicator's icon. */
export function TagsAndIndicators({ tags }: { tags: BehaviourTag[] }) {
  if (!tags.length) return null
  return (
    <HStack gap={1} wrap="wrap" vAlign="center">
      {tags.map((t) => (
        <Token
          key={t.key}
          size="sm"
          color={t.color}
          icon={
            t.indicator ? (
              <Icon icon={INDICATOR_ICON[t.indicator]} size="sm" />
            ) : undefined
          }
          label={t.label}
        />
      ))}
    </HStack>
  )
}

const EXTEND_STEPS = [60, 120, 300]

export function SessionControls({ s }: { s: WorkspaceState }) {
  const control = useDataMutation(liveControlWrite())
  const [error, setError] = useState('')
  const [step, setStep] = useState('120')
  const c = s.control
  const grant = s.grant
  const run = grant?.runId ?? s.hello?.run ?? ''
  const route = grant?.analyzerId ?? s.hello?.route ?? ''
  const controllable = Boolean(c?.controllable && grant?.mayControl && !s.ended)
  const left = c ? Math.max(0, (c.capEndsBy || 0) - (c.endsBy || 0)) : 0
  if (!controllable) {
    if (c?.controllable && !grant?.mayControl)
      return (
        <Text type="supporting">
          Only the run's owner or an admin controls this run; you watch it.
        </Text>
      )
    return null
  }
  const act = (action: 'take' | 'release' | 'extend' | 'stop', seconds = 0) => {
    setError('')
    control
      .mutateAsync([run, route, action, seconds])
      .catch((failure: unknown) => setError(describeError(failure)))
  }
  const steps = EXTEND_STEPS.filter(
    (n) => n <= Math.min(left, grant?.extendMaxSeconds ?? 0),
  )
  // APIARY#4370: CAPE's scheduler owns the end (no Add time, no Stop); its automation is CAPE's human module.
  const fixed = c?.fixedEnd === true
  const automation = route === 'cape' ? "CAPE's human module" : 'the automation'
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" vAlign="end">
        {!fixed && (
          <Selector
            label="Add"
            isLabelHidden
            size="sm"
            options={
              steps.length
                ? steps.map((n) => ({
                    value: String(n),
                    label: `${n / 60} min`,
                  }))
                : [{ value: '0', label: 'Cap reached' }]
            }
            value={
              steps.length
                ? steps.includes(Number(step))
                  ? step
                  : String(steps[0])
                : '0'
            }
            onChange={(v) => v && setStep(v)}
            isDisabled={!steps.length}
          />
        )}
        {!fixed && (
          <Button
            label="Add time"
            size="sm"
            variant="secondary"
            isDisabled={!steps.length || c?.stopping}
            onClick={() =>
              act(
                'extend',
                steps.includes(Number(step)) ? Number(step) : steps[0],
              )
            }
          />
        )}
        {!fixed && (
          <Button
            label="Stop"
            size="sm"
            variant="secondary"
            isDisabled={c?.stopping}
            onClick={() => act('stop')}
          />
        )}
        {s.hello?.interactive &&
          (c?.mode === 'analyst' ? (
            <Button
              label="Hand back"
              tooltip={`Hand control back to ${automation}`}
              size="sm"
              variant="primary"
              isDisabled={c.stopping}
              onClick={() => act('release')}
            />
          ) : (
            <Button
              label="Take control"
              size="sm"
              variant="primary"
              isDisabled={c?.stopping}
              onClick={() => act('take')}
            />
          ))}
      </HStack>
      <Text type="supporting">
        {c?.mode === 'analyst'
          ? `You drive. After ${formatNumber(c.idleFallback)} s without input ${automation} takes over.${fixed ? '' : ` Up to ${countdown(c.capEndsBy, c.endsBy)} more can be added.`}`
          : `${route === 'cape' ? "CAPE's human module" : 'The automation'} drives.${fixed ? '' : ` Up to ${countdown(c?.capEndsBy ?? 0, c?.endsBy ?? 0)} more can be added.`}`}
        {fixed
          ? ' CAPE keeps its own analysis timer: no added time and no early stop.'
          : ''}
      </Text>
      {error && (
        <Banner
          status="error"
          title="The sandbox host refused"
          description={error}
        />
      )}
    </VStack>
  )
}

/** CPU and RAM as bars over the run, with the current value. */
export function ResourceBars({ s }: { s: WorkspaceState }) {
  const start = startOf(s)
  const cpu = useMemo(
    () => (t: ChartTheme) => resourceBarsOption(s.stats, 'cpu', start, t),
    [s.stats, start],
  )
  const mem = useMemo(
    () => (t: ChartTheme) => resourceBarsOption(s.stats, 'mem', start, t),
    [s.stats, start],
  )
  if (!s.stats.length)
    return s.hello && !s.hello.sources.stats.live ? (
      <Text type="supporting">CPU and RAM: not recorded for this run.</Text>
    ) : null
  const last = s.stats.at(-1)
  const memText =
    last?.memPct !== null && last?.memPct !== undefined
      ? `${last.memPct.toFixed(0)} %`
      : last?.rssKib
        ? formatBytes(last.rssKib * 1024)
        : '—'
  return (
    <HStack gap={3}>
      <StackItem size="fill">
        <VStack gap={0}>
          <Text type="supporting">{`CPU ${last?.cpu === null || last?.cpu === undefined ? '—' : `${last.cpu.toFixed(0)} %`}`}</Text>
          <EChart height={28} build={cpu} label="Guest CPU over the run" />
        </VStack>
      </StackItem>
      <StackItem size="fill">
        <VStack gap={0}>
          <Text type="supporting">{`RAM ${memText}`}</Text>
          <EChart height={28} build={mem} label="Guest memory over the run" />
        </VStack>
      </StackItem>
    </HStack>
  )
}

type SideTab = 'processes' | 'browser' | 'actions'

export function SideTabs({
  s,
  webPages,
  runId,
  analyzer,
  until,
  onProcess,
}: {
  s: WorkspaceState
  webPages: WebPages | null | undefined
  runId: string
  analyzer: string
  until: number
  onProcess: (p: ProcRow) => void
}) {
  const [tab, setTab] = useState<SideTab>('processes')
  const [search, setSearch] = useState('')
  const pages = (webPages?.pages ?? []).filter(
    (p) => !p.firstSeen || p.firstSeen <= until,
  )
  const livePages = httpRows(s).filter((r) => /text\/html/i.test(r.contentType))
  const browserCount = webPages ? pages.length : livePages.length
  return (
    <VStack gap={2}>
      <TabList
        value={tab}
        onChange={(v) => setTab(v as SideTab)}
        size="sm"
        layout="fill"
      >
        <Tab
          value="processes"
          label={`Processes ${formatNumber(s.procOrder.length)}`}
        />
        <Tab
          value="browser"
          label={`Browser data ${formatNumber(browserCount)}`}
        />
        <Tab
          value="actions"
          label={`Actions ${formatNumber(s.actions.length)}`}
        />
      </TabList>
      <TextInput
        label="Search this tab"
        isLabelHidden
        placeholder="Search"
        value={search}
        onChange={setSearch}
        size="sm"
      />
      {tab === 'processes' && (
        <Processes s={s} filter={search} onOpen={onProcess} />
      )}
      {tab === 'browser' && (
        <BrowserData
          s={s}
          webPages={webPages}
          pages={pages}
          runId={runId}
          analyzer={analyzer}
          filter={search}
        />
      )}
      {tab === 'actions' && <Actions s={s} filter={search} />}
    </VStack>
  )
}

/** The host's counts for one instance. A kind the run records shows 0 when the
 * instance did nothing of it; a kind it does not record is left out, and the
 * host's note under the list names it (APIARY#4399). */
export function counted(
  c: ProcessCounts | undefined,
  sources?: Partial<Sources>,
): string {
  const parts: string[] = []
  const add = (n: number | undefined, recorded: unknown, one: string) => {
    const value = n ?? (recorded ? 0 : undefined)
    if (value !== undefined)
      parts.push(`${formatNumber(value)} ${one}${value === 1 ? '' : 's'}`)
  }
  add(c?.files, sources?.files?.live, 'file')
  add(c?.registry, sources?.registry?.live, 'registry change')
  add(c?.network, sources?.guest_network?.live, 'network event')
  return parts.join(' · ')
}

/** For a recording made before the host counted per instance: file writes by image path. */
function fileCounts(s: WorkspaceState): Map<string, number> {
  const out = new Map<string, number>()
  for (const f of s.files) {
    if (!f.process) continue
    const key = f.process.toLowerCase()
    out.set(key, (out.get(key) ?? 0) + 1)
  }
  return out
}

function Processes({
  s,
  filter,
  onOpen,
}: {
  s: WorkspaceState
  filter: string
  onOpen: (p: ProcRow) => void
}) {
  const [onlyImportant, setOnlyImportant] = useState(false)
  const nodes = useMemo(
    () => processTree(s, filter, onlyImportant),
    [s, filter, onlyImportant],
  )
  const files = useMemo(() => fileCounts(s), [s])
  const note = s.hello?.perProcessNote
  const unassigned = counted(s.perProcess.get(''))
  if (!s.hello?.sources.processes.live && !s.procOrder.length)
    return <SourceGap source={s.hello?.sources.processes} />
  const root: TreeListItemData[] = []
  const stack: Array<{ depth: number; item: TreeListItemData }> = []
  for (const node of nodes) {
    const p = node.proc
    const written = files.get(p.exe.toLowerCase()) ?? 0
    const counts = note
      ? counted(s.perProcess.get(p.inst), s.hello?.sources)
      : written
        ? `${formatNumber(written)} files`
        : ''
    const item: TreeListItemData = {
      // Unique per process, not per pid: Windows reuses process ids within a run (APIARY#4400).
      id: `${p.pid}-${p.boot}-${p.t}`,
      label: (
        <HStack gap={1} wrap="wrap" vAlign="center">
          <Text weight="semibold">{p.name || 'unnamed'}</Text>
          <Text type="code">{String(p.pid)}</Text>
          {node.indicators.map((i) => (
            <Icon
              key={i}
              icon={INDICATOR_ICON[i]}
              size="sm"
              color={
                INDICATOR_COLOR[i] === 'red'
                  ? 'error'
                  : INDICATOR_COLOR[i] === 'orange'
                    ? 'warning'
                    : 'secondary'
              }
              label={INDICATOR_LABEL[i]}
            />
          ))}
          {p.origin === 'sample' && (
            <Token size="sm" color="blue" label="sample" />
          )}
          {isInstrumentation(p) && <Token size="sm" label="sandbox tooling" />}
          {p.origin === 'baseline' && (
            <Token size="sm" label="Windows background" />
          )}
          {p.exited !== null && <Token size="sm" label="exited" />}
          {/* In the label, which wraps: beside the row they squeezed the command line. */}
          {counts && <Text type="supporting">{counts}</Text>}
        </HStack>
      ),
      // Long values ellipsize here; the whole command line is in the process details.
      description: p.cmd.length > 180 ? `${p.cmd.slice(0, 177)}…` : p.cmd,
      isExpanded: true,
      onClick: () => onOpen(p),
    }
    while (stack.length && stack[stack.length - 1].depth >= node.depth)
      stack.pop()
    const parent = stack.at(-1)
    if (parent) parent.item.children = [...(parent.item.children ?? []), item]
    else root.push(item)
    stack.push({ depth: node.depth, item })
  }
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Switch
          label="Only important"
          labelTooltip="The sample's own processes and anything else with an indicator; hides the sandbox's tooling and what Windows starts on its own"
          value={onlyImportant}
          onChange={setOnlyImportant}
          size="sm"
        />
        <SourceGap source={s.hello?.sources.processes} />
      </HStack>
      {root.length ? (
        <TreeList items={root} density="compact" />
      ) : (
        <Text type="supporting">No processes match.</Text>
      )}
      {unassigned && (
        <Text type="supporting">{`Not assigned to a process: ${unassigned}`}</Text>
      )}
      {note && <Text type="supporting">{note}</Text>}
    </VStack>
  )
}

const BROWSER_LABEL: Record<string, string> = {
  edge: 'Microsoft Edge',
  chrome: 'Google Chrome',
  firefox: 'Mozilla Firefox',
}

function BrowserData({
  s,
  webPages,
  pages,
  runId,
  analyzer,
  filter,
}: {
  s: WorkspaceState
  webPages: WebPages | null | undefined
  pages: WebPages['pages']
  runId: string
  analyzer: string
  filter: string
}) {
  // The frames are run artifacts, administrators' only (APIARY#3976, dash#546): a viewer gets a note, not a broken image.
  const isAdmin = useIsAdmin()
  if (webPages) {
    const shown = pages.filter((p) => matches(filter, p.url, p.title))
    return (
      <VStack gap={2}>
        <HStack gap={2} vAlign="center">
          <Icon icon={GlobeAltIcon} size="sm" />
          <Text weight="semibold">
            {BROWSER_LABEL[webPages.browser.browser] ??
              (webPages.browser.browser || 'Browser')}
          </Text>
          <Text type="supporting" maxLines={1}>
            {webPages.target}
          </Text>
        </HStack>
        {!isAdmin && shown.some((p) => p.screenshots.length > 0) ? (
          <Text type="supporting">
            Screenshots are run artifacts, for administrators only.
          </Text>
        ) : null}
        {shown.length ? (
          shown.map((p) => {
            const shot = p.screenshots.at(-1)
            const requests = webPages.requests.filter(
              (r) => p.requests.includes(r.i) && !r.system,
            )
            return (
              <HStack key={p.id} gap={2} vAlign="start">
                {shot && isAdmin ? (
                  <Thumbnail
                    src={artifactHref(
                      runId,
                      analyzer,
                      `shot-${String(shot.index).padStart(2, '0')}`,
                    )}
                    alt={`Screen at ${shot.at}`}
                  />
                ) : (
                  <Icon icon={DocumentArrowDownIcon} size="lg" />
                )}
                <StackItem size="fill">
                  <VStack gap={0}>
                    <ActionLink
                      href={`/analysis/web/${encodeURIComponent(runId)}/${encodeURIComponent(p.id)}`}
                    >
                      {p.title || p.urlParts.fqdn || p.url}
                    </ActionLink>
                    <Text type="code" maxLines={1}>
                      {p.url}
                    </Text>
                    <HStack gap={1} wrap="wrap" vAlign="center">
                      <Token
                        size="sm"
                        color={VERDICT_PILL[p.verdict].color}
                        label={VERDICT_PILL[p.verdict].label}
                      />
                      <Text type="supporting">{`${formatNumber(p.screenshots.length)} screens · ${formatNumber(requests.length)} requests · ↓ ${formatBytes(p.stats.transferBytes)} · ↑ ${formatBytes(p.stats.uploadBytes)}`}</Text>
                    </HStack>
                  </VStack>
                </StackItem>
              </HStack>
            )
          })
        ) : (
          <Text type="supporting">
            No page loaded yet at this point of the run.
          </Text>
        )}
      </VStack>
    )
  }
  const source = s.hello?.sources.browser
  if (!source?.live) return <SourceGap source={source} />
  const rows = httpRows(s).filter(
    (r) => /text\/html/i.test(r.contentType) && matches(filter, r.url),
  )
  return (
    <VStack gap={2}>
      <SourceGap source={source} />
      {rows.length ? (
        <Table
          data={rows.map((p) => ({ ...p, rowId: p.id }))}
          idKey="rowId"
          density="compact"
          columns={[
            {
              key: 't',
              header: 'Time',
              width: pixel(72),
              renderCell: (p) => (
                <Text type="code">{timeshift(p.t, startOf(s))}</Text>
              ),
            },
            {
              key: 'url',
              header: 'Page',
              width: proportional(1),
              renderCell: (p) => (
                <Text type="code" maxLines={1}>
                  {p.url}
                </Text>
              ),
            },
          ]}
        />
      ) : (
        <Text type="supporting">
          No page loads yet. The web-page analysis is built when the run ends.
        </Text>
      )}
    </VStack>
  )
}

function Actions({ s, filter }: { s: WorkspaceState; filter: string }) {
  const rows = s.actions.filter((a) =>
    matches(filter, a.action, a.actor, JSON.stringify(a.detail)),
  )
  if (!s.hello?.sources.actions.live && !s.actions.length)
    return <SourceGap source={s.hello?.sources.actions} />
  return rows.length ? (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(72),
          renderCell: (a) => (
            <Text type="code">{timeshift(a.t, startOf(s))}</Text>
          ),
        },
        {
          key: 'by',
          header: 'By',
          width: pixel(96),
          renderCell: (a) => (
            <Token
              size="sm"
              color={
                a.by === 'analyst'
                  ? 'orange'
                  : a.by === 'automation'
                    ? 'green'
                    : 'gray'
              }
              label={a.by === 'analyst' ? a.actor : a.by}
            />
          ),
        },
        {
          key: 'action',
          header: 'Action',
          width: proportional(1),
          renderCell: (a) => <Text>{actionText(a.action, a.detail)}</Text>,
        },
      ]}
    />
  ) : (
    <Text type="supporting">No actions yet.</Text>
  )
}
