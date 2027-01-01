// Wire → page mapping for the evidence slice (payloads, analysis results,
// sandbox, Ghidra, CAPE, GitHub analysis, RevDeck, Workbench). Pure
// functions over the shapes in ../contracts/evidence; nothing here fetches.
//
// The page types stay exactly as they render today. Where the wire is a
// superset the extras are dropped, and where it is a subset the lost page
// fields are named in the doc comment on that adapter (and in the slice's
// gaps) rather than widening a page type to hold them.
import type { ArtifactRow } from '../queries.contract'
import type {
  AnalyzerCatalog,
  AnalyzerId,
  AnalyzerInfo,
  AnalyzerOptions,
  AnalysisResult,
  GpuJob,
  CapeRun,
  CapturedPayload,
  CountRow,
  FacetOption,
  GhidraAnalysis,
  GhidraFunction,
  GithubAnalysis,
  GithubStatus,
  Ioc,
  ModelHealth,
  PayloadAnalysis,
  PayloadClassification,
  RevDeckRun,
  RevDeckFollowups,
  RevDeckMessage,
  RevDeckStep,
  IdsRecord,
  SandboxRecording,
  SandboxRun,
  WorkbenchRecipe,
  DeterministicHistoryEntry,
  DeterministicResult,
  PayloadWorkbenchAnalysis,
  WorkbenchRun,
  WorkbenchRunChild,
} from '../types'
import type {
  AnalyzerCatalogWire,
  ArtifactListWire,
  CapeRunPageWire,
  CapeRunWire,
  CreateWorkbenchRunBody,
  RunComparisonBody,
  GhidraCallGraphWire,
  GhidraAnnotationEntriesWire,
  GhidraRefWire,
  GhidraRunDetailWire,
  GhidraRunPageWire,
  GithubAnalysisPageWire,
  GithubAnalysisWire,
  GpuJobWire,
  MlHealthWire,
  PayloadClassificationWire,
  PayloadDetailWire,
  PayloadPageWire,
  RevDeckRunPageWire,
  RevDeckCitationWire,
  RevDeckFollowupsWire,
  RevDeckMessageWire,
  RevDeckRunWire,
  RevDeckStepWire,
  IdsWire,
  RecordingWire,
  SandboxRunDetailWire,
  SandboxRunPageWire,
  SaveWorkbenchRecipeBody,
  WorkbenchAnalyzerWire,
  WorkbenchOptionsWire,
  WorkbenchRunEnvelopeWire,
  WorkbenchRunListWire,
  WorkbenchRecipeWire,
  WorkbenchDeterministicWire,
  WorkbenchRunWire,
  WorkbenchStaticWire,
  WorkbenchSelectionWire,
  YaraRunPageWire,
} from '../contracts/evidence'
import {
  runSpecOf,
  sandboxRunOptionsOf,
  wireRunPrivacy,
  wireSandboxRunOptions,
} from './runOptions'
import { netGwOf } from './netgw'
import { psChanges } from '#/lib/runReport'
import type {
  RunComparisonConfig,
  RunPrivacy,
  SandboxRunOptions,
  RunTool,
} from '#/data/types'
import { capeState, revDeckState, runState } from '../runState'

/** Raw sandbox records can predate run_status. A missing score is never zero. */
function sandboxAssessment(
  value: unknown,
  status?: string,
): Pick<SandboxRun, 'risk' | 'verdict'> {
  if (
    (status && status !== 'completed') ||
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  )
    return { risk: null, verdict: 'unknown' }
  return {
    risk: value,
    verdict: value > 70 ? 'malicious' : value > 40 ? 'suspicious' : 'benign',
  }
}

const lines = (value: string | string[] | undefined | null): string[] =>
  Array.isArray(value) ? value : value ? [value] : []

/** The Ghidra `sha256`, or "" on a run whose producer never stamped one. */
const subject = (wire: { sha256?: string }, fallback: string): string =>
  wire.sha256 || fallback

// ---- Payloads --------------------------------------------------------------

/** GET /api/v1/payloads and GET /api/v1/payloads/{hash}.inventory — one
 * dashboard-payload-inventory-v1 `_source`.
 *
 * `SizeH` (the writer's human-readable size), `Mtime` (local), `KindCode`,
 * `AnalysisPath` and `GitHubAnalysisURL` have no page field. The page's
 * `verdict` is not on the wire at all: it comes from the analysis results,
 * so it is left off here (see `getPayloads`' documented gap).
 */
export function capturedPayload(
  wire: PayloadPageWire['rows'][number],
): CapturedPayload {
  return {
    hash: wire.Hash,
    sources: lines(wire.Sources),
    kind: wire.Kind,
    platform: wire.Platform,
    mime: wire.MIME,
    sizeBytes: wire.Size,
    copies: wire.Copies,
    dynamic: wire.Dynamic,
    preview: wire.Preview,
    capturedAt: wire.MtimeUTC,
  }
}

/** GET /api/v1/payloads. The `?aggs=sources` census becomes the page's
 * source counts; without it the page counts what the loaded page carries. */
export function capturedPayloads(wire: PayloadPageWire): {
  payloads: CapturedPayload[]
  sources: CountRow[]
  kinds: FacetOption[]
  platforms: FacetOption[]
  total: number
  next: string | null
} {
  const counts = new Map<string, number>()
  for (const bucket of wire.source_buckets ?? [])
    counts.set(bucket.key, bucket.doc_count)
  return {
    payloads: wire.rows.map(capturedPayload),
    sources: [...counts].map(([id, count]) => ({ id, label: id, count })),
    // The filter options: each kind by its code, labelled by its name; each platform by its value (#430).
    kinds: (wire.kind_buckets ?? []).map((bucket) => ({
      value: bucket.key,
      label: bucket.label ?? bucket.key,
      count: bucket.count,
    })),
    platforms: (wire.platform_buckets ?? []).map((bucket) => ({
      value: bucket.key,
      label: bucket.key,
      count: bucket.count,
    })),
    total: wire.total,
    next: wire.next ?? null,
  }
}

/** An indicator as a page `Ioc`. The wire carries bare strings, so the kind
 * comes from the value's own shape — the same order `IocLookup`'s
 * `classify` reads them in, narrowed to the four kinds the page allows. */
const iocKind = (value: string): Ioc['kind'] => {
  if (/^https?:\/\//i.test(value)) return 'url'
  if (
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) ||
    /^[0-9a-f:]*:[0-9a-f:]+$/i.test(value)
  )
    return 'ip'
  if (value.startsWith('/')) return 'path'
  return 'domain'
}

/** The payload's latest deterministic run, from the payload detail's Workbench
 * card (payload_detail.rs `workbench_static`), with its history. */
function payloadWorkbench(wb: WorkbenchStaticWire): PayloadWorkbenchAnalysis {
  return {
    runId: wb.run_id,
    runState: runState(wb.run_state),
    state: runState(wb.state),
    summary: wb.summary,
    resultHref: wb.result_url,
    createdAt: wb.created_at ?? wb.updated_at,
    updatedAt: wb.updated_at,
    ...(wb.result ? { deterministic: deterministicResult(wb.result) } : {}),
    history: (wb.history ?? []).map((entry): DeterministicHistoryEntry => ({
      runId: entry.run_id,
      state: runState(entry.state),
      summary: entry.summary,
      createdAt: entry.created_at,
      hasResult: entry.has_result,
    })),
  }
}

/** The payload record for a hash whose captured file is not in the store, but
 * whose analyses are (APIARY#4078): no inventory row, so no kind, platform,
 * copies or capture time. Blank, never invented; the page words it. */
export function absentPayload(hash: string, sizeBytes = 0): CapturedPayload {
  return {
    hash,
    sources: [],
    kind: '',
    platform: '',
    mime: '',
    sizeBytes,
    copies: 0,
    dynamic: false,
    preview: '',
    capturedAt: '',
  }
}

/** GET /api/v1/payloads/{hash}. The page's verdict is not on this endpoint:
 * `verdict` stays unset (the caller's github summary fills that in).
 *
 * Gaps: the page's `hashes.ssdeep`/`tlsh` and `sections` have no field on
 * this index (fuzzy hashes and section entropy live on the Ghidra doc's
 * `fuzzy`/`lief`, which `getGhidraAnalysis` reads instead), and
 * `staticRisk` is the caller's number — the index's own `StaticRiskScore`
 * is not what the page shows.
 */
export function payloadAnalysis(
  wire: PayloadDetailWire,
  payload: CapturedPayload,
  risk: number,
): PayloadAnalysis {
  const analysis = wire.analysis?.Analysis ?? {}
  const yara = wire.yara.flatMap((row) => row.yara.matches ?? [])
  const iocValues = lines(analysis.IOCs)
  const wb = wire.workbench_static
  return {
    payload,
    ...(wire.sandbox ? { sandbox: wire.sandbox } : {}),
    ...(wb ? { workbench: payloadWorkbench(wb) } : {}),
    staticRisk: risk,
    packingLikelihood: analysis.PackedLikely ? 80 : 5,
    hashes: {
      md5: analysis.MD5 ?? '',
      sha1: analysis.SHA1 ?? '',
      sha256: analysis.SHA256 || wire.hash,
      ssdeep: '',
      tlsh: '',
    },
    fileType: analysis.MIME || wire.inventory?.Kind || '',
    ...(analysis.Classification
      ? { classification: analysis.Classification.label }
      : {}),
    yara: [
      ...new Set([
        ...(analysis.YARAMatches ?? []),
        ...(analysis.yara_matches ?? []),
        ...yara,
      ]),
    ],
    iocs: iocValues.map((value, i) => ({
      id: `ioc-${i}`,
      kind: iocKind(value),
      value,
    })),
    strings: lines(analysis.Indicators),
    decoded: (analysis.Decoded ?? []).map((item) => ({
      encoding: item.source,
      value: item.preview,
    })),
    sections: [],
    preview: analysis.Hexdump || wire.hex_preview.join('\n'),
    ghidra: wire.analyses?.includes('ghidra') ?? false,
    sampleInStore: wire.sample_in_store ?? Boolean(wire.inventory),
    analysed: wire.analyses === undefined || wire.analyses.length > 0,
  }
}

// ---- Sandbox ---------------------------------------------------------------

/** GET /api/v1/sandbox/{job} and GET /api/v1/store/sandbox-runs. The row
 * nests the run under the importer's `sandbox` label (es_importer.rs
 * `build_document`), so the label is unwrapped here rather than by every
 * caller.
 *
 * `packets`, `dns`, `network` and both IOC lists come from export-result.py's
 * `network_summary` and `iocs` (APIARY#4041). Still gaps on the page side:
 * `connections`, `processes`, `windows`, `logs` and `exported` have no field
 * in that payload — the worker writes raw text logs under `artifacts`
 * instead. The page type is not widened to hold them.
 */
/** One list out of `iocs`, whichever shape the exporter wrote. */
const iocList = (
  iocs: SandboxRunDetailWire['sandbox']['iocs'],
  keys: string[],
): string[] => {
  if (!iocs || Array.isArray(iocs)) return []
  return keys.flatMap((key) =>
    Array.isArray(iocs[key])
      ? (iocs[key] as unknown[]).filter(
          (v): v is string => typeof v === 'string',
        )
      : [],
  )
}
const countRows = (counts: Record<string, number> | undefined): CountRow[] =>
  Object.entries(counts ?? {}).map(([id, count]) => ({
    id,
    label: id,
    count: Number(count) || 0,
  }))
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : []

/** The guest images the sandbox runners name in their results (guest_image). */
export const GUEST_IMAGE_LABEL: Partial<Record<string, string>> = {
  win11: 'Windows 11',
  win10: 'Windows 10',
  server2025: 'Windows Server 2025',
  'ubuntu-desktop': 'Ubuntu 26.04 LTS desktop',
  'ubuntu-noble': 'Ubuntu 24.04 (console)',
  'debian-arm64': 'Debian 13 server (ARM64)',
  android14: 'Android 14',
}

export function sandboxRun(wire: SandboxRunDetailWire): SandboxRun {
  const run = wire.sandbox
  const technique = (id: string) => ({ id, name: id, tactic: id, events: 0 })
  // The Linux exporter writes `iocs` as an object of lists; rendering it as
  // one list crashed the run page (React #31). The flat-list shape is kept.
  const flatIocs = Array.isArray(run.iocs) ? run.iocs : []
  const net = run.network_summary ?? {}
  return {
    job: run.job,
    hash: run.sha256,
    at: run.completed_at,
    startedAt: run.started_at,
    fileType: run.file_type ?? '',
    ...sandboxAssessment(run.risk_score, run.run_status),
    platform: run.platform,
    durationSeconds: run.duration_seconds,
    packets: Number(net.packets) || 0,
    changedPaths: lines(run.changed_files),
    syscalls: (run.top_syscalls ?? []).map((s) => ({
      id: s.name,
      label: s.name,
      count: s.count,
    })),
    processesAdded: psDiff(run.artifacts ?? {}).added,
    socketsAdded: lines(run.sockets_after),
    output: run.stdout ?? '',
    dns: strings(net.dns_queries),
    connections: [],
    iocsStatic: iocList(run.iocs, [
      'static_remote_ips',
      'static_dns_domains',
      'static_download_urls',
      'static_unc_paths',
    ]),
    iocsDynamic: [
      ...flatIocs,
      ...iocList(run.iocs, ['remote_ips', 'dns_domains', 'download_urls']),
    ],
    techniques: (run.techniques ?? []).map((t) => ({
      ...technique(t.id),
      name: t.name,
    })),
    diagnostics: {
      exit_status: run.exit_status,
      run_status: run.run_status ?? '',
    },
    // APIARY#4182: the guest image the run booted (the runner's guest_image), a fresh copy of its golden image.
    route: {
      name: run.platform.toLowerCase().includes('windows')
        ? 'windows-kvm'
        : 'linux-qemu',
      vm: GUEST_IMAGE_LABEL[run.guest_image ?? ''] ?? run.guest_image ?? '',
      snapshot: run.guest_image ? 'fresh copy of the golden image' : '',
    },
    processes: psDiff(run.artifacts ?? {}),
    sockets: {
      before: lines(run.sockets_before),
      after: lines(run.sockets_after),
    },
    stdout: run.stdout ?? '',
    stderr: run.stderr ?? '',
    network: {
      bytes: Number(net.bytes) || 0,
      protocols: countRows(net.protocols),
      remoteIps: strings(net.remote_ips),
      hostEvents: strings(net.events),
      attempts: strings(net.attempts),
      guest: {
        packets: Number(net.guest_packets) || 0,
        pcapBytes: Number(net.guest_pcap_bytes) || 0,
        protocols: countRows(net.guest_protocols),
        events: strings(net.guest_events),
      },
    },
    staticIocs: {
      remoteIps: iocList(run.iocs, ['static_remote_ips']),
      uncPaths: iocList(run.iocs, ['static_unc_paths']),
      downloadUrls: iocList(run.iocs, ['static_download_urls']),
      downloadCradles: 0,
    },
    logs: {
      kernel:
        typeof run.artifacts?.kernel === 'string' ? run.artifacts.kernel : '',
      hostTcpdump: '',
      guestTcpdump: '',
      serialConsole: '',
      qemu: '',
      domainState: '',
    },
    exported: [],
    ...(run.netgw ? { netgw: netGwOf(run.netgw) } : {}),
    ...(run.run_options?.requested
      ? {
          runOptions: {
            requested: run.run_options.requested,
            applied: run.run_options.applied?.applied ?? null,
          },
        }
      : {}),
    ...windowsRunOf(run),
    ...(run.recording?.file ? { recording: recordingOf(run.recording) } : {}),
    ...(run.ids ? { ids: idsOf(run.ids) } : {}),
    // APIARY#4370: the report's Actions page.
    ...(Array.isArray(run.actions) ? { actions: run.actions } : {}),
    ...(typeof run.control_mode === 'string'
      ? { controlMode: run.control_mode }
      : {}),
    ...(run.automation_profile !== undefined && run.automation_profile !== null
      ? { automationProfile: run.automation_profile }
      : {}),
    ...(run.interaction &&
    typeof run.interaction === 'object' &&
    !Array.isArray(run.interaction)
      ? { interaction: run.interaction }
      : {}),
  }
}

/** The run's Suricata pass (APIARY#4369), on Linux, Windows and CAPE runs alike. */
export function idsOf(wire: IdsWire): IdsRecord {
  const n = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null
  const s = (v: unknown): string => (typeof v === 'string' ? v : '')
  const r = wire.ruleset
  return {
    status: s(wire.status) || 'unknown',
    mode: s(wire.mode),
    error: s(wire.error) || s(wire.live_error),
    engine: {
      name: s(wire.engine?.name) || 'Suricata',
      version: s(wire.engine?.version),
      image: s(wire.engine?.image),
    },
    ruleset:
      r && typeof r === 'object'
        ? {
            version: s(r.version),
            sha256: s(r.sha256),
            rules: n(r.rules) ?? 0,
            builtAt: s(r.built_at),
            sources: Array.isArray(r.sources) ? r.sources.map(String) : [],
          }
        : null,
    capture: {
      file: s(wire.capture?.file),
      bytes: n(wire.capture?.bytes) ?? 0,
    },
    homeNet: s(wire.home_net),
    readySeconds: n(wire.ready_seconds),
    startOverheadMs: n(wire.start_overhead_ms),
    alertsTotal: n(wire.alerts_total) ?? 0,
    alertsTruncated: wire.alerts_truncated === true,
    // Untrusted wire data: only object records are kept.
    alerts: Array.isArray(wire.alerts)
      ? (wire.alerts as unknown[]).filter(
          (a): a is Record<string, unknown> =>
            typeof a === 'object' && a !== null && !Array.isArray(a),
        )
      : [],
  }
}

/** The recording's facts, or nothing when the run produced no video (APIARY#4220). */
export function recordingOf(wire: RecordingWire): SandboxRecording {
  return {
    file: wire.file ?? '',
    bytes: Number(wire.bytes) || 0,
    seconds: Number(wire.seconds) || 0,
    fps: Number(wire.fps) || 0,
    truncated: wire.truncated === true,
    maxBytes: Number(wire.max_bytes) || 0,
    expiresAt: wire.expires_at ?? '',
    startedAt: wire.started_at ?? '',
    runId: /^run_[0-9a-f]{8,64}$/.test(wire.run_id ?? '')
      ? (wire.run_id as string)
      : '',
  }
}

/** What the Windows runner adds to a result (APIARY#4227): image, Sysmon process tree, files,
 * registry, per-destination flows and the screenshot sheet. Absent on Linux runs. */
function windowsRunOf(
  run: SandboxRunDetailWire['sandbox'],
): Partial<SandboxRun> {
  const net = run.network_summary ?? {}
  const out: Partial<SandboxRun> = {}
  if (run.guest_image) out.guestImage = run.guest_image
  if (Array.isArray(run.process_tree))
    out.processTree = run.process_tree.map((p) => ({
      pid: Number(p.pid) || 0,
      ppid: Number(p.ppid) || 0,
      image: p.image ?? '',
      commandLine: p.command_line ?? '',
      user: p.user ?? '',
      integrity: p.integrity ?? '',
      startedAt: p.started_at ?? '',
      parentImage: p.parent_image ?? '',
      origin: typeof p.origin === 'string' ? p.origin : '',
    }))
  if (Array.isArray(run.files_written))
    out.filesWritten = run.files_written.map((f) => ({
      path: f.path ?? '',
      process: f.process ?? '',
      at: f.at ?? '',
      op: f.op ?? '',
    }))
  if (Array.isArray(run.registry_changes))
    out.registryChanges = strings(run.registry_changes)
  if (run.telemetry && typeof run.telemetry === 'object')
    out.telemetry = run.telemetry
  if (Array.isArray(net.connections))
    out.flows = net.connections.map((c) => ({
      proto: c.proto ?? '',
      dst: c.dst ?? '',
      packets: Number(c.packets) || 0,
    }))
  if (typeof net.off_bridge_packets === 'number')
    out.offBridgePackets = net.off_bridge_packets
  if (run.screenshots && typeof run.screenshots === 'object')
    out.screenshots = {
      count: Number(run.screenshots.count) || 0,
      file: run.screenshots.file ?? '',
      frames: (run.screenshots.frames ?? []).map((f) => ({
        index: Number(f.index) || 0,
        at: f.at ?? '',
      })),
    }
  return out
}

/** The processes the run added and removed: the guest's `ps` before and after the sample (#4102). */
function psDiff(artifacts: Record<string, string | string[]>): {
  added: string[]
  removed: string[]
} {
  return psChanges(
    lines(artifacts.processes_before),
    lines(artifacts.processes_after),
  )
}

/** GET /api/v1/store/sandbox-runs?offset&size. */
export function sandboxRunPage(wire: SandboxRunPageWire): {
  total: number
  runs: SandboxRun[]
} {
  return { total: wire.total, runs: wire.rows.map(sandboxRun) }
}

/** GET /api/v1/sandbox/golden-image-status. The host timer writes its own
 * key names, so what the wire carries is passed through as the page's own record and `error`
 * is filled from the backend's refusal to answer. */
export function goldenImageStatus(
  wire: Record<string, unknown> & { configured: boolean },
): SandboxRun['goldenImage'] {
  if (!wire.configured) return undefined
  // `path` and the not-found `error` are the writer's own; the page has no
  // field for the path.
  return {
    builtAt: typeof wire.built_at === 'string' ? wire.built_at : '',
    ageDays: typeof wire.age_days === 'number' ? wire.age_days : 0,
    checksumWritten: wire.checksum_written === true,
    checksumVerified: wire.checksum_verified === true,
    staleMonthly: wire.stale_monthly === true,
    staleIsoEval: wire.stale_iso_eval === true,
    checkedAt: typeof wire.checked_at === 'string' ? wire.checked_at : '',
    ...(typeof wire.error === 'string' ? { error: wire.error } : {}),
  }
}

// ---- Ghidra ----------------------------------------------------------------

/** GET /api/v1/ghidra/{sha} and GET /api/v1/store/ghidra-runs. The row
 * nests the analysis under the importer's `ghidra` label; `ioc_correlation`
 * is written by detail.rs BESIDE that label (and canonical reads it from
 * there, ghidra.$sha.tsx:1103), so it is read off the row, not the run.
 *
 * Gaps: the worker records `arch` nowhere (it is not in `result`), so the
 * page reads it from LIEF's `architecture`; `functionsTotal` is the length
 * of the collected list, not the program's real function count; the page's
 * `cryptoConstants` maps from `findcrypt`, which carries no algorithm name;
 * and `chat`/`symbolRecovery` come from the revdeck chat/recovery fields,
 * whose own shape is not the page's thread/message form.
 */
/** The page's annotation rows from either shape the wire has: the service's object keyed by address, or a list. */
function annotationEntries(
  entries: GhidraAnnotationEntriesWire | undefined,
): GhidraAnalysis['annotations']['entries'] {
  if (!entries) return []
  if (Array.isArray(entries)) return entries
  return Object.entries(entries).map(([address, entry]) => ({
    address,
    displayName: entry.display_name ?? '',
    comment: entry.comment ?? '',
    tags: entry.tags ?? [],
  }))
}

// IDs are scoped to one analysis and artifact. Use a row discriminator
// only where the producer omitted an address or repeated a location.
function ghidraFunctions({ ghidra: doc, _doc_id }: GhidraRunDetailWire) {
  const key = (...parts: string[]) =>
    'g1:' + parts.map(encodeURIComponent).join('/')
  const run = [doc.sha256, doc.run_id ?? _doc_id ?? doc.completed_at]
  const groups = new Map<string, number[]>()
  const rows = doc.functions.map((fn, index) => {
    const artifact = fn.artifact_id ?? doc.artifact_id ?? doc.sha256
    const space = fn.address_space ?? ''
    const address = fn.address?.trim() ?? ''
    const location =
      (fn.artifact_id ? fn.artifact_id + ' · ' : '') +
      (space ? space + ':' : '') +
      (address || 'Address unavailable')
    const aliases = [key(...run, artifact, 'name', fn.name)]
    if (address) {
      aliases.push(key(...run, artifact, 'address', address))
      if (space) aliases.push(key(...run, artifact, 'space', space, address))
    }
    for (const alias of aliases) {
      const group = groups.get(alias) ?? []
      group.push(index)
      groups.set(alias, group)
    }
    return { fn, artifact, address, location, aliases }
  })
  const ids = rows.map(({ aliases, address }, index) => {
    const addressKey = aliases[aliases.length - 1]
    return address && groups.get(addressKey)?.length === 1
      ? addressKey
      : key(addressKey, 'row', String(index))
  })
  const destinations = new Map<string, number[]>()
  const functions: GhidraFunction[] = rows.map(
    ({ fn, artifact, address, location, aliases }, index) => {
      for (const token of new Set([ids[index], ...aliases, fn.name])) {
        const indices = destinations.get(token) ?? []
        indices.push(index)
        destinations.set(token, indices)
      }
      const reference = (ref: GhidraRefWire) => {
        const targetArtifact = ref.artifact_id ?? artifact
        const addr = ref.addr?.trim()
        const alias = !addr
          ? key(...run, targetArtifact, 'name', ref.name)
          : ref.address_space
            ? key(...run, targetArtifact, 'space', ref.address_space, addr)
            : key(...run, targetArtifact, 'address', addr)
        const group = groups.get(alias)
        return {
          name: ref.name,
          address: addr,
          target: group?.length === 1 ? ids[group[0]] : alias,
        }
      }
      return {
        id: ids[index],
        location,
        name: fn.name,
        address,
        size: fn.size ?? 0,
        calls: fn.callees?.length ?? 0,
        signature: fn.signature ?? '',
        callers: (fn.callers ?? []).map(reference),
        callees: (fn.callees ?? []).map(reference),
        decompiled: fn.decompiled ?? '',
      }
    },
  )
  return { functions, functionIndex: Object.fromEntries(destinations) }
}

export function ghidraAnalysis(wire: GhidraRunDetailWire): GhidraAnalysis {
  const doc = wire.ghidra
  const floss = doc.floss?.strings ?? {}
  const totals = {
    decoded: floss.decoded?.length ?? 0,
    stack: floss.stack?.length ?? 0,
    tight: floss.tight?.length ?? 0,
    static: floss.static?.length ?? 0,
  }
  const correlation = wire.ioc_correlation
  const evidence = (k?: {
    floss_only: string[]
    sandbox_static_only: string[]
    confirmed_at_runtime: string[]
  }) => ({
    flossOnly: k?.floss_only ?? [],
    sandboxStaticOnly: k?.sandbox_static_only ?? [],
    confirmedAtRuntime: k?.confirmed_at_runtime ?? [],
  })
  return {
    hash: doc.sha256,
    at: doc.completed_at,
    arch: doc.lief?.architecture ?? '',
    run: {
      requestedAt: doc.requested_at,
      startedAt: doc.started_at,
      completedAt: doc.completed_at,
      exitStatus: doc.exit_status === 'ok' ? 'ok' : 'error',
      ...(doc.exit_status === 'ok'
        ? {}
        : { error: `Ghidra worker exited ${doc.exit_status}.` }),
    },
    functionsTotal: doc.functions.length,
    ...ghidraFunctions(wire),
    imports: (doc.imports ?? []).map((i) => ({
      id: typeof i === 'string' ? i : i.name,
      label: typeof i === 'string' ? i : i.name,
      count: typeof i === 'string' ? 1 : (i.count ?? 1),
    })),
    strings: doc.strings ?? [],
    cryptoConstants: (doc.findcrypt ?? []).map((c) => ({
      name: c.name,
      address: c.address,
      algorithm: '',
    })),
    fuzzy: {
      ssdeep: doc.fuzzy_hashes?.ssdeep ?? '',
      tlsh: doc.fuzzy_hashes?.tlsh ?? '',
      imphash: doc.fuzzy_hashes?.imphash ?? '',
    },
    lief: {
      format: doc.lief?.format === 'PE' ? 'PE' : 'ELF',
      architecture: doc.lief?.architecture ?? '',
      entrypoint: doc.lief?.entrypoint ?? '',
      isPie: doc.lief?.is_pie ?? false,
      stripped: doc.lief?.stripped ?? false,
      isDll: doc.lief?.is_dll ?? null,
      compileTimestamp: doc.lief?.compile_timestamp ?? null,
      sectionCount: doc.lief?.section_count ?? 0,
      libraries: doc.lief?.libraries ?? [],
    },
    capa: (doc.capa?.capabilities ?? []).map((c) => ({
      capability: c.name,
      namespace: c.namespace,
      matches: c.matches,
      ...(c.attck?.[0] ? { attck: c.attck[0] } : {}),
    })),
    capaAttack: doc.capa?.attack ?? [],
    capaMbc: doc.capa?.mbc ?? [],
    floss: {
      decoded: floss.decoded ?? [],
      stack: floss.stack ?? [],
      tight: floss.tight ?? [],
      static: floss.static ?? [],
      totals,
      truncated: doc.floss?.truncated ?? false,
    },
    iocCorrelation: {
      hasSandboxRun: correlation?.has_sandbox_run ?? false,
      ips: evidence(correlation?.ips),
      domains: evidence(correlation?.domains),
      urls: evidence(correlation?.urls),
      uncPaths: evidence(correlation?.unc_paths),
    },
    aiTriage: {
      summary: doc.ai_triage?.summary ?? '',
      model: doc.ai_triage?.model ?? '',
      confidence:
        doc.ai_triage?.confidence === 'high'
          ? 'high'
          : doc.ai_triage?.confidence === 'low'
            ? 'low'
            : 'medium',
      familyGuess: doc.ai_triage?.family_guess ?? '',
      behaviors: doc.ai_triage?.behaviors ?? [],
    },
    // The wire's `kind` is free-form; the page allows three. Anything else
    // reads as a typedef, which is the shape RevDeck actually emits.
    // An enum carries `values` (name to number), not `fields`: they become the rows the page prints as
    // `name = value`. A type with neither has no rows (the Deep dive threw on it, APIARY#4078).
    types: (doc.types ?? []).map(({ values, ...t }) => ({
      ...t,
      kind: t.kind === 'struct' || t.kind === 'enum' ? t.kind : 'typedef',
      fields:
        t.fields ??
        Object.entries(values ?? {}).map(([name, value]) => ({
          name,
          type: String(value),
          offset: 0,
          size: 0,
        })),
    })),
    globals: (doc.globals ?? []).map(({ addr, address, ...g }) => ({
      ...g,
      address: address ?? addr ?? '',
    })),
    annotations: {
      revision: doc.annotations?.revision ?? 0,
      entries: annotationEntries(doc.annotations?.entries),
    },
    memoryMap: (doc.memory_map ?? []).map(
      ({ hexdump_preview: preview, ...m }) => ({
        ...m,
        permissions: m.permissions ?? '',
        hex: m.hex ?? preview?.hex ?? '',
        ascii: m.ascii ?? preview?.ascii ?? '',
      }),
    ),
    chat: { threads: [], messages: [] },
    symbolRecovery: { matched: 0, total: 0, candidates: [] },
  }
}

/** GET /api/v1/store/ghidra-runs?offset&size. */
export function ghidraRunPage(wire: GhidraRunPageWire): {
  total: number
  runs: GhidraAnalysis[]
} {
  return { total: wire.total, runs: wire.rows.map(ghidraAnalysis) }
}

/** GET /api/v1/ghidra-callgraph/{sha}. Cytoscape reads this shape as-is.
 *
 * There is no page type for this: the dashboard renders the call graph from
 * `GhidraAnalysis.functions` (see `#/lib/graphModels` `callGraph`), not from this
 * endpoint, so this is a pass-through for whoever wants the Cytoscape view.
 * `GhidraAnalysis` itself never carries `truncated` — the node cap is
 * `detail.rs`'s own `GHIDRA_CALLGRAPH_MAX_NODES`. */
export function ghidraCallGraph(
  wire: GhidraCallGraphWire,
): GhidraCallGraphWire {
  return { nodes: wire.nodes, edges: wire.edges, truncated: wire.truncated }
}

// ---- RevDeck ---------------------------------------------------------------

/** GET /api/v1/revdeck/{sha}. The endpoint serves the doc's `revdeck` field
 * alone, so the subject sha comes from the caller. `steps` and `citations`
 * are null on a RevDeck run that reported neither. */
/** `at` is the row's own time (the importer's `completed_at`, else
 * `requested_at`): the run has no time inside its nested payload. Empty when
 * the row carries neither, which the table shows as a dash. */
/** A citation as the page prints it: the text the model wrote (`[function:0x401000]`), whichever shape the wire has. */
const citationText = (citation: RevDeckCitationWire): string =>
  typeof citation === 'string' ? citation : citation.raw

const revDeckStep = (wire: RevDeckStepWire): RevDeckStep => ({
  tool: wire.tool,
  ...(wire.function ? { function: wire.function } : {}),
  ...(wire.args && Object.keys(wire.args).length > 0
    ? { args: wire.args }
    : {}),
  why: wire.why ?? '',
  ...(wire.kind === 'question'
    ? { kind: 'question' as const, text: wire.text ?? '' }
    : {}),
  ...(wire.approved ? { approved: true } : {}),
  ...(wire.skipped_by_analyst ? { skippedByAnalyst: true } : {}),
})

/** One transcript message (APIARY#4173 ghidra-worker.py `turn_messages`). A
 * tool call's `result` may be a preview; `result_ref` then names the whole
 * output in the transcript artifact. A call the model asked for but Rev·Deck
 * never ran (`not_run`, the step budget ran out) reads as pending. */
const revDeckMessage = (wire: RevDeckMessageWire): RevDeckMessage => ({
  role: wire.role === 'user' ? 'user' : 'assistant',
  at: wire.at ?? '',
  text: wire.text ?? '',
  ...(typeof wire.turn === 'number' ? { turn: wire.turn } : {}),
  ...(wire.actor === 'worker' ? { actor: 'worker' as const } : {}),
  ...(wire.final ? { final: true } : {}),
  ...(wire.next_steps?.length
    ? { nextSteps: wire.next_steps.map(revDeckStep) }
    : {}),
  ...(wire.text_ref ? { textRef: wire.text_ref } : {}),
  ...(wire.followup
    ? {
        followup: {
          index: wire.followup.index,
          kind:
            wire.followup.kind === 'synthesis'
              ? ('synthesis' as const)
              : ('step' as const),
          ...(wire.followup.step
            ? { step: revDeckStep(wire.followup.step) }
            : {}),
          ...(wire.followup.resolved_function
            ? { resolvedFunction: wire.followup.resolved_function }
            : {}),
        },
      }
    : {}),
  ...(wire.tool_calls?.length
    ? {
        toolCalls: wire.tool_calls.map((call) => ({
          tool: call.tool,
          input: call.arguments || '{}',
          output: call.result ?? '',
          durationMs: call.duration_ms ?? 0,
          status:
            call.status === 'failed'
              ? ('error' as const)
              : call.status === 'not_run'
                ? ('pending' as const)
                : ('complete' as const),
          ...(call.status === 'failed'
            ? { error: 'The tool reported an error; see its output.' }
            : {}),
          ...(call.status === 'not_run'
            ? { error: 'Not run: the step budget ran out first.' }
            : {}),
          ...(typeof call.result_chars === 'number'
            ? { outputChars: call.result_chars }
            : {}),
          ...(call.result_truncated && call.result_ref
            ? { outputRef: call.result_ref }
            : {}),
          ...(call.actor === 'worker' ? { actor: 'worker' as const } : {}),
        })),
      }
    : {}),
})

const followupStatus = (word: string): RevDeckFollowups['status'] =>
  (
    [
      'pending',
      'queued',
      'running',
      'awaiting',
      'done',
      'stopped',
      'none',
      'disabled',
    ] as const
  ).find((s) => s === word) ?? 'unknown'

function revDeckFollowups(wire: RevDeckFollowupsWire): RevDeckFollowups {
  return {
    status: followupStatus(wire.status),
    budget: {
      turns: wire.budget?.turns ?? 0,
      tokens: wire.budget?.tokens_estimated ?? 0,
      seconds: wire.budget?.seconds ?? 0,
      ...(wire.budget?.step_budget
        ? { stepBudget: wire.budget.step_budget }
        : {}),
    },
    used: {
      turns: wire.used?.turns ?? 0,
      tokens: wire.used?.tokens_estimated ?? 0,
      seconds: wire.used?.seconds ?? 0,
    },
    steps: (wire.done ?? []).map((d) => ({
      index: d.index,
      kind:
        d.kind === 'synthesis'
          ? ('synthesis' as const)
          : d.kind === 'question'
            ? ('question' as const)
            : ('step' as const),
      step: revDeckStep(d.step),
      ...(d.resolved_function ? { resolvedFunction: d.resolved_function } : {}),
      status:
        d.status === 'done' ? ('completed' as const) : ('failed' as const),
      finding: d.answer || d.error || '',
      toolCalls: d.tool_calls ?? 0,
      seconds: d.seconds ?? 0,
    })),
    pending: (wire.pending ?? []).map(revDeckStep),
    notRun: (wire.not_run ?? []).map(revDeckStep),
    ...(wire.stop_reason ? { stopReason: wire.stop_reason } : {}),
    mode: wire.mode === 'manual' || wire.mode === 'hybrid' ? wire.mode : 'auto',
    ...(wire.finish_requested ? { finishRequested: true } : {}),
    analystActions: (wire.analyst_actions ?? []).slice(-50),
  }
}

export function revDeckRun(
  wire: RevDeckRunWire,
  sha: string,
  at = '',
  target: RevDeckRun['target'] = 'standalone',
): RevDeckRun {
  const transcript = wire.transcript
  return {
    sha,
    at,
    status: revDeckState(wire.status),
    verdict: wire.citations
      ? `${wire.citations.valid.length} of ${wire.citations.valid.length + wire.citations.invalid.length} citations valid`
      : '',
    summary: wire.answer,
    steps: Array.isArray(wire.steps) ? wire.steps : [],
    ...(typeof wire.tool_calls === 'number'
      ? { toolCalls: wire.tool_calls }
      : {}),
    citations: {
      valid: (wire.citations?.valid ?? []).map(citationText),
      invalid: (wire.citations?.invalid ?? []).map(citationText),
    },
    ...(wire.error ? { error: wire.error } : {}),
    workflow: wire.workflow,
    transcript: (transcript?.messages ?? []).map(revDeckMessage),
    ...(transcript?.system_prompt
      ? { systemPrompt: transcript.system_prompt }
      : {}),
    ...(transcript?.artifact ? { artifact: transcript.artifact } : {}),
    nextSteps: (wire.next_steps ?? []).map(revDeckStep),
    ...(wire.followups ? { followups: revDeckFollowups(wire.followups) } : {}),
    ...(wire.initial_answer && wire.initial_answer !== wire.answer
      ? { initialAnswer: wire.initial_answer }
      : {}),
    target,
    ...(wire.profile?.id
      ? {
          profile: {
            id: wire.profile.id,
            title: wire.profile.title ?? wire.profile.id,
            auto: wire.profile.auto !== false,
            reasons: wire.profile.reasons ?? [],
          },
        }
      : {}),
  }
}

/** GET /api/v1/store/revdeck?offset&size. The subject sha lives on the doc
 * beside the label (the importer copies `sha256` up, and canonical reads it
 * the same way — revdeck.index.tsx:25), never inside the nested run. */
export function revDeckRuns(wire: RevDeckRunPageWire): RevDeckRun[] {
  return wire.rows.flatMap((row) =>
    row.revdeck
      ? [
          revDeckRun(
            row.revdeck,
            row.sha256 ?? row.file?.hash?.sha256 ?? '',
            row.completed_at ?? row.requested_at ?? '',
          ),
        ]
      : [],
  )
}

// ---- CAPE ------------------------------------------------------------------

/** GET /api/v1/cape/{sha} and GET /api/v1/store/cape. The detail endpoint
 * writes `report_summary` into the nested `cape` field, and that summary is
 * what carries the process list and call counts; the page's `processes`
 * (pid/name/commandLine) reads `module_path` off it, and `config`/`log`
 * read CAPE's own `debug_log` and payload config. A STORE row has no
 * summary (the generic store serves the `_source` verbatim), so its
 * processes and call counts are genuinely empty rather than wrong.
 */
export function capeRun(wire: CapeRunWire): CapeRun {
  const doc = wire
  const summary = doc.report_summary
  return {
    sha: doc.sha256,
    at: doc.completed_at,
    // An exit_status of error means CAPE never took the sample: there is no
    // cape_status to read, so it is a failure whatever the word would be.
    status: doc.exit_status === 'error' ? 'failed' : capeState(doc.cape_status),
    malscore: doc.score ?? summary?.malscore ?? 0,
    signatures: doc.signatures.map((s) => ({
      name: s.name,
      severity: s.severity ?? 0,
      description: s.description,
    })),
    processes: (summary?.processes ?? []).map((p) => ({
      pid: p.process_id,
      name: p.process_name,
      commandLine: p.module_path,
    })),
    dumps: lines((summary?.payloads as string[] | undefined) ?? undefined),
    config: (summary?.configs as Record<string, string> | undefined) ?? {},
    log: typeof summary?.debug_log === 'string' ? summary.debug_log : '',
    // cape-worker.py's failure envelope writes null for both (CAPE never took the sample).
    taskId: doc.task_id,
    capeStatus: doc.cape_status,
    malstatus: summary?.malstatus ?? '',
    totalCalls: summary?.total_calls ?? 0,
    sections: summary?.summary_keys ?? [],
    debugErrors: lines(
      (summary?.debug_errors as string[] | undefined) ?? undefined,
    ),
    ...(summary?.package ? { package: summary.package } : {}),
    ...(doc.coverage ? { coverage: doc.coverage } : {}),
  }
}

/** GET /api/v1/store/cape?offset&size. Rows are nested under `cape` by the
 * importer, and the store serves them WITHOUT the summary reduction, so
 * every row here has empty processes/call counts until its detail endpoint
 * adds them — a real gap, not a mapping failure.
 */
export function capeRuns(wire: CapeRunPageWire): CapeRun[] {
  return wire.rows.flatMap((row) => (row.cape ? [capeRun(row.cape)] : []))
}

// ---- GitHub analysis -------------------------------------------------------

/** The scanner verdicts a GitHub result carries, as the page's rows: an
 * ok scanner that flagged the sample is malicious, one that flagged it as
 * suspicious is suspicious, and anything else is undetected. */
function scannerVerdicts(wire: GithubAnalysisWire): GithubAnalysis['results'] {
  return (wire.scanners ?? []).map((s) => ({
    engine: s.source,
    verdict:
      !s.ok || !s.positives
        ? 'undetected'
        : s.suspicious
          ? 'suspicious'
          : 'malicious',
    ...(s.suspicious ? { label: 'Suspicious' } : {}),
    ...(s.permalink ? { permalink: s.permalink } : {}),
  }))
}

const githubStatus = (wire: GithubAnalysisWire): GithubStatus =>
  wire.exit_status === 'ok' && wire.report_pdf ? 'published' : 'dry_run'

/** GET /api/v1/github-analysis/{sha}. The handler serves the doc's
 * `github_analysis` field unwrapped, with `requested_by` and `view_url`
 * written INTO that inner object.
 *
 * `denylist_blocked` and `quota_exceeded` are refusals the backend records
 * in the audit log, not states the result document carries; a refused
 * publication reads here as `dry_run`.
 *
 * `requestedBy` is required on the page but only `detail.rs` computes it
 * (from the audit log), so a store row — which carries no such field —
 * reads as "unknown" rather than claiming nobody asked for it.
 */
export function githubAnalysis(wire: GithubAnalysisWire): GithubAnalysis {
  const doc = wire
  const requestedBy = doc.requested_by
  const viewUrl = doc.view_url

  const detections = doc.verdict?.malicious ?? 0
  return {
    sha: doc.sha256,
    at: doc.completed_at,
    status: githubStatus(doc),
    detections,
    engines: doc.verdict?.total ?? 0,
    risk:
      doc.verdict?.level === 'high'
        ? 'high'
        : doc.verdict?.level === 'medium'
          ? 'medium'
          : 'low',
    ...(doc.family ? { family: doc.family } : {}),
    results: scannerVerdicts(doc),
    yaraRules: doc.yara_auto_rules ?? [],
    repoPath: doc.sample_path ?? '',
    ...(doc.commit ? { commit: { sha: doc.commit, url: viewUrl ?? '' } } : {}),
    ...(doc.run_url ? { runUrl: doc.run_url } : {}),
    requestedBy: requestedBy || 'unknown',
    ...(doc.report_pdf ? { reportPdf: doc.report_pdf } : {}),
    ...(viewUrl ? { viewUrl } : {}),
  }
}

/** GET /api/v1/store/github-analysis?offset&size. Rows are still nested under
 * the importer's `github_analysis` label, and the two fields the detail
 * endpoint computes (`requested_by`, `view_url`) are absent from a store row,
 * so it reads as "unknown" rather than claiming nobody asked for it. */
export function githubAnalysisPage(
  wire: GithubAnalysisPageWire,
): GithubAnalysis[] {
  // A row is read even when its nested result is missing or partial (the
  // host-side on-demand analysis writes progress documents): its sha comes
  // from the importer's `file.hash.sha256` then. A row with no sha at all has
  // nothing to link to and is left out, never rendered as "undefined".
  return wire.rows.flatMap((row) => {
    const doc = row.github_analysis ?? {}
    const sha = doc.sha256 || row.file?.hash?.sha256
    if (!sha) return []
    return [
      githubAnalysis({
        requested_at: '',
        started_at: '',
        exit_status: '',
        commit: '',
        ...doc,
        sha256: sha,
        completed_at: doc.completed_at ?? '',
      }),
    ]
  })
}

// ---- Artifacts -------------------------------------------------------------

/** GET /api/v1/artifacts/{kind}/{key}. The row is the page's row, renamed
 * only. `importedAt` comes from the store's own field. */
export function artifactRows(wire: ArtifactListWire): ArtifactRow[] {
  return wire.rows.map((row) => ({
    filename: row.filename,
    kind: row.kind,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    importedAt: row.imported_at,
  }))
}

// ---- Workbench -------------------------------------------------------------

/** GET /api/v1/workbench/analyzers?hash=.
 *
 * The wire's analyzer ids are the workbench's own (`deterministic`,
 * `linux-sandbox`, `windows-sandbox`, `windows-ghosts`, `ghidra`, `revdeck`,
 * `cape`); the page's AnalyzerId set is a different one (`static`, `yara`,
 * `sandbox`, …). The catalog maps `deterministic` → `static` and the three
 * sandbox routes → `sandbox`, so a page render cannot claim an analyzer the
 * backend does not offer. Everything an analyzer id has no page slot for
 * (concurrency_class, result_link_shape) is dropped.
 */
export function analyzerId(wire: string): AnalyzerId {
  switch (wire) {
    case 'deterministic':
      return 'static'
    case 'linux-sandbox':
    case 'windows-sandbox':
    case 'windows-ghosts':
      return 'sandbox'
    // APIARY#4221: the Browser-only check.
    case 'browser-check':
      return 'browser'
    default:
      return wire as AnalyzerId
  }
}

function analyzerInfo(wire: WorkbenchAnalyzerWire): AnalyzerInfo {
  return {
    ...(wire.run_options ? { runSpec: runSpecOf(wire.run_options) } : {}),
    id: analyzerId(wire.id),
    wireId: wire.id,
    label: wire.display_name,
    description: wire.description,
    gpu: wire.gpu_consuming,
    acceptedKinds: wire.accepted_kinds,
    availability:
      wire.availability === 'configured' ? 'available' : 'unavailable',
    ...(wire.availability === 'configured'
      ? {}
      : { availabilityNote: wire.reason }),
    requiredRole: wire.required_role === 'admin' ? 'admin' : 'viewer',
    detonates: wire.detonates,
    ...(wire.confirmation !== 'none'
      ? { confirmation: wire.confirmation }
      : {}),
    localOnly: !wire.externally_publishing,
    requiresOptIn: wire.requires_opt_in,
    defaultOptions: analyzerOptions(wire.default_options),
    optionSchema: {
      timeoutMinSeconds: wire.option_schema.timeout_min_seconds,
      timeoutMaxSeconds: wire.option_schema.timeout_max_seconds,
      queueAgeMinSeconds: wire.option_schema.queue_age_min_seconds,
      queueAgeMaxSeconds: wire.option_schema.queue_age_max_seconds,
      retryLimitMax: wire.option_schema.retry_limit_max,
    },
  }
}

const classification = (
  wire: PayloadClassificationWire,
): PayloadClassification => ({
  code: wire.code,
  label: wire.label,
  platform: wire.platform,
  category: (wire.category === 'library'
    ? 'executable'
    : wire.category === 'binary'
      ? 'executable'
      : wire.category) as PayloadClassification['category'],
  analysisPath: wire.analysis_path,
  dynamic: wire.dynamic,
  truncated: wire.truncated ?? false,
})

/** GET /api/v1/workbench/analyzers?hash=. */
export function analyzerCatalog(wire: AnalyzerCatalogWire): AnalyzerCatalog {
  return {
    classification: classification(wire.classification),
    analyzers: wire.analyzers.map((a) => ({
      ...analyzerInfo(a),
      applicable: a.applicable,
      ...(a.reason ? { reason: a.reason } : {}),
    })),
  }
}

/** GET /api/v1/workbench/runs/{id} and POST .../children/{id}/{action}. */
/** The deterministic analysis's kept result, as the page reads it. */
export function deterministicResult(
  wire: WorkbenchDeterministicWire,
): DeterministicResult {
  return {
    sizeBytes: wire.size_bytes,
    magic: wire.magic,
    entropy: wire.entropy,
    packedLikely: wire.packed_likely,
    truncated: wire.truncated,
    iocs: wire.iocs,
    rules: wire.rules,
    yaraMatches: wire.yara_matches,
    riskScore: wire.risk_score,
    riskLevel: wire.risk_level,
  }
}

export function workbenchRun(wire: WorkbenchRunWire): WorkbenchRun {
  const children: WorkbenchRunChild[] = wire.children.map((child) => ({
    analyzerId: analyzerId(child.analyzer_id),
    analyzerWire: child.analyzer_id,
    label: child.display_name,
    state: runState(child.state),
    ...(child.reason ? { reason: child.reason } : {}),
    ...(child.summary ? { summary: child.summary } : {}),
    ...(child.result_url ? { resultHref: child.result_url } : {}),
    createdAt: child.created_at,
    updatedAt: child.updated_at,
    attempts: child.attempts,
    retryable: child.retryable,
    cancelable: child.cancelable,
    limits: analyzerOptions(child.options),
    ...(child.run_options
      ? { runOptions: sandboxRunOptionsOf(child.run_options) }
      : {}),
  }))
  return {
    id: wire.id,
    hash: wire.payload_sha256,
    payloadKind: wire.payload_kind,
    owner: wire.owner,
    label: wire.recipe_name || wire.recipe_id || wire.id,
    ...(wire.url?.url
      ? {
          target: {
            url: wire.url.url,
            mode:
              wire.url.mode === 'download'
                ? ('download' as const)
                : ('open' as const),
          },
        }
      : {}),
    ...(wire.recipe_id ? { recipeId: wire.recipe_id } : {}),
    ...(wire.recipe_name ? { recipeName: wire.recipe_name } : {}),
    state: runState(wire.state),
    visibility: wire.visibility === 'team' ? 'team' : 'only_me',
    ...(wire.expires_at ? { expiresAt: wire.expires_at } : {}),
    createdAt: wire.created_at,
    updatedAt: wire.updated_at,
    children,
    ...(wire.attempt_log ? { attempts: wire.attempt_log } : {}),
    ...(wire.archived
      ? {
          archived: true,
          ...(wire.archived_at ? { archivedAt: wire.archived_at } : {}),
          ...(wire.archived_by ? { archivedBy: wire.archived_by } : {}),
        }
      : {}),
    ...(wire.comparison
      ? {
          comparison: {
            id: wire.comparison.id,
            label: wire.comparison.label,
          },
        }
      : {}),
    ...(wire.shares?.length
      ? {
          shares: wire.shares.map((s) => ({
            id: s.id,
            createdAt: s.created_at,
            expiresAt: s.expires_at,
            ...(s.revoked_at ? { revokedAt: s.revoked_at } : {}),
            ...(s.label ? { label: s.label } : {}),
            ...(s.created_by ? { createdBy: s.created_by } : {}),
            ...(s.revoked_by ? { revokedBy: s.revoked_by } : {}),
          })),
        }
      : {}),
  }
}

export const workbenchRunEnvelope = (
  wire: WorkbenchRunEnvelopeWire,
): WorkbenchRun => workbenchRun(wire.run)

/** GET /api/v1/workbench/runs?hash&limit. */
export function workbenchRuns(wire: WorkbenchRunListWire): WorkbenchRun[] {
  return wire.runs.map(workbenchRun)
}

/** GET /api/v1/store/workbench-runs?offset&size: the same documents
 * through the generic store, which serves the raw `_source` (and adds
 * `_doc_id`). */
export function workbenchRunStorePage(wire: {
  total: number
  rows: Array<{ _doc_id: string } & Partial<WorkbenchRunWire>>
}): { total: number; runs: WorkbenchRun[] } {
  return {
    total: wire.total,
    runs: wire.rows.flatMap((row) =>
      row.id && row.payload_sha256
        ? [workbenchRun(row as WorkbenchRunWire)]
        : [],
    ),
  }
}

/** workbench_domain.rs `WorkbenchOptions`: the three numbers the backend
 * validates, per analyzer. The page and the wire carry the same set. */
const analyzerOptions = (wire: WorkbenchOptionsWire): AnalyzerOptions => ({
  timeoutSeconds: wire.timeout_seconds,
  maxQueueAgeSeconds: wire.max_queue_age_seconds,
  retryLimit: wire.retry_limit,
})

const wireOptions = (options: AnalyzerOptions): WorkbenchOptionsWire => ({
  timeout_seconds: options.timeoutSeconds,
  max_queue_age_seconds: options.maxQueueAgeSeconds,
  retry_limit: options.retryLimit,
})

const wireAnalyzerId = (id: AnalyzerId): string =>
  id === 'static'
    ? 'deterministic'
    : id === 'sandbox'
      ? 'linux-sandbox'
      : id === 'browser'
        ? 'browser-check'
        : id

/** POST /api/v1/workbench/comparisons: each variant's analyzers go out as a
 * single run's do (APIARY#4674). */
export function runComparisonBody(
  config: RunComparisonConfig,
): RunComparisonBody {
  const { analyzers: _, ...shared } = createWorkbenchRunBody(
    config.hash,
    [],
    {},
    undefined,
    undefined,
    config.privacy,
    undefined,
    config.target,
    config.tools,
  )
  return {
    ...shared,
    operation_id: config.operationId,
    name: config.name,
    variants: config.variants.map((v) => ({
      label: v.label,
      analyzers: createWorkbenchRunBody(
        config.hash,
        v.analyzers,
        v.options,
        undefined,
        v.runOptions,
        undefined,
        v.wireRoutes,
      ).analyzers,
    })),
  }
}

/** POST /api/v1/workbench/runs. Each chosen analyzer goes out with its three
 * numbers when the caller set them, and without an options object otherwise
 * (the backend's catalog defaults). */
export function createWorkbenchRunBody(
  hash: string,
  analyzers: AnalyzerId[],
  options: Partial<Record<AnalyzerId, AnalyzerOptions>>,
  recipe?: { id: string; name: string; revision: number },
  runOptions?: Record<string, SandboxRunOptions>,
  privacy?: RunPrivacy,
  wireRoutes?: Partial<Record<AnalyzerId, string>>,
  target?: { url: string; mode: 'open' | 'download' },
  tools?: RunTool[],
): CreateWorkbenchRunBody {
  return {
    // APIARY#4221: a URL run names the URL instead of a sample.
    payload_sha256: target ? '' : hash,
    ...(target ? { target_url: target.url, url_mode: target.mode } : {}),
    ...(tools?.length
      ? { tools: tools.map((t) => ({ sha256: t.sha256, name: t.name })) }
      : {}),
    ...(recipe
      ? {
          recipe_id: recipe.id,
          recipe_revision: recipe.revision,
          recipe_name: recipe.name,
        }
      : {}),
    ...(privacy ? { privacy: wireRunPrivacy(privacy) } : {}),
    analyzers: analyzers.map((id): WorkbenchSelectionWire => {
      const own = options[id]
      const route = wireRoutes?.[id] ?? wireAnalyzerId(id)
      const run = runOptions?.[route]
      // No options set: the selection goes out without an `options` object, and the
      // backend fills its catalog defaults (WorkbenchSelection.options is serde-default,
      // and validate_options replaces an all-zero set with default_options(id)). An
      // empty object is not accepted: WorkbenchOptions has no field defaults.
      return {
        analyzer_id: route,
        ...(own ? { options: wireOptions(own) } : {}),
        ...(run ? { run: wireSandboxRunOptions(run) } : {}),
      }
    }),
  }
}

const recipeAnalyzerId = (wire: string): AnalyzerId => analyzerId(wire)

/** POST /api/v1/workbench/recipes. Each analyzer's three numbers go out as
 * they are; the scope is `personal` on the wire for anything the page calls
 * `personal`, and the backend takes owner from the forwarded actor header,
 * so a saved recipe's `owner` is not sent. */
export function saveWorkbenchRecipeBody(
  recipe: WorkbenchRecipe,
  baseRevision = recipe.revision,
): SaveWorkbenchRecipeBody {
  return {
    ...(recipe.id ? { id: recipe.id } : {}),
    name: recipe.name,
    description: recipe.description,
    scope: recipe.scope === 'shared' ? 'shared' : 'personal',
    analyzers: recipe.analyzers.map((a): WorkbenchSelectionWire => ({
      analyzer_id: wireAnalyzerId(a.analyzerId),
      options: wireOptions(a.options),
    })),
    base_revision: baseRevision,
  }
}

/** GET /api/v1/workbench/recipes. */
export function workbenchRecipes(wire: {
  recipes: WorkbenchRecipe[]
}): WorkbenchRecipe[] {
  return wire.recipes
}

/** The recipes the backend serves, as the page's own shape. Kept as its own
 * adapter so the recipes page reads one name rather than reaching into the
 * contract. */
export function savedWorkbenchRecipes(wire: {
  recipes: WorkbenchRecipeWire[]
}): WorkbenchRecipe[] {
  return wire.recipes.map((recipe) => ({
    id: recipe.id,
    revision: recipe.revision,
    name: recipe.name,
    description: recipe.description,
    owner: recipe.owner,
    scope: recipe.scope === 'shared' ? 'shared' : 'personal',
    createdAt: recipe.created_at,
    analyzers: recipe.analyzers.map((a) => ({
      analyzerId: recipeAnalyzerId(a.analyzer_id),
      options: analyzerOptions(a.options),
    })),
  }))
}

// ---- GPU queue and model health --------------------------------------------

/** GET /api/v1/gpu-queue. `result` (a drained job's own payload) has no
 * page field. The status is the shared vocabulary's (runState.ts). */
export function gpuJobs(wire: GpuJobWire[]): AnalysisResult[] {
  return wire.map((job) => ({
    id: job.job_id,
    analyzer: 'workbench',
    hash: job.ref,
    file: job.ref,
    at: job.requested_at,
    summary: `${job.job_type} · ${job.model}`,
    detail: {
      jobId: job.job_id,
      jobType: job.job_type,
      status: runState(job.status),
    },
  }))
}

/** The same queue as the page's own job rows. The status is the drainer's
 * word through the shared vocabulary: `completed` is a finished job, and an
 * unknown word stays visible as `unknown (<word>)`, never as queued. `vram_mib`
 * is `estimated_vram_mib` — what the queue admits by, which is what the page
 * labels it. */
export function gpuQueue(wire: GpuJobWire[]): GpuJob[] {
  return wire.map((job) => ({
    jobId: job.job_id,
    requestedAt: job.requested_at,
    ...(job.started_at ? { startedAt: job.started_at } : {}),
    ...(job.finished_at ? { finishedAt: job.finished_at } : {}),
    ...(job.error ? { error: job.error } : {}),
    jobType: job.job_type,
    model: job.model,
    status: runState(job.status),
    attempts: job.attempts,
    abortRequested: job.abort_requested,
    ref: job.ref,
    vramMib: job.estimated_vram_mib,
  }))
}

/** GET /api/v1/ml-health. `ml_health.rs ModelHealth` serializes
 * snake_case (`train_samples`), the page reads camelCase. */
export function modelHealths(wire: MlHealthWire): ModelHealth[] {
  return wire.map((m) => ({
    model: m.model,
    timestamp: m.timestamp,
    accepted: m.accepted,
    reason: m.reason,
    anomalyRateNew: m.anomaly_rate_new,
    anomalyRatePrevious: m.anomaly_rate_previous,
    trainSamples: m.train_samples,
  }))
}

/** GET /api/v1/store/yara?offset&size: matched rule names per sample. */
export function yaraRuns(wire: YaraRunPageWire): AnalysisResult[] {
  return wire.rows.flatMap((row) => {
    const yara = row.yara
    if (!yara?.sha256) return []
    const matches = yara.matches ?? []
    return [
      {
        id: yara.sha256,
        analyzer: 'yara',
        hash: yara.sha256,
        file: yara.sha256.slice(0, 12),
        at: yara.scanned_at ?? '',
        summary: `${matches.length} rule${matches.length === 1 ? '' : 's'} matched`,
        matches,
        detail: { ...(yara.error ? { error: yara.error } : {}) },
      },
    ]
  })
}

/** The wire subject id, for endpoints that serve a field with no id of its
 * own (RevDeck's `revdeck` blob, CAPE's `cape` blob). */
export const analysisSubject = subject
