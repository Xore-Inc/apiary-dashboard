/**
 * The live workspace's model (APIARY#4338): the events the sandbox host streams
 * for a running run (APIARY sandbox/live/live_feed.py) folded into the rows
 * the panels show, plus the derived facts: per-process indicators, ATT&CK
 * techniques from observed behaviour only (the ids are then checked against
 * the knowledge index; an id MITRE does not define is never shown), the IOC
 * summary, and the "only important" filters. Pure: no React, no fetching.
 */

export type SourceState = { live: boolean; reason: string; note: string }
export type Sources = Record<'network' | 'http_decrypted' | 'threats' | 'processes' | 'files' | 'stats' | 'actions' | 'browser', SourceState>

export interface Grant {
  runId: string
  analyzerId: string
  controlMode: string
  mayControl: boolean
  extendMaxSeconds: number
  idleFallbackSeconds: number
  durationSeconds: number
  sessionEndsAt: string
  automationProfile: { id: string; name: string } | null
}

export interface Hello {
  run: string
  route: string
  job: string
  publishedAt: number
  endsBy: number
  interactive: boolean
  controlMode: string
  guestNet: string
  sources: Sources
  /** A finished run's recorded feed (APIARY#4338 addendum 2), replayed beside its recording. */
  recorded: boolean
}

export interface ControlState {
  controlMode: string
  controllable: boolean
  mode: 'analyst' | 'automation' | string
  modeSince: number
  started: number
  endsBy: number
  capEndsBy: number
  idleFallback: number
  stopping: boolean
  ended: boolean
}

export type Conn = {
  conn: string
  proto: string
  client: string
  server: string
  serverIp: string
  serverPort: number
  first: number
  last: number
  pktsOut: number
  pktsIn: number
  bytesOut: number
  bytesIn: number
  sni: string
  state: string
  /** Country of the server address (the sandbox host's GeoLite2 lookup), '' when unknown. */
  cc: string
}

export type Header = {
  name: string
  value: string
}

export type HttpRow = {
  id: string
  conn: string
  source: 'pcap' | 'mitm'
  t: number
  method: string
  url: string
  host: string
  path: string
  version: string
  client: string
  server: string
  sni: string
  reqHeaders: Header[]
  reqBodyPreview: string
  reqBodySize: number
  reqBodyOffset: number | null
  reqBodyLen: number
  status: number
  reason: string
  respHeaders: Header[]
  respBodyPreview: string
  respBodySize: number
  respBodyOffset: number | null
  respBodyLen: number
  contentType: string
  contentEncoding: string
  truncated: boolean
  error: string
  mitmTruncated: { request: boolean; response: boolean }
}

export type DnsRow = {
  id: string
  t: number
  qname: string
  qtype: string
  response: boolean
  rcode: number
  answers: Array<{ type: string; value: string }>
  server: string
}

export type AlertRow = {
  id: string
  t: number | string
  src: string
  dst: string
  proto: string
  sid: number | null
  signature: string
  category: string
  severity: number
  level: string
}

export type ProcRow = {
  pid: number
  ppid: number
  uid: number
  name: string
  cmd: string
  exe: string
  cwd: string
  t: number
  exited: number | null
  /** Who ran it and at which integrity level (Windows, from Sysmon). */
  user: string
  integrity: string
}

export type FileRow = {
  id: string
  t: number
  op: string
  path: string
  size: number
  sha256: string
  magic: string
  /** The writing process, where the source names it (the Windows guest's Sysmon log). */
  process: string
}

export type ActionRow = {
  id: string
  t: number
  by: string
  actor: string
  action: string
  detail: Record<string, unknown>
}

export type DebugRow = {
  id: string
  t: number
  kind: string
  text: string
}

export type StatPoint = {
  t: number
  cpu: number | null
  rssKib: number | null
  /** Guest memory in use, percent (balloon available minus unused), when the guest reports it. */
  memPct: number | null
}

export interface WorkspaceState {
  grant: Grant | null
  hello: Hello | null
  control: ControlState | null
  ended: string
  conns: Record<string, Conn | undefined>
  connOrder: string[]
  dns: DnsRow[]
  http: Record<string, HttpRow | undefined>
  httpOrder: string[]
  alerts: AlertRow[]
  procs: Record<number, ProcRow | undefined>
  procOrder: number[]
  files: FileRow[]
  actions: ActionRow[]
  debug: DebugRow[]
  stats: StatPoint[]
  events: number
}

export const LIMITS = { conns: 4000, dns: 5000, http: 3000, alerts: 2000, procs: 3000, files: 5000, actions: 1000, debug: 500, stats: 300 }

export const emptyWorkspace = (): WorkspaceState => ({
  grant: null,
  hello: null,
  control: null,
  ended: '',
  conns: {},
  connOrder: [],
  dns: [],
  http: {},
  httpOrder: [],
  alerts: [],
  procs: {},
  procOrder: [],
  files: [],
  actions: [],
  debug: [],
  stats: [],
  events: 0,
})

type Raw = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const headersOf = (v: unknown): Header[] =>
  Array.isArray(v) ? v.flatMap((h) => (Array.isArray(h) && typeof h[0] === 'string' && typeof h[1] === 'string' ? [{ name: h[0], value: h[1] }] : [])) : []
const tail = <T>(list: T[], limit: number) => (list.length > limit ? list.slice(list.length - limit) : list)

export function grantOf(raw: Raw): Grant {
  const profile = raw.automation_profile as Raw | null
  return {
    runId: str(raw.run_id),
    analyzerId: str(raw.analyzer_id),
    controlMode: str(raw.control_mode) || 'automatic',
    mayControl: raw.may_control === true,
    extendMaxSeconds: num(raw.extend_max_seconds),
    idleFallbackSeconds: num(raw.idle_fallback_seconds),
    durationSeconds: num(raw.duration_seconds),
    sessionEndsAt: str(raw.session_ends_at),
    automationProfile: profile && typeof profile === 'object' ? { id: str(profile.id), name: str(profile.name) } : null,
  }
}

function sourcesOf(raw: unknown): Sources {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Raw | undefined>
  const one = (key: string): SourceState => ({ live: s[key]?.live === true, reason: str(s[key]?.reason), note: str(s[key]?.note) })
  return {
    network: one('network'),
    http_decrypted: one('http_decrypted'),
    threats: one('threats'),
    processes: one('processes'),
    files: one('files'),
    stats: one('stats'),
    actions: one('actions'),
    browser: one('browser'),
  }
}

function connOf(e: Raw): Conn {
  return {
    conn: str(e.conn),
    proto: str(e.proto),
    client: str(e.client),
    server: str(e.server),
    serverIp: str(e.server_ip),
    serverPort: num(e.server_port),
    first: num(e.first),
    last: num(e.last),
    pktsOut: num(e.pkts_out),
    pktsIn: num(e.pkts_in),
    bytesOut: num(e.bytes_out),
    bytesIn: num(e.bytes_in),
    sni: str(e.sni),
    state: str(e.state),
    cc: str(e.cc).slice(0, 2),
  }
}

function httpOf(e: Raw): HttpRow {
  const mitm = e.source === 'mitm'
  const reqBody = (e.req_body ?? {}) as Raw
  const respBody = (e.resp_body ?? {}) as Raw
  return {
    id: str(e.id),
    conn: str(e.conn),
    source: mitm ? 'mitm' : 'pcap',
    t: num(e.t),
    method: str(e.method),
    url: str(e.url),
    host: str(e.host),
    path: str(e.path),
    version: str(e.version),
    client: str(e.client),
    server: str(e.server),
    sni: str(e.sni),
    reqHeaders: headersOf(e.req_headers),
    reqBodyPreview: str(e.req_body_preview),
    reqBodySize: num(e.req_body_size),
    reqBodyOffset: numOrNull(e.req_body_offset),
    reqBodyLen: num(e.req_body_len),
    status: num(e.status),
    reason: str(e.reason),
    respHeaders: headersOf(e.resp_headers),
    respBodyPreview: str(e.resp_body_preview),
    respBodySize: num(e.resp_body_size),
    respBodyOffset: numOrNull(e.resp_body_offset),
    respBodyLen: num(e.resp_body_len),
    contentType: str(e.content_type),
    contentEncoding: str(e.content_encoding),
    truncated: e.truncated === true,
    error: str(e.error),
    mitmTruncated: { request: reqBody.truncated === true, response: respBody.truncated === true },
  }
}

/** Folds a batch of host events into the state; returns a new state when anything changed. */
export function applyEvents(state: WorkspaceState, events: Raw[]): WorkspaceState {
  if (!events.length) return state
  let s: WorkspaceState = { ...state, events: state.events + events.length }
  let conns: Record<string, Conn | undefined> | null = null
  let http: Record<string, HttpRow | undefined> | null = null
  let procs: Record<number, ProcRow | undefined> | null = null
  const dns: DnsRow[] = []
  const alerts: AlertRow[] = []
  const files: FileRow[] = []
  const actions: ActionRow[] = []
  const debug: DebugRow[] = []
  const stats: StatPoint[] = []
  const connOrder: string[] = []
  const httpOrder: string[] = []
  const procOrder: number[] = []
  let n = state.events
  for (const e of events) {
    n += 1
    const k = str(e.k)
    const t = num(e.t, Date.now() / 1000)
    switch (k) {
      case 'grant':
        s.grant = grantOf(e)
        break
      case 'hello': {
        // A (re)opened feed replays the run from its start: begin again.
        const grant = s.grant
        s = { ...emptyWorkspace(), grant, events: s.events }
        conns = http = procs = null
        dns.length = alerts.length = files.length = actions.length = debug.length = stats.length = 0
        connOrder.length = httpOrder.length = procOrder.length = 0
        s.hello = {
          run: str(e.run),
          route: str(e.route),
          job: str(e.job),
          publishedAt: num(e.published_at),
          endsBy: num(e.ends_by),
          interactive: e.interactive === true,
          controlMode: str(e.control_mode) || 'automatic',
          guestNet: str(e.guest_net),
          sources: sourcesOf(e.sources),
          recorded: e.recorded === true,
        }
        break
      }
      case 'control':
        if (e.source === 'guest') {
          // The guest monitor saying what it did with the host's key.
          debug.push({ id: `g${n}`, t, kind: 'guest-control', text: str(e.msg) })
          break
        }
        s.control = {
          controlMode: str(e.control_mode),
          controllable: e.controllable === true,
          mode: str(e.mode),
          modeSince: num(e.mode_since),
          started: num(e.started),
          endsBy: num(e.ends_by),
          capEndsBy: num(e.cap_ends_by),
          idleFallback: num(e.idle_fallback),
          stopping: e.stopping === true,
          ended: e.ended === true,
        }
        break
      case 'conn':
      case 'conn_update': {
        conns ??= { ...s.conns }
        const c = connOf(e)
        if (!c.conn) break
        if (!conns[c.conn] && !connOrder.includes(c.conn)) connOrder.push(c.conn)
        conns[c.conn] = c
        break
      }
      case 'dns':
        dns.push({ id: `d${n}`, t, qname: str(e.qname), qtype: str(e.qtype), response: e.response === true, rcode: num(e.rcode), answers: Array.isArray(e.answers) ? (e.answers as Raw[]).map((a) => ({ type: str(a.type), value: str(a.value) })) : [], server: str(e.server) })
        break
      case 'http': {
        http ??= { ...s.http }
        const row = httpOf(e)
        if (!row.id) break
        if (!http[row.id]) httpOrder.push(row.id)
        http[row.id] = row
        break
      }
      case 'http_response': {
        http ??= { ...s.http }
        const id = str(e.id)
        const row = http[id]
        if (!row) break
        http[id] = {
          ...row,
          status: num(e.status),
          reason: str(e.reason),
          respHeaders: headersOf(e.resp_headers),
          respBodyPreview: str(e.resp_body_preview),
          respBodySize: num(e.resp_body_size),
          respBodyOffset: numOrNull(e.resp_body_offset),
          respBodyLen: num(e.resp_body_len),
          contentType: str(e.content_type),
          contentEncoding: str(e.content_encoding),
          truncated: e.truncated === true,
        }
        break
      }
      case 'alert':
        alerts.push({ id: `a${n}`, t: typeof e.t === 'string' ? e.t : t, src: str(e.src), dst: str(e.dst), proto: str(e.proto), sid: numOrNull(e.sid), signature: str(e.signature), category: str(e.category), severity: num(e.severity, 3), level: str(e.level) || 'low' })
        break
      case 'proc': {
        procs ??= { ...s.procs }
        const pid = num(e.pid, -1)
        if (pid < 0) break
        if (!procs[pid]) procOrder.push(pid)
        procs[pid] = { pid, ppid: num(e.ppid), uid: num(e.uid, -1), name: str(e.name), cmd: str(e.cmd), exe: str(e.exe), cwd: str(e.cwd), t, exited: null, user: str(e.user), integrity: str(e.integrity) }
        break
      }
      case 'proc_exit': {
        procs ??= { ...s.procs }
        const pid = num(e.pid, -1)
        const prev = procs[pid]
        if (prev) procs[pid] = { ...prev, exited: t }
        break
      }
      case 'file':
        files.push({ id: `f${n}`, t, op: str(e.op), path: str(e.path), size: num(e.size, -1), sha256: str(e.sha256), magic: str(e.magic), process: str(e.process) })
        break
      case 'action':
        actions.push({ id: `x${num(e.seq, n)}`, t, by: str(e.by), actor: str(e.actor), action: str(e.action), detail: (e.detail && typeof e.detail === 'object' ? e.detail : {}) as Record<string, unknown> })
        break
      case 'stats':
        {
          const total = numOrNull(e.guest_total_kib)
          const free = numOrNull(e.guest_free_kib)
          stats.push({ t, cpu: numOrNull(e.cpu_pct), rssKib: numOrNull(e.rss_kib), memPct: total && free !== null ? Math.round(((total - free) / total) * 1000) / 10 : null })
        }
        break
      case 'end':
        s.ended = str(e.reason) || 'ended'
        debug.push({ id: `g${n}`, t, kind: 'end', text: `Live session ended: ${s.ended}` })
        break
      case 'note':
      case 'notice':
      case 'tls_failure':
        debug.push({ id: `g${n}`, t, kind: k, text: k === 'tls_failure' ? `TLS refused (${str(e.side)}): ${str(e.sni) || str(e.client)} ${str(e.error)}` : str(e.msg) })
        break
      default:
        if (k === 'control' || !k) break
        debug.push({ id: `g${n}`, t, kind: k, text: JSON.stringify(e).slice(0, 400) })
    }
  }
  if (conns) {
    s.conns = conns
    s.connOrder = tail([...s.connOrder, ...connOrder], LIMITS.conns)
  }
  if (http) {
    s.http = http
    s.httpOrder = tail([...s.httpOrder, ...httpOrder], LIMITS.http)
  }
  if (procs) {
    s.procs = procs
    s.procOrder = tail([...s.procOrder, ...procOrder], LIMITS.procs)
  }
  if (dns.length) s.dns = tail([...s.dns, ...dns], LIMITS.dns)
  if (alerts.length) s.alerts = tail([...s.alerts, ...alerts], LIMITS.alerts)
  if (files.length) s.files = tail([...s.files, ...files], LIMITS.files)
  if (actions.length) s.actions = tail([...s.actions, ...actions], LIMITS.actions)
  if (debug.length) s.debug = tail([...s.debug, ...debug], LIMITS.debug)
  if (stats.length) s.stats = tail([...s.stats, ...stats], LIMITS.stats)
  return s
}

/** The rows in arrival order, the missing ones skipped. */
export const httpRows = (s: WorkspaceState): HttpRow[] => s.httpOrder.flatMap((id) => { const r = s.http[id]; return r ? [r] : [] })
export const connRows = (s: WorkspaceState): Conn[] => s.connOrder.flatMap((id) => { const c = s.conns[id]; return c ? [c] : [] })
export const procRows = (s: WorkspaceState): ProcRow[] => s.procOrder.flatMap((pid) => { const p = s.procs[pid]; return p ? [p] : [] })

// ---- time ------------------------------------------------------------------------

/** The run's zero: when the guest came up. */
export const startOf = (s: WorkspaceState) => s.control?.started || s.hello?.publishedAt || 0

/** "+12.3 s" from the run's start; absolute epoch seconds or ISO strings in. */
export function timeshift(t: number | string, start: number): string {
  const epoch = typeof t === 'string' ? Date.parse(t) / 1000 : t
  if (!Number.isFinite(epoch) || !start) return '—'
  const d = epoch - start
  return `${d < 0 ? '-' : '+'}${Math.abs(d).toFixed(1)} s`
}

export function countdown(endsBy: number, now: number): string {
  const left = Math.max(0, Math.round(endsBy - now))
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
}

// ---- status ------------------------------------------------------------------------

export type Pill = { label: string; color: 'gray' | 'orange' | 'green' | 'blue' | 'red' }

export function statusPill(s: WorkspaceState): Pill {
  if (s.hello?.recorded) return { label: 'Recorded', color: 'blue' }
  if (s.ended) return { label: 'Ended', color: 'gray' }
  if (!s.hello) return { label: 'Starting', color: 'gray' }
  if (s.control?.stopping) return { label: 'Stopping: collecting evidence', color: 'blue' }
  if (s.control?.controllable && s.control.mode === 'analyst') return { label: 'Interactive: you control this VM', color: 'orange' }
  if (s.hello.interactive && !s.control?.controllable) return { label: 'Interactive', color: 'orange' }
  return { label: 'Automated', color: 'green' }
}

// ---- processes ----------------------------------------------------------------------

export type Indicator = 'network' | 'script' | 'persistence' | 'tmp-exec' | 'discovery' | 'evasion' | 'permissions' | 'privilege'

const RULES: Array<{ indicator: Indicator; re: RegExp }> = [
  { indicator: 'network', re: /\b(curl|wget|nc|ncat|socat|ssh|scp|sftp|ftp|tftp|telnet|busybox\s+(wget|tftp))\b|https?:\/\//i },
  { indicator: 'script', re: /(^|\/)(sh|bash|dash|zsh|ksh|python[0-9.]*|perl|php|node|ruby|lua|powershell|pwsh)\b/i },
  { indicator: 'persistence', re: /crontab|\/etc\/cron|systemctl\s+(enable|daemon-reload)|\/etc\/systemd\/system|rc\.local|\.bashrc|\.profile|authorized_keys|\/etc\/init\.d/i },
  { indicator: 'tmp-exec', re: /(^|\s)\/(tmp|dev\/shm|var\/tmp)\// },
  { indicator: 'discovery', re: /\b(uname|whoami|hostname|ifconfig|lscpu|nproc|ps\s|netstat|ss\s+-|ip\s+(a|addr|route))\b|\/proc\/cpuinfo|\bid\b/ },
  { indicator: 'evasion', re: /history\s+-c|HISTFILE|base64\s+(-d|--decode)|rm\s+-rf|kill\s+-9|unlink|shred/i },
  { indicator: 'permissions', re: /\bchmod\b|\bchown\b/ },
  { indicator: 'privilege', re: /\bsudo\b|\bsu\s|setuid|pkexec/ },
]

/** The guest's own instrumentation (the runner's sample window, the monitor,
 * the interaction module): shown, marked, and never "important". */
const TOOLING = /honeypot-(interact|monitor|guest-runner|pe-forensics|payload-classifier|clean-strings)|^timeout --signal=TERM --kill-after|^strace -ff -tt -yy|^setpriv --reuid=1500/

export const isInstrumentation = (p: Pick<ProcRow, 'cmd'>): boolean => TOOLING.test(p.cmd)

export function indicatorsOf(p: Pick<ProcRow, 'cmd' | 'exe'>): Indicator[] {
  if (isInstrumentation(p)) return []
  const text = `${p.cmd} ${p.exe}`
  const out = RULES.filter((r) => r.re.test(text)).map((r) => r.indicator)
  if (/^\/(tmp|dev\/shm|var\/tmp)\//.test(p.exe) && !out.includes('tmp-exec')) out.push('tmp-exec')
  return out
}

/** Techniques a process's own observed command line shows, with the evidence. */
const TECHNIQUES: Array<{ id: string; re: RegExp; what: string }> = [
  { id: 'T1059.004', re: /(^|\/|\s)(sh|bash|dash|zsh|ksh)\s+-c\b/, what: 'runs a Unix shell command line' },
  { id: 'T1059.006', re: /(^|\/)python[0-9.]*\s/, what: 'runs Python' },
  { id: 'T1059.001', re: /powershell|pwsh/i, what: 'runs PowerShell' },
  { id: 'T1105', re: /\b(curl|wget|tftp|ftp)\b.*\b(https?|ftp|tftp):\/\/|\bbusybox\s+(wget|tftp)\b/i, what: 'fetches a file from a remote host' },
  { id: 'T1053.003', re: /crontab|\/etc\/cron/i, what: 'touches cron' },
  { id: 'T1543.002', re: /systemctl\s+enable|\/etc\/systemd\/system/i, what: 'installs or enables a systemd service' },
  { id: 'T1222.002', re: /\bchmod\b/, what: 'changes file permissions' },
  { id: 'T1082', re: /\buname\b|\blscpu\b|\/proc\/cpuinfo|\bnproc\b/, what: 'reads system information' },
  { id: 'T1033', re: /\bwhoami\b|(^|\s)id(\s|$)/, what: 'asks who the user is' },
  { id: 'T1016', re: /\bifconfig\b|\bip\s+(a|addr|route)\b|\broute\s+-n\b/, what: 'reads the network configuration' },
  { id: 'T1057', re: /(^|\/|\s)ps(\s|$)/, what: 'lists processes' },
  { id: 'T1070.003', re: /history\s+-c|HISTFILE/, what: 'clears or disables the shell history' },
  { id: 'T1140', re: /base64\s+(-d|--decode)/, what: 'decodes data' },
  { id: 'T1098.004', re: /authorized_keys/, what: 'touches SSH authorized keys' },
]

export type TechniqueHit = { id: string; evidence: string }

export function techniquesOf(p: Pick<ProcRow, 'cmd'>): TechniqueHit[] {
  return TECHNIQUES.filter((t) => t.re.test(p.cmd)).map((t) => ({ id: t.id, evidence: `${t.what}: ${p.cmd.slice(0, 200)}` }))
}

/** Techniques the run's file writes show (no process attribution: inotify has none). */
export function fileTechniques(files: FileRow[]): TechniqueHit[] {
  const out: TechniqueHit[] = []
  const add = (id: string, evidence: string) => {
    if (!out.some((h) => h.id === id)) out.push({ id, evidence })
  }
  for (const f of files) {
    if (f.op === 'delete') continue
    if (/\/etc\/cron|\/var\/spool\/cron/.test(f.path)) add('T1053.003', `writes ${f.path}`)
    if (/\/etc\/systemd\/system\//.test(f.path)) add('T1543.002', `writes ${f.path}`)
    if (/authorized_keys$/.test(f.path)) add('T1098.004', `writes ${f.path}`)
    if (/\/(\.bashrc|\.profile|\.bash_profile)$|\/etc\/profile\.d\//.test(f.path)) add('T1546.004', `writes ${f.path}`)
    if (/rc\.local$/.test(f.path)) add('T1037.004', `writes ${f.path}`)
    if ((f.magic === 'elf' || f.magic === 'script') && /^\/(tmp|dev\/shm|var\/tmp)\//.test(f.path)) add('T1105', `drops ${f.magic} ${f.path}`)
  }
  return out
}

export interface TreeNode {
  proc: ProcRow
  depth: number
  indicators: Indicator[]
  children: number
}

/** Processes as a tree, depth first, parents before children; roots are processes whose parent is not in the list. */
export function processTree(s: WorkspaceState, filter = '', onlyImportant = false): TreeNode[] {
  const procs = procRows(s)
  const byParent = new Map<number, ProcRow[]>()
  const known = new Set(procs.map((p) => p.pid))
  for (const p of procs) {
    const key = known.has(p.ppid) && p.ppid !== p.pid ? p.ppid : -1
    byParent.set(key, [...(byParent.get(key) ?? []), p])
  }
  const needle = filter.trim().toLowerCase()
  const keep = (p: ProcRow) =>
    (!needle || String(p.pid) === needle || p.name.toLowerCase().includes(needle) || p.cmd.toLowerCase().includes(needle)) && (!onlyImportant || indicatorsOf(p).length > 0)
  const out: TreeNode[] = []
  const walk = (parent: number, depth: number) => {
    for (const p of byParent.get(parent) ?? []) {
      if (depth > 64) return
      if (keep(p)) out.push({ proc: p, depth: needle || onlyImportant ? 0 : depth, indicators: indicatorsOf(p), children: (byParent.get(p.pid) ?? []).length })
      walk(p.pid, depth + 1)
    }
  }
  walk(-1, 0)
  return out
}

// ---- importance ----------------------------------------------------------------------

const IP_LITERAL = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/
const RISKY_TYPES = /application\/(octet-stream|x-msdownload|x-dosexec|x-executable|x-elf|x-sh|java-archive|zip|x-7z|vnd\.ms|x-msi)|text\/x-shellscript/i
const COMMON_PORTS = new Set([53, 80, 443, 123])

export const important = {
  http: (r: HttpRow, alerts: AlertRow[]) =>
    r.method !== 'GET' || r.status >= 400 || RISKY_TYPES.test(r.contentType) || IP_LITERAL.test(r.host) || alerts.some((a) => a.dst.startsWith(r.server.split(':')[0]) || a.src.startsWith(r.server.split(':')[0])),
  conn: (c: Conn, alerts: AlertRow[]) => !COMMON_PORTS.has(c.serverPort) || alerts.some((a) => a.dst.startsWith(`${c.serverIp}:`) || a.src.startsWith(`${c.serverIp}:`)),
  dns: (d: DnsRow) => d.rcode !== 0 || d.qtype === 'TXT' || d.qname.length > 40 || /\d{6,}|[a-z0-9]{24,}/i.test(d.qname.split('.')[0] ?? ''),
  alert: (a: AlertRow) => a.severity <= 2,
  file: (f: FileRow) => f.magic === 'elf' || f.magic === 'pe' || f.magic === 'script' || f.op === 'chmod-exec' || /cron|systemd\/system|authorized_keys|rc\.local|\.bashrc|\.profile/.test(f.path),
}

export const matches = (needle: string, ...fields: Array<string | number>) => {
  const n = needle.trim().toLowerCase()
  return !n || fields.some((f) => String(f).toLowerCase().includes(n))
}

// ---- IOCs ---------------------------------------------------------------------------

export type IocKind = 'domain' | 'ip' | 'url' | 'sha256' | 'file'
export type Ioc = {
  kind: IocKind
  value: string
  reputation: 'malicious' | 'unknown'
  why: string
}

/** Every indicator the live run has shown so far. Reputation is "malicious" only
 * where a Suricata alert of this run names it; everything else is "unknown"
 * (no outside reputation is consulted here). */
export function iocsOf(s: WorkspaceState): Ioc[] {
  const out = new Map<string, Ioc>()
  const alerted = new Set(s.alerts.flatMap((a) => [a.src.split(':')[0], a.dst.split(':')[0]]))
  const guestNet = s.hello?.guestNet ?? ''
  const internal = (ip: string) => (guestNet && ip.startsWith(guestNet)) || /^(198\.18\.|10\.10\.10\.|127\.|0\.0\.0\.0)/.test(ip)
  const add = (kind: IocKind, value: string, why: string) => {
    if (!value) return
    const key = `${kind}:${value}`
    if (!out.has(key)) out.set(key, { kind, value, why, reputation: kind === 'ip' && alerted.has(value) ? 'malicious' : 'unknown' })
  }
  for (const d of s.dns) if (!d.response && d.qname) add('domain', d.qname.toLowerCase(), 'DNS query')
  for (const id of s.httpOrder) {
    const r = s.http[id]
    if (!r) continue
    if (r.host && !IP_LITERAL.test(r.host)) add('domain', r.host.toLowerCase().replace(/:\d+$/, ''), 'HTTP host')
    add('url', r.url, `HTTP ${r.method}`)
  }
  for (const id of s.connOrder) {
    const c = s.conns[id]
    if (!c) continue
    if (c.sni) add('domain', c.sni.toLowerCase(), 'TLS server name')
    if (c.serverIp && !internal(c.serverIp)) add('ip', c.serverIp, `${c.proto} ${c.serverPort}`)
  }
  for (const f of s.files) {
    if (f.sha256) add('sha256', f.sha256, `${f.op} ${f.path}`)
    if (f.op !== 'delete') add('file', f.path, f.op)
  }
  return [...out.values()]
}

// ---- bytes ---------------------------------------------------------------------------

export function bytesOf(b64: string): Uint8Array {
  try {
    const bin = atob(b64)
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    return new Uint8Array()
  }
}

/** A slice of a stream direction joined from its messages (offset-addressed). */
export function sliceStream(messages: Array<{ dir: string; offset?: number; data: string }>, dir: 'out' | 'in', offset: number, length: number): Uint8Array {
  const parts = messages.filter((m) => m.dir === dir && typeof m.offset === 'number').sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0))
  const out = new Uint8Array(length)
  let filled = 0
  for (const m of parts) {
    const bytes = bytesOf(m.data)
    const start = m.offset ?? 0
    const end = start + bytes.length
    const from = Math.max(start, offset)
    const to = Math.min(end, offset + length)
    if (to > from) {
      out.set(bytes.subarray(from - start, to - start), from - offset)
      filled = Math.max(filled, to - offset)
    }
  }
  return out.subarray(0, filled)
}


// ---- row presentation (APIARY#4338 addendum 2) -----------------------------------------

export type TokenColor = 'default' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'cyan' | 'blue' | 'purple' | 'pink' | 'gray'

/** H1 / H2 / H3 from the request's version string. */
export function protoLabel(version: string): string {
  const v = version.toUpperCase()
  if (v.includes('3')) return 'H3'
  if (v.includes('2')) return 'H2'
  return v ? 'H1' : '—'
}

/** A status pill's colour by class: 2xx green, 3xx teal, 4xx orange, 5xx red. */
export function statusColor(status: number): TokenColor {
  if (status >= 500) return 'red'
  if (status >= 400) return 'orange'
  if (status >= 300) return 'teal'
  if (status >= 200) return 'green'
  return 'gray'
}

export type ContentKind = 'html' | 'script' | 'style' | 'image' | 'font' | 'json' | 'binary' | 'text' | 'media' | 'none'

export function contentKind(contentType: string): ContentKind {
  const c = contentType.toLowerCase()
  if (!c) return 'none'
  if (c.includes('html')) return 'html'
  if (c.includes('javascript') || c.includes('ecmascript')) return 'script'
  if (c.includes('css')) return 'style'
  if (c.startsWith('image/')) return 'image'
  if (c.startsWith('font/') || c.includes('woff')) return 'font'
  if (c.includes('json')) return 'json'
  if (c.startsWith('audio/') || c.startsWith('video/')) return 'media'
  if (c.startsWith('text/') || c.includes('xml')) return 'text'
  return 'binary'
}

export const CONTENT_COLOR: Record<ContentKind, TokenColor> = {
  html: 'blue',
  script: 'orange',
  style: 'purple',
  image: 'teal',
  font: 'gray',
  json: 'cyan',
  binary: 'red',
  text: 'gray',
  media: 'pink',
  none: 'gray',
}

/** The browser's own background traffic: no Sec-Fetch metadata, which every
 * request a page makes carries (decrypted rows only; plaintext rows say nothing). */
export const isSystemRequest = (r: Pick<HttpRow, 'source' | 'reqHeaders'>): boolean =>
  r.source === 'mitm' && !r.reqHeaders.some((h) => h.name.toLowerCase() === 'sec-fetch-site')

/** Country of an HTTP row's server, from the connection list's lookup. */
export function countryOf(s: WorkspaceState, server: string): string {
  const ip = server.replace(/^\[|\](:\d+)?$|:\d+$/g, '')
  for (const id of s.connOrder) {
    const c = s.conns[id]
    if (c && c.serverIp === ip && c.cc) return c.cc
  }
  return ''
}

/** A country code as its regional-indicator flag (two letters). */
export function flagOf(cc: string): string {
  if (!/^[A-Za-z]{2}$/.test(cc)) return ''
  return String.fromCodePoint(...cc.toUpperCase().split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

/** "+12.345 s" with milliseconds, for the dense tables. */
export function timeshiftMs(t: number | string, start: number): string {
  const epoch = typeof t === 'string' ? Date.parse(t) / 1000 : t
  if (!Number.isFinite(epoch) || !start) return '—'
  const d = epoch - start
  return `${d < 0 ? '-' : '+'}${Math.abs(d).toFixed(3)}`
}
