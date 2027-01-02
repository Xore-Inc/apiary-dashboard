// The workspace's bottom strip (APIARY#4338, addenda 2 and 3): a side icon
// rail for Network / Files / Debug and a collapsible strip of dense rows. On
// Network, the HTTP requests / Connections / DNS requests / Network threats
// tabs with counts, "only important", a filter by PID, name or URL, and the
// PCAP and SSL key downloads. HTTP rows: timeshift in ms, H1/H2, the method
// and a status pill coloured by class, the reputation of the host, PID and
// process (the browser's own background traffic greyed), the country, the
// URL, and size, direction and a type pill. A row opens its details on top.
import { useMemo, useState } from 'react'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Token } from '@astryxdesign/core/Token'
import {
  BugAntIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CpuChipIcon,
  DocumentIcon,
  KeyIcon,
  GlobeAltIcon,
  QuestionMarkCircleIcon,
  ShieldExclamationIcon,
} from '@heroicons/react/24/outline'
import { ActionLink } from '#/components/ActionLink'
import { artifactHref } from '#/data/runArtifacts'
import { useIsAdmin } from '#/lib/session'
import type { Reputation } from '#/data/types'
import { formatBytes, formatNumber } from '#/lib/format'
import {
  CONTENT_COLOR,
  connRows,
  contentKind,
  countryOf,
  dnsAskers,
  guestNetIndex,
  processOfConn,
  flagOf,
  httpRows,
  important,
  isSystemRequest,
  matches,
  protoLabel,
  startOf,
  statusColor,
  timeshiftMs,
} from '#/lib/liveWorkspace'
import type {
  AlertRow,
  Conn,
  FileRow,
  GuestNetRow,
  HttpRow,
  RegRow,
  SysmonRow,
  WorkspaceState,
} from '#/lib/liveWorkspace'
import { useRowActivation } from '#/components/useRowActivation'
import type { GuestEvent } from './WorkspaceOverlays'
import { SourceGap } from './WorkspaceSide'

/** "a.exe (4242)" from a Windows image path and its pid. */
const procLabel = (image: string, pid: number | null) => {
  const name = image ? (image.split(/[\\/]/).pop() ?? image) : ''
  return name
    ? pid !== null
      ? `${name} (${pid})`
      : name
    : pid !== null
      ? `pid ${pid}`
      : '—'
}

type Area = 'network' | 'files' | 'registry' | 'system' | 'debug'
type NetTab = 'http' | 'conns' | 'dns' | 'threats'
const LEVEL_COLOR: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = {
  high: 'red',
  medium: 'orange',
  low: 'blue',
  info: 'gray',
}
const MAGIC_COLOR: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = {
  elf: 'red',
  pe: 'red',
  script: 'orange',
  zip: 'blue',
  gzip: 'blue',
  xz: 'blue',
  bzip2: 'blue',
  text: 'gray',
  binary: 'gray',
}

/** A file's kind from its magic, or from its name when the source gives none (Sysmon). */
function fileKind(f: FileRow): {
  label: string
  color: 'red' | 'orange' | 'blue' | 'gray'
} {
  if (f.magic) return { label: f.magic, color: MAGIC_COLOR[f.magic] ?? 'gray' }
  const ext =
    /\.([a-z0-9]{1,8})$/i
      .exec(f.path.split(/[\\/]/).pop() ?? '')?.[1]
      ?.toLowerCase() ?? ''
  if (['exe', 'dll', 'sys', 'scr', 'msi', 'elf', 'so'].includes(ext))
    return { label: 'executable', color: 'red' }
  if (['ps1', 'vbs', 'js', 'bat', 'cmd', 'sh', 'py', 'hta'].includes(ext))
    return { label: 'script', color: 'orange' }
  if (['zip', '7z', 'rar', 'gz', 'cab', 'iso'].includes(ext))
    return { label: 'compressed', color: 'blue' }
  if (['txt', 'log', 'ini', 'xml', 'json', 'csv', 'html'].includes(ext))
    return { label: 'text', color: 'gray' }
  return { label: ext || 'binary', color: 'gray' }
}

function RepIcon({ rep }: { rep: Reputation | undefined }) {
  if (rep?.level === 'malicious')
    return (
      <Icon
        icon={ShieldExclamationIcon}
        size="sm"
        color="error"
        label={`malicious (${rep.flagged} sources)`}
      />
    )
  if (rep?.level === 'suspicious')
    return (
      <Icon
        icon={ShieldExclamationIcon}
        size="sm"
        color="warning"
        label="suspicious"
      />
    )
  if (rep?.level === 'benign')
    return (
      <Icon
        icon={CheckCircleIcon}
        size="sm"
        color="success"
        label="known good"
      />
    )
  if (rep?.notAsked)
    return (
      <Tooltip content={`Not looked up: ${rep.notAsked}.`}>
        <Icon
          icon={QuestionMarkCircleIcon}
          size="sm"
          color="tertiary"
          label={`not looked up: ${rep.notAsked}`}
        />
      </Tooltip>
    )
  return (
    <Icon
      icon={QuestionMarkCircleIcon}
      size="sm"
      color="tertiary"
      label="unknown"
    />
  )
}

export function BottomStrip({
  s,
  runId,
  analyzer,
  reputation,
  onRequest,
  onStream,
  onFile,
  onEvent,
}: {
  s: WorkspaceState
  runId: string
  analyzer: string
  reputation: Record<string, Reputation>
  onRequest: (r: HttpRow) => void
  onStream: (c: Conn) => void
  onFile: (f: FileRow) => void
  /** APIARY#4370: a Windows guest event (registry, Sysmon) opens its details and raw fields. */
  onEvent: (e: GuestEvent) => void
}) {
  const [area, setArea] = useState<Area>('network')
  const [tab, setTab] = useState<NetTab>('http')
  const [open, setOpen] = useState(true)
  const [filter, setFilter] = useState('')
  const [onlyImportant, setOnlyImportant] = useState(false)
  const start = startOf(s)
  const http = useMemo(() => httpRows(s), [s])
  const conns = useMemo(() => connRows(s), [s])
  const netIndex = useMemo(() => guestNetIndex(s.gnet), [s.gnet])
  const sources = s.hello?.sources
  // APIARY#4370: the Windows guest's registry and other Sysmon events, when it reports them.
  const guestView = Boolean(
    sources?.registry.live || s.reg.length || s.gsys.length,
  )
  const counts = {
    http: http.length,
    conns: conns.length,
    dns: s.dns.filter((d) => !d.response).length,
    threats: s.alerts.length,
  }
  const rail = (
    <VStack gap={1}>
      <IconButton
        label={`Network (${formatNumber(counts.http + counts.conns)})`}
        tooltip="Network"
        icon={<GlobeAltIcon />}
        size="sm"
        variant={area === 'network' ? 'secondary' : 'ghost'}
        aria-pressed={area === 'network'}
        onClick={() => {
          setArea('network')
          setOpen(true)
        }}
      />
      <IconButton
        label={`Files (${formatNumber(s.files.length)})`}
        tooltip="Files"
        icon={<DocumentIcon />}
        size="sm"
        variant={area === 'files' ? 'secondary' : 'ghost'}
        aria-pressed={area === 'files'}
        onClick={() => {
          setArea('files')
          setOpen(true)
        }}
      />
      {guestView && (
        <IconButton
          label={`Registry (${formatNumber(s.reg.length)})`}
          tooltip="Registry"
          icon={<KeyIcon />}
          size="sm"
          variant={area === 'registry' ? 'secondary' : 'ghost'}
          aria-pressed={area === 'registry'}
          onClick={() => {
            setArea('registry')
            setOpen(true)
          }}
        />
      )}
      {guestView && (
        <IconButton
          label={`System events (${formatNumber(s.gsys.length)})`}
          tooltip="System events"
          icon={<CpuChipIcon />}
          size="sm"
          variant={area === 'system' ? 'secondary' : 'ghost'}
          aria-pressed={area === 'system'}
          onClick={() => {
            setArea('system')
            setOpen(true)
          }}
        />
      )}
      <IconButton
        label={`Debug (${formatNumber(s.debug.length)})`}
        tooltip="Debug"
        icon={<BugAntIcon />}
        size="sm"
        variant={area === 'debug' ? 'secondary' : 'ghost'}
        aria-pressed={area === 'debug'}
        onClick={() => {
          setArea('debug')
          setOpen(true)
        }}
      />
    </VStack>
  )
  const latestHigh = [...s.alerts].reverse().find((a) => a.severity <= 1)
  return (
    <HStack gap={2} vAlign="start">
      {rail}
      <StackItem size="fill" className="min-w-0">
        <VStack gap={2}>
          <HStack gap={2} wrap="wrap" vAlign="center">
            {area === 'network' ? (
              // A shrinkable item: on a phone the tab strip scrolls instead of widening the page.
              <StackItem size="fill" className="min-w-0">
                <TabList
                  value={tab}
                  onChange={(v) => setTab(v as NetTab)}
                  size="sm"
                >
                  <Tab
                    value="http"
                    label={`HTTP requests ${formatNumber(counts.http)}`}
                  />
                  <Tab
                    value="conns"
                    label={`Connections ${formatNumber(counts.conns)}`}
                  />
                  <Tab
                    value="dns"
                    label={`DNS requests ${formatNumber(counts.dns)}`}
                  />
                  <Tab
                    value="threats"
                    label={`Network threats ${formatNumber(counts.threats)}`}
                  />
                </TabList>
              </StackItem>
            ) : (
              <Text weight="semibold">
                {area === 'files'
                  ? `Files ${formatNumber(s.files.length)}`
                  : area === 'registry'
                    ? `Registry ${formatNumber(s.reg.length)}`
                    : area === 'system'
                      ? `System events ${formatNumber(s.gsys.length)}`
                      : `Debug ${formatNumber(s.debug.length)}`}
              </Text>
            )}
            {area !== 'network' && <StackItem size="fill" />}
            {open && (
              <>
                <TextInput
                  label="Filter"
                  isLabelHidden
                  placeholder="Filter by PID, name or URL"
                  value={filter}
                  onChange={setFilter}
                  size="sm"
                />
                <Switch
                  label="Only important"
                  value={onlyImportant}
                  onChange={setOnlyImportant}
                  size="sm"
                  isDisabled={area === 'debug'}
                />
                <Downloads s={s} runId={runId} analyzer={analyzer} />
              </>
            )}
            <IconButton
              label={open ? 'Collapse the strip' : 'Expand the strip'}
              icon={open ? <ChevronDownIcon /> : <ChevronUpIcon />}
              size="sm"
              variant="ghost"
              onClick={() => setOpen(!open)}
            />
          </HStack>
          {open && area === 'network' && tab === 'http' && (
            <>
              <SourceGap source={sources?.network} />
              <HttpRows
                rows={http.filter(
                  (r) =>
                    matches(
                      filter,
                      r.method,
                      r.url,
                      r.host,
                      r.status,
                      r.contentType,
                      r.server,
                    ) &&
                    (!onlyImportant || important.http(r, s.alerts)),
                )}
                s={s}
                start={start}
                reputation={reputation}
                netIndex={netIndex}
                onOpen={onRequest}
              />
            </>
          )}
          {open && area === 'network' && tab === 'conns' && (
            <>
              <SourceGap source={sources?.network} />
              <ConnRows
                rows={conns.filter(
                  (c) =>
                    matches(
                      filter,
                      c.client,
                      c.server,
                      c.sni,
                      c.proto,
                      processOfConn(netIndex, c)?.process ?? '',
                      processOfConn(netIndex, c)?.pid ?? '',
                    ) &&
                    (!onlyImportant || important.conn(c, s.alerts)),
                )}
                start={start}
                alerts={s.alerts}
                reputation={reputation}
                netIndex={netIndex}
                onOpen={onStream}
              />
            </>
          )}
          {open && area === 'network' && tab === 'dns' && (
            <DnsRows
              s={s}
              start={start}
              filter={filter}
              onlyImportant={onlyImportant}
              reputation={reputation}
            />
          )}
          {open && area === 'network' && tab === 'threats' && (
            <ThreatRows
              s={s}
              start={start}
              filter={filter}
              onlyImportant={onlyImportant}
              onOpen={(row) => onEvent({ kind: 'alert', row })}
            />
          )}
          {open && area === 'files' && (
            <FileRows
              s={s}
              start={start}
              filter={filter}
              onlyImportant={onlyImportant}
              onOpen={onFile}
            />
          )}
          {open && area === 'registry' && (
            <RegistryRows
              s={s}
              start={start}
              filter={filter}
              onlyImportant={onlyImportant}
              onOpen={(row) => onEvent({ kind: 'reg', row })}
            />
          )}
          {open && area === 'system' && (
            <SystemRows
              s={s}
              start={start}
              filter={filter}
              onlyImportant={onlyImportant}
              onOpen={(row) => onEvent({ kind: 'gsys', row })}
            />
          )}
          {open && area === 'debug' && (
            <>
              <TelemetryHealth s={s} />
              <DebugRows s={s} start={start} filter={filter} />
            </>
          )}
          {latestHigh && (
            <HStack gap={2} vAlign="center">
              <Icon icon={ShieldExclamationIcon} size="sm" color="error" />
              <Text
                type="supporting"
                maxLines={1}
              >{`${latestHigh.signature} has been detected (Suricata)`}</Text>
            </HStack>
          )}
        </VStack>
      </StackItem>
    </HStack>
  )
}

function HttpRows({
  rows,
  s,
  start,
  reputation,
  netIndex,
  onOpen,
}: {
  rows: HttpRow[]
  s: WorkspaceState
  start: number
  reputation: Record<string, Reputation>
  netIndex: Map<string, GuestNetRow>
  onOpen: (r: HttpRow) => void
}) {
  const activation = useRowActivation<HttpRow>({ onActivate: (r) => onOpen(r) })
  if (!rows.length)
    return <Text type="supporting">No HTTP requests match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      hasHover
      textOverflow="truncate"
      plugins={{ activation }}
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (r) => <Text type="code">{timeshiftMs(r.t, start)}</Text>,
        },
        {
          key: 'proto',
          header: '',
          width: pixel(40),
          renderCell: (r) => <Text type="code">{protoLabel(r.version)}</Text>,
        },
        {
          key: 'status',
          header: 'Request',
          width: pixel(150),
          renderCell: (r) => (
            <HStack gap={1} vAlign="center">
              <Text type="code">{r.method || '—'}</Text>
              <Token
                size="sm"
                color={statusColor(r.status)}
                label={
                  r.status
                    ? `${r.status}${r.reason ? ` ${r.reason}` : ''}`
                    : '…'
                }
              />
            </HStack>
          ),
        },
        {
          key: 'rep',
          header: 'Rep',
          width: pixel(44),
          renderCell: (r) => (
            <RepIcon
              rep={reputation[r.host.replace(/:\d+$/, '').toLowerCase()]}
            />
          ),
        },
        {
          key: 'process',
          header: 'PID · process',
          width: pixel(130),
          renderCell: (r) => {
            // APIARY#4370: the Windows guest names the process behind the connection (Sysmon).
            const c = s.conns[r.conn]
            const g = c ? processOfConn(netIndex, c) : undefined
            if (g)
              return (
                <Text type="supporting" maxLines={1}>
                  {procLabel(g.process, g.pid)}
                </Text>
              )
            return isSystemRequest(r) ? (
              <Text type="supporting">browser (system)</Text>
            ) : (
              <Text type="supporting">
                {r.source === 'mitm' ? 'browser' : '—'}
              </Text>
            )
          },
        },
        {
          key: 'cc',
          header: '',
          width: pixel(40),
          renderCell: (r) => {
            const cc = countryOf(s, r.server)
            return <Text>{cc ? flagOf(cc) : ''}</Text>
          },
        },
        {
          key: 'url',
          header: 'URL',
          width: proportional(4),
          renderCell: (r) => (
            <Text
              type="code"
              maxLines={1}
              color={isSystemRequest(r) ? 'secondary' : 'primary'}
            >
              {r.url}
            </Text>
          ),
        },
        {
          key: 'content',
          header: 'Content',
          width: pixel(190),
          renderCell: (r) => {
            const kind = contentKind(r.contentType)
            return (
              <HStack gap={1} vAlign="center">
                <Text type="supporting">{`${r.respBodySize ? formatBytes(r.respBodySize) : '0 B'} ↓${r.reqBodySize ? ` ${formatBytes(r.reqBodySize)} ↑` : ''}`}</Text>
                {kind !== 'none' && (
                  <Token size="sm" color={CONTENT_COLOR[kind]} label={kind} />
                )}
              </HStack>
            )
          },
        },
      ]}
    />
  )
}

function ConnRows({
  rows,
  start,
  alerts,
  reputation,
  netIndex,
  onOpen,
}: {
  rows: Conn[]
  start: number
  alerts: AlertRow[]
  reputation: Record<string, Reputation>
  netIndex: Map<string, GuestNetRow>
  onOpen: (c: Conn) => void
}) {
  const activation = useRowActivation<Conn & { id: string }>({
    onActivate: (c) => onOpen(c),
  })
  if (!rows.length) return <Text type="supporting">No connections match.</Text>
  return (
    <Table
      data={rows.map((c) => ({ ...c, id: c.conn }))}
      idKey="id"
      density="compact"
      hasHover
      textOverflow="truncate"
      plugins={{ activation }}
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (c) => (
            <Text type="code">{timeshiftMs(c.first, start)}</Text>
          ),
        },
        {
          key: 'proto',
          header: '',
          width: pixel(48),
          renderCell: (c) => <Text type="code">{c.proto.toUpperCase()}</Text>,
        },
        {
          key: 'rep',
          header: 'Rep',
          width: pixel(44),
          renderCell: (c) => (
            <RepIcon
              rep={reputation[c.serverIp] ?? reputation[c.sni.toLowerCase()]}
            />
          ),
        },
        {
          key: 'cc',
          header: '',
          width: pixel(40),
          renderCell: (c) => <Text>{c.cc ? flagOf(c.cc) : ''}</Text>,
        },
        {
          key: 'server',
          header: 'Destination',
          width: proportional(3),
          renderCell: (c) => (
            <Text type="code" maxLines={1}>
              {c.sni ? `${c.server} (${c.sni})` : c.server}
            </Text>
          ),
        },
        {
          key: 'process',
          header: 'PID · process',
          width: pixel(150),
          renderCell: (c) => {
            const g = processOfConn(netIndex, c)
            return (
              <Text type="supporting" maxLines={1}>
                {g ? procLabel(g.process, g.pid) : '—'}
              </Text>
            )
          },
        },
        {
          key: 'bytes',
          header: 'Sent · received',
          width: pixel(150),
          renderCell: (c) => (
            <Text type="supporting">{`${formatBytes(c.bytesOut)} ↑ ${formatBytes(c.bytesIn)} ↓`}</Text>
          ),
        },
        {
          key: 'state',
          header: 'State',
          width: pixel(72),
          renderCell: (c) => <Text type="code">{c.state}</Text>,
        },
        {
          key: 'alert',
          header: '',
          width: pixel(64),
          renderCell: (c) =>
            alerts.some(
              (a) =>
                a.dst.startsWith(`${c.serverIp}:`) ||
                a.src.startsWith(`${c.serverIp}:`),
            ) ? (
              <Token size="sm" color="red" label="alert" />
            ) : null,
        },
      ]}
    />
  )
}

function DnsRows({
  s,
  start,
  filter,
  onlyImportant,
  reputation,
}: {
  s: WorkspaceState
  start: number
  filter: string
  onlyImportant: boolean
  reputation: Record<string, Reputation>
}) {
  const rows = s.dns.filter(
    (d) =>
      matches(
        filter,
        d.qname,
        d.qtype,
        d.answers.map((a) => a.value).join(' '),
      ) &&
      (!onlyImportant || important.dns(d)),
  )
  if (!s.hello?.sources.network.live && !rows.length)
    return <SourceGap source={s.hello?.sources.network} />
  if (!rows.length) return <Text type="supporting">No DNS requests match.</Text>
  const askers = dnsAskers(s.gdns)
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (d) => <Text type="code">{timeshiftMs(d.t, start)}</Text>,
        },
        {
          key: 'dir',
          header: '',
          width: pixel(72),
          renderCell: (d) => (
            <Token
              size="sm"
              label={d.response ? 'answer' : 'query'}
              color={d.response ? 'gray' : 'blue'}
            />
          ),
        },
        {
          key: 'rep',
          header: 'Rep',
          width: pixel(44),
          renderCell: (d) => (
            <RepIcon rep={reputation[d.qname.toLowerCase()]} />
          ),
        },
        {
          key: 'qname',
          header: 'Name',
          width: proportional(2),
          renderCell: (d) => (
            <Text type="code" maxLines={1}>
              {d.qname}
            </Text>
          ),
        },
        {
          key: 'qtype',
          header: 'Type',
          width: pixel(56),
          renderCell: (d) => <Text type="code">{d.qtype}</Text>,
        },
        {
          key: 'asker',
          header: 'Asked by',
          width: pixel(150),
          renderCell: (d) => (
            <Text type="supporting" maxLines={1}>
              {d.response
                ? ''
                : (askers.get(d.qname.toLowerCase()) ?? []).join(', ') || '—'}
            </Text>
          ),
        },
        {
          key: 'answers',
          header: 'Answers',
          width: proportional(2),
          renderCell: (d) => (
            <Text type="code" maxLines={1}>
              {d.response
                ? d.answers.length
                  ? d.answers.map((a) => a.value).join(', ')
                  : d.rcode
                    ? `rcode ${d.rcode}`
                    : 'none'
                : ''}
            </Text>
          ),
        },
      ]}
    />
  )
}

function ThreatRows({
  s,
  start,
  filter,
  onlyImportant,
  onOpen,
}: {
  s: WorkspaceState
  start: number
  filter: string
  onlyImportant: boolean
  onOpen: (row: AlertRow) => void
}) {
  // APIARY#4369: a row opens the alert's whole EVE record.
  const activation = useRowActivation<AlertRow>({
    onActivate: (a) => onOpen(a),
  })
  const rows = s.alerts.filter(
    (a) =>
      matches(filter, a.signature, a.category, a.src, a.dst) &&
      (!onlyImportant || important.alert(a)),
  )
  if (!s.hello?.sources.threats.live && !rows.length)
    return <SourceGap source={s.hello?.sources.threats} />
  if (!rows.length)
    return (
      <Text type="supporting">
        {['No alerts yet.', s.hello?.sources.threats.note ?? '']
          .filter(Boolean)
          .join(' ')}
      </Text>
    )
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      hasHover
      textOverflow="truncate"
      plugins={{ activation }}
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (a) => <Text type="code">{timeshiftMs(a.t, start)}</Text>,
        },
        {
          key: 'level',
          header: 'Class',
          width: proportional(2),
          renderCell: (a) => (
            <Token
              size="sm"
              color={LEVEL_COLOR[a.level] ?? 'gray'}
              label={a.category || a.level}
            />
          ),
        },
        {
          key: 'process',
          header: 'PID · process',
          width: pixel(120),
          renderCell: () => <Text type="supporting">—</Text>,
        },
        {
          key: 'signature',
          header: 'Message',
          width: proportional(3),
          renderCell: (a) => <Text maxLines={1}>{a.signature}</Text>,
        },
        {
          key: 'flow',
          header: 'Flow',
          width: proportional(2),
          renderCell: (a) => (
            <Text type="code" maxLines={1}>{`${a.src} → ${a.dst}`}</Text>
          ),
        },
      ]}
    />
  )
}

function FileRows({
  s,
  start,
  filter,
  onlyImportant,
  onOpen,
}: {
  s: WorkspaceState
  start: number
  filter: string
  onlyImportant: boolean
  onOpen: (f: FileRow) => void
}) {
  const activation = useRowActivation<FileRow>({ onActivate: (f) => onOpen(f) })
  const rows = s.files.filter(
    (f) =>
      matches(filter, f.path, f.op, f.sha256, f.magic, f.process) &&
      (!onlyImportant || important.file(f) || fileKind(f).color !== 'gray'),
  )
  if (!s.hello?.sources.files.live && !rows.length)
    return <SourceGap source={s.hello?.sources.files} />
  if (!rows.length) return <Text type="supporting">No file changes match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      hasHover
      textOverflow="truncate"
      plugins={{ activation }}
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (f) => <Text type="code">{timeshiftMs(f.t, start)}</Text>,
        },
        {
          key: 'op',
          header: 'Change',
          width: pixel(88),
          renderCell: (f) => (
            <Token
              size="sm"
              label={f.op}
              color={
                f.op === 'delete'
                  ? 'gray'
                  : f.op === 'chmod-exec'
                    ? 'orange'
                    : 'blue'
              }
            />
          ),
        },
        {
          key: 'process',
          header: 'Process',
          width: proportional(1),
          renderCell: (f) => (
            <HStack gap={1} vAlign="center">
              <Text type="supporting" maxLines={1}>
                {f.process || f.pid !== null
                  ? procLabel(f.process, f.pid)
                  : '—'}
              </Text>
              {f.tooling && <Token size="sm" color="gray" label="tooling" />}
            </HStack>
          ),
        },
        {
          key: 'path',
          header: 'Path',
          width: proportional(3),
          renderCell: (f) => (
            <Text type="code" maxLines={1}>
              {f.path}
            </Text>
          ),
        },
        {
          key: 'kind',
          header: 'Size · type',
          width: pixel(170),
          renderCell: (f) => {
            const k = fileKind(f)
            return (
              <HStack gap={1} vAlign="center">
                <Text type="supporting">
                  {f.size >= 0 ? formatBytes(f.size) : '—'}
                </Text>
                <Token size="sm" color={k.color} label={k.label} />
              </HStack>
            )
          },
        },
        {
          key: 'sha256',
          header: 'Payload',
          width: pixel(120),
          renderCell: (f) =>
            f.sha256 ? (
              <ActionLink href={`/payloads/${f.sha256}`}>
                {f.sha256.slice(0, 12)}
              </ActionLink>
            ) : (
              <Text type="supporting">—</Text>
            ),
        },
      ]}
    />
  )
}

const REG_OP_COLOR: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = {
  set: 'blue',
  create: 'blue',
  delete: 'gray',
  delete_value: 'gray',
  rename: 'orange',
}

/** APIARY#4370: the Windows guest's registry changes (Sysmon 12, 13, 14). */
function RegistryRows({
  s,
  start,
  filter,
  onlyImportant,
  onOpen,
}: {
  s: WorkspaceState
  start: number
  filter: string
  onlyImportant: boolean
  onOpen: (r: RegRow) => void
}) {
  const activation = useRowActivation<RegRow>({ onActivate: (r) => onOpen(r) })
  const rows = s.reg.filter(
    (r) =>
      matches(filter, r.key, r.details, r.process, r.pid ?? '', r.op) &&
      (!onlyImportant || important.reg(r)),
  )
  if (!s.hello?.sources.registry.live && !rows.length)
    return <SourceGap source={s.hello?.sources.registry} />
  if (!rows.length)
    return <Text type="supporting">No registry changes match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      hasHover
      textOverflow="truncate"
      plugins={{ activation }}
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (r) => <Text type="code">{timeshiftMs(r.t, start)}</Text>,
        },
        {
          key: 'op',
          header: 'Change',
          width: pixel(96),
          renderCell: (r) => (
            <Token
              size="sm"
              label={r.op.replace('_', ' ')}
              color={REG_OP_COLOR[r.op] ?? 'gray'}
            />
          ),
        },
        {
          key: 'process',
          header: 'Process',
          width: proportional(1),
          renderCell: (r) => (
            <HStack gap={1} vAlign="center">
              <Text type="supporting" maxLines={1}>
                {procLabel(r.process, r.pid)}
              </Text>
              {r.tooling && <Token size="sm" color="gray" label="tooling" />}
            </HStack>
          ),
        },
        {
          key: 'key',
          header: 'Key',
          width: proportional(3),
          renderCell: (r) => (
            <Text type="code" maxLines={1}>
              {r.key}
            </Text>
          ),
        },
        {
          key: 'details',
          header: 'Value',
          width: proportional(2),
          renderCell: (r) => (
            <Text type="code" maxLines={1}>
              {r.op === 'rename' ? `→ ${r.newName}` : r.details || '—'}
            </Text>
          ),
        },
        {
          key: 'boot',
          header: 'Boot',
          width: pixel(56),
          renderCell: (r) => <Text type="supporting">{r.boot}</Text>,
        },
      ]}
    />
  )
}

/** APIARY#4370: every other Sysmon event of the Windows guest (process access, remote threads, pipes, WMI, drivers, ...). */
function SystemRows({
  s,
  start,
  filter,
  onlyImportant,
  onOpen,
}: {
  s: WorkspaceState
  start: number
  filter: string
  onlyImportant: boolean
  onOpen: (r: SysmonRow) => void
}) {
  const activation = useRowActivation<SysmonRow>({
    onActivate: (r) => onOpen(r),
  })
  const rows = s.gsys.filter(
    (r) =>
      matches(filter, r.what, r.process, r.target, r.pid ?? '', r.eid) &&
      (!onlyImportant || important.gsys(r)),
  )
  if (!rows.length)
    return (
      <Text type="supporting">
        {s.hello?.sources.registry.live
          ? 'No other Sysmon events match.'
          : 'Only the Windows guest reports Sysmon events live.'}
      </Text>
    )
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      hasHover
      textOverflow="truncate"
      plugins={{ activation }}
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (r) => <Text type="code">{timeshiftMs(r.t, start)}</Text>,
        },
        {
          key: 'what',
          header: 'Event',
          width: pixel(190),
          renderCell: (r) => (
            <Token
              size="sm"
              label={`${r.what} (${r.eid})`}
              color={important.gsys(r) ? 'orange' : 'gray'}
            />
          ),
        },
        {
          key: 'process',
          header: 'Process',
          width: proportional(1),
          renderCell: (r) => (
            <HStack gap={1} vAlign="center">
              <Text type="supporting" maxLines={1}>
                {procLabel(r.process, r.pid)}
              </Text>
              {r.tooling && <Token size="sm" color="gray" label="tooling" />}
            </HStack>
          ),
        },
        {
          key: 'target',
          header: 'Target',
          width: proportional(3),
          renderCell: (r) => (
            <Text type="code" maxLines={1}>
              {[
                r.target,
                r.targetPid !== null ? `(pid ${r.targetPid})` : '',
                r.access ? `access ${r.access}` : '',
              ]
                .filter(Boolean)
                .join(' ') || '—'}
            </Text>
          ),
        },
        {
          key: 'boot',
          header: 'Boot',
          width: pixel(56),
          renderCell: (r) => <Text type="supporting">{r.boot}</Text>,
        },
      ]}
    />
  )
}

/** APIARY#4370: the guest's live telemetry channel: boots, how far behind it runs, what the host's parser dropped. */
function TelemetryHealth({ s }: { s: WorkspaceState }) {
  const t = s.telemetry
  if (!t && !s.boots.length) return null
  const lag = t ? Math.max(0, t.headRid - t.sentRid) : 0
  const dropped = t
    ? Object.entries(t.dropped).map(
        ([why, n]) => `${formatNumber(n)} ${why.replace('_', ' ')}`,
      )
    : []
  return (
    <Text type="supporting">
      {[
        `Guest telemetry: ${s.boots.length ? `boot ${s.boots[s.boots.length - 1]?.boot ?? 1} of ${s.boots.length}` : 'no boot reported yet'}`,
        t ? `${formatNumber(t.received)} messages received` : '',
        t
          ? lag
            ? `${formatNumber(lag)} Sysmon records behind`
            : 'caught up with the guest'
          : '',
        t && t.ownSkipped
          ? `${formatNumber(t.ownSkipped)} of the collector's own events not sent`
          : '',
        dropped.length
          ? `dropped by the host's parser: ${dropped.join(', ')}`
          : t
            ? 'nothing dropped'
            : '',
      ]
        .filter(Boolean)
        .join(' · ')}
    </Text>
  )
}

function DebugRows({
  s,
  start,
  filter,
}: {
  s: WorkspaceState
  start: number
  filter: string
}) {
  const rows = s.debug.filter((d) => matches(filter, d.kind, d.text))
  if (!rows.length)
    return (
      <Text type="supporting">{`Nothing here. ${formatNumber(s.events)} feed events so far.`}</Text>
    )
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 't',
          header: 'Time',
          width: pixel(88),
          renderCell: (d) => <Text type="code">{timeshiftMs(d.t, start)}</Text>,
        },
        {
          key: 'kind',
          header: 'Source',
          width: pixel(120),
          renderCell: (d) => <Token size="sm" label={d.kind} />,
        },
        {
          key: 'text',
          header: 'Message',
          width: proportional(1),
          renderCell: (d) => <Text type="code">{d.text}</Text>,
        },
      ]}
    />
  )
}

function Downloads({
  s,
  runId,
  analyzer,
}: {
  s: WorkspaceState
  runId: string
  analyzer: string
}) {
  // The capture, the recorded feed and the keys are run artifacts,
  // administrators' only (APIARY#3976, dash#546).
  const isAdmin = useIsAdmin()
  if (
    !isAdmin ||
    !runId ||
    (analyzer !== 'windows-sandbox' && analyzer !== 'linux-sandbox')
  )
    return null
  const keys = s.hello?.sources.http_decrypted.live
  return (
    <HStack gap={1} vAlign="center">
      <DropdownMenu
        placement="below"
        alignment="end"
        menuWidth={260}
        button={{
          label: 'PCAP',
          size: 'sm',
          variant: 'secondary',
          tooltip:
            s.ended || s.hello?.recorded
              ? 'Downloads'
              : 'Written when the run ends',
        }}
      >
        <DropdownMenuItem
          label="Download the PCAP"
          description="The guest's full-frame capture"
          href={artifactHref(runId, analyzer, 'pcap')}
        />
        <DropdownMenuItem
          label="Download the recorded feed"
          description="Every event of this page, JSON lines"
          href={artifactHref(runId, analyzer, 'feed')}
        />
      </DropdownMenu>
      {keys ? (
        <ActionLink href={artifactHref(runId, analyzer, 'sslkeys')}>
          SSL keys
        </ActionLink>
      ) : null}
    </HStack>
  )
}
