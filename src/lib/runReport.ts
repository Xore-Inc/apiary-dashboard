// The run report's model (APIARY #4102, phase 2): pure functions that turn a
// sandbox run's stored record into the process tree, its counters, verdicts and
// the "only important" view. No I/O, so every rule here is unit-tested.
//
// A platform that does not record a thing says so: the Linux sandbox has no
// parent chain and no per-process API log, so its processes carry `counters:
// null` and no parent, and the tab states that instead of showing zeros.

import type { SandboxProcess } from '#/data/types'

/** What one process did during the run. `null` where the platform does not record it. */
export interface ReportCounters {
  /** API calls the sandbox logged for the process. */
  apiCalls: number
  /** File reads, writes and deletes. */
  files: number
  /** Registry calls of any kind. */
  registry: number
  /** Module loads. */
  modules: number
  /** Network calls. */
  network: number
}

/** The matrix's classes. `key` is the sample's own process, which is what the run is about. */
export type ProcessVerdict = 'malicious' | 'suspicious' | 'key' | 'benign'

export interface ReportProcess {
  /** Unique within one report: the pid plus its position in the tree. */
  key: string
  pid: number
  parentPid: number | null
  name: string
  commandLine: string
  path: string
  depth: number
  counters: ReportCounters | null
  /** The root sample, or a process that wrote or deleted a file, changed the
   * registry or made a network call. The "only important" filter keeps these
   * and the chain of parents that leads to them. */
  important: boolean
  /** Malicious: wrote to disk or the registry and used the network. Suspicious:
   * any one of those. Key: the sample's own process. Otherwise benign. */
  verdict: ProcessVerdict
  children: ReportProcess[]
  /** CAPE's raw record for the process, kept whole for the process page. */
  record?: Record<string, unknown>
}

const REGISTRY_WRITE = /(SetValue|CreateKey|DeleteKey|DeleteValue)/i
const REGISTRY =
  /(OpenKey|CreateKey|SetValue|DeleteKey|DeleteValue|QueryValue|EnumerateKey|EnumerateValue|QueryKey)/i
const MODULE = /(LdrLoadDll|LoadLibrary|LdrGetDllHandle)/i
const NETWORK =
  /^(WSA|socket|connect|send|recv|getaddrinfo|GetAddrInfo|InternetConnect|InternetOpen|HttpOpenRequest|HttpSendRequest|WinHttp|DnsQuery)/i

const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0
const text = (value: unknown): string =>
  typeof value === 'string' ? value : ''
const records = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value)
    ? value.filter(
        (v): v is Record<string, unknown> =>
          typeof v === 'object' && v !== null,
      )
    : []
const apiNames = (process: Record<string, unknown>): string[] =>
  records(process.calls).map((call) => text(call.api))

/** One `ps` line: `USER PID %CPU %MEM VSZ RSS TTY STAT START TIME COMMAND`. */
const PS_LINE =
  /^(\S+)\s+(\d+)\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+(.+)$/

/** The processes a run added and removed, from the guest's `ps` before and after
 * the sample. A process counts as the same one only when both its pid and its
 * command line match, so a reused pid shows as one removed and one added. */
export function psChanges(
  before: string[],
  after: string[],
): { added: string[]; removed: string[] } {
  const parse = (lines: string[]) => {
    const seen = new Map<string, string>()
    for (const line of lines) {
      const match = PS_LINE.exec(line.trim())
      if (!match) continue
      const [, , pid, command] = match
      seen.set(`${pid} ${command}`, `${pid} ${command}`)
    }
    return seen
  }
  const was = parse(before)
  const now = parse(after)
  return {
    added: [...now.keys()].filter((key) => !was.has(key)),
    removed: [...was.keys()].filter((key) => !now.has(key)),
  }
}

/** The Linux sandbox's processes: flat, since the sandbox records no parent
 * chain. `sample` is the file name the run started; the process running it is
 * the important one and the key one. */
export function linuxProcesses(
  added: string[],
  sample: string,
): ReportProcess[] {
  return added.flatMap((entry, index) => {
    const match = /^(\d+)\s+(.+)$/.exec(entry.trim())
    if (!match) return []
    const [, pid, commandLine] = match
    const name = commandLine.split(/\s+/)[0]?.split('/').pop() ?? commandLine
    const isSample = sample !== '' && commandLine.includes(sample)
    return [
      {
        key: `${pid}-${index}`,
        pid: Number(pid),
        parentPid: null,
        name,
        commandLine,
        path: '',
        depth: 0,
        counters: null,
        important: isSample,
        verdict: isSample ? 'key' : 'benign',
        children: [],
      },
    ]
  })
}

/** Programs a document or a page has no business starting: a shell, a downloader, an interpreter. */
const SPAWNED_TOOL =
  /^(sh|bash|dash|zsh|curl|wget|python3?|perl|nc|ncat|socat|chmod|base64|openssl|php|node)$/

/** The Linux desktop guest's process tree (APIARY#4182): the strace-derived list of
 * every process the run started, with its parent, nested by pid. The first process is
 * the opened program (the sample, LibreOffice with the document, the browser). */
export function traceProcesses(tree: SandboxProcess[]): ReportProcess[] {
  const nodes = new Map<number, ReportProcess>()
  tree.forEach((p, index) => {
    const name = p.image.split('/').pop() || p.image
    // APIARY#4400 (Windows): the guest image's own background and the sandbox's tooling are never important or the key process.
    const background = p.origin === 'baseline' || p.origin === 'tooling'
    const tool = SPAWNED_TOOL.test(name) && !background
    nodes.set(p.pid, {
      key: `${p.pid}-${index}`,
      pid: p.pid,
      parentPid: p.ppid || null,
      name,
      commandLine: p.commandLine,
      path: p.image,
      depth: 0,
      counters: null,
      important: !background && (index === 0 || tool || p.origin === 'sample'),
      verdict:
        index === 0 && !background ? 'key' : tool ? 'suspicious' : 'benign',
      children: [],
    })
  })
  const roots: ReportProcess[] = []
  for (const node of nodes.values()) {
    const parent =
      node.parentPid !== null ? nodes.get(node.parentPid) : undefined
    if (parent && parent !== node) parent.children.push(node)
    else roots.push(node)
  }
  const setDepth = (list: ReportProcess[], depth: number) =>
    list.forEach((n) => {
      n.depth = depth
      setDepth(n.children, depth + 1)
    })
  setDepth(roots, 0)
  return roots
}

/** What a CAPE process record shows: whether it wrote or deleted a file, changed the registry. */
function activityOf(detail: Record<string, unknown> | undefined): {
  wrote: boolean
  registryWrite: boolean
} {
  if (!detail) return { wrote: false, registryWrite: false }
  const activity = (detail.file_activities ?? {}) as Record<string, unknown>
  const wrote = [activity.write_files, activity.delete_files].some(
    (list) => Array.isArray(list) && list.length > 0,
  )
  const registryWrite = apiNames(detail).some((api) => REGISTRY_WRITE.test(api))
  return { wrote, registryWrite }
}

function countersOf(detail: Record<string, unknown>): ReportCounters {
  const activity = (detail.file_activities ?? {}) as Record<string, unknown>
  const files = [
    activity.read_files,
    activity.write_files,
    activity.delete_files,
  ].reduce<number>(
    (total, list) => total + (Array.isArray(list) ? list.length : 0),
    0,
  )
  const apis = apiNames(detail)
  return {
    apiCalls: apis.length,
    files,
    registry: apis.filter((api) => REGISTRY.test(api)).length,
    modules: apis.filter((api) => MODULE.test(api)).length,
    network: apis.filter((api) => NETWORK.test(api)).length,
  }
}

/** The verdict rule: see ReportProcess.verdict. */
function verdictOf(
  depth: number,
  counters: ReportCounters | null,
  activity: { wrote: boolean; registryWrite: boolean },
): ProcessVerdict {
  if (depth === 0) return 'key'
  const changed = activity.wrote || activity.registryWrite
  const network = (counters?.network ?? 0) > 0
  if (changed && network) return 'malicious'
  if (changed || network) return 'suspicious'
  return 'benign'
}

/** CAPE's processes: the tree from `behavior.processtree` with each process's
 * counters from `behavior.processes`. A process that CAPE lists but leaves out
 * of the tree is added at the top, so the record stays complete. */
export function capeProcesses(
  report: Record<string, unknown>,
): ReportProcess[] {
  const behavior = (report.behavior ?? {}) as Record<string, unknown>
  const details = records(behavior.processes)
  const byPid = new Map<number, Record<string, unknown>>()
  for (const detail of details) byPid.set(num(detail.process_id), detail)

  const counted = new Set<number>()
  const build = (
    node: Record<string, unknown>,
    depth: number,
    index: string,
    parentPid: number | null,
  ): ReportProcess => {
    const pid = num(node.pid)
    counted.add(pid)
    const detail = byPid.get(pid)
    const environ = (node.environ ?? detail?.environ ?? {}) as Record<
      string,
      unknown
    >
    const counters = detail ? countersOf(detail) : null
    const activity = activityOf(detail)
    const important =
      depth === 0 ||
      (detail !== undefined &&
        (activity.wrote ||
          activity.registryWrite ||
          (counters?.network ?? 0) > 0))
    return {
      key: `${pid}-${index}`,
      pid,
      parentPid,
      name: text(node.name) || text(detail?.process_name),
      commandLine: text(environ.CommandLine),
      path: text(node.module_path) || text(detail?.module_path),
      depth,
      counters,
      important,
      verdict: verdictOf(depth, counters, activity),
      children: records(node.children).map((child, i) =>
        build(child, depth + 1, `${index}.${i}`, pid),
      ),
      record: detail,
    }
  }

  const tree = records(behavior.processtree).map((node, i) =>
    build(node, 0, String(i), num(node.parent_id) || null),
  )
  const orphans = details
    .filter((detail) => !counted.has(num(detail.process_id)))
    .map((detail, i): ReportProcess => {
      const pid = num(detail.process_id)
      const environ = (detail.environ ?? {}) as Record<string, unknown>
      const counters = countersOf(detail)
      const activity = activityOf(detail)
      return {
        key: `${pid}-orphan-${i}`,
        pid,
        parentPid: num(detail.parent_id) || null,
        name: text(detail.process_name),
        commandLine: text(environ.CommandLine),
        path: text(detail.module_path),
        depth: 0,
        counters,
        important:
          activity.wrote || activity.registryWrite || counters.network > 0,
        verdict: verdictOf(1, counters, activity),
        children: [],
        record: detail,
      }
    })
  return [...tree, ...orphans]
}

/** The view with "only important" on: every important process and the chain of
 * parents that leads to it. Nothing else is dropped. */
export function importantOnly(nodes: ReportProcess[]): ReportProcess[] {
  return nodes.flatMap((node) => {
    const children = importantOnly(node.children)
    return node.important || children.length > 0 ? [{ ...node, children }] : []
  })
}

/** Every process in the tree, depth first. */
export function flattenProcesses(nodes: ReportProcess[]): ReportProcess[] {
  return nodes.flatMap((node) => [node, ...flattenProcesses(node.children)])
}

/** How many processes the tree holds, counting every level. */
export function countProcesses(nodes: ReportProcess[]): number {
  return nodes.reduce(
    (total, node) => total + 1 + countProcesses(node.children),
    0,
  )
}
