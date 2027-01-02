// The payloads, analysis results and Workbench payloads the Rust tier serves
// (backend-service stores.rs, payload_detail.rs, detail.rs, artifacts.rs,
// workbench_api.rs, workbench_domain.rs, payload_kind.rs, gpu_queue.rs,
// ml_health.rs, sandbox_submit.rs, ghidra_submit.rs,
// as they arrive on the wire.
//
// Every analysis store below is served as a raw ES `_source` document, so a
// record's fields are the literal the writing worker (or the
// es-results-importer's `build_document`, which namespaces the producer's
// whole payload under its source label) put there -- not a serde struct of
// the serving crate. The field names below are read off those writers:
//
//   sandbox          sandbox/export-result.py `payload`
//   ghidra           analysis/ghidra/worker/ghidra-worker.py `result`
//   revdeck          ghidra-worker.py `_revdeck_chat` / the standalone writer
//   cape             sandbox/cape/worker/cape-worker.py `build` return
//   github_analysis  analysis/github/collect-results.py `build_result`
//   yara             analysis/yara/scanner.py `scan`
//   payloads         payload_inventory.rs `CapturedFile`
//   static-analysis  payload_detail.rs `analysis` (see the note there)
//
// Where a writer emits a key that no reading route types and no page type
// reads, the key is left out and named in the slice's gaps instead.
import type { DisplayRegion, RunEvidence } from '#/data/types'

/** One dashboard-payload-inventory-v1 `_source`, as the payloads store and
 * GET /api/v1/payloads/{hash}.inventory serve it. `GitHubAnalysisURL` and
 * `SizeH` are writer fields with no page counterpart (gaps). */
export interface PayloadInventoryWire {
  Hash: string
  Size: number
  SizeH: string
  Mtime: string
  MtimeUTC: string
  MIME: string
  Kind: string
  KindCode: string
  Platform: string
  AnalysisPath: string
  Dynamic: boolean
  Sources: string[]
  Copies: number
  Preview: string
  PreviewTruncated: boolean
  GitHubAnalysisURL?: string
}

/** GET /api/v1/payloads?offset&size[&aggs=sources] (stores.rs `payloads`).
 * Same rows the store-page shape serves, plus the source census the
 * `?aggs=sources` query adds. */
export interface PayloadPageWire {
  total: number
  rows: Array<PayloadInventoryWire & { _doc_id: string }>
  source_buckets?: Array<{ key: string; doc_count: number }>
  source_other?: number
  /** `aggs=kinds`: the kinds on record in the window (key = KindCode), with their label and count (#430). */
  kind_buckets?: Array<{ key: string; count: number; label?: string }>
  /** `aggs=platforms`: the platforms on record in the window, with their count (#430). */
  platform_buckets?: Array<{ key: string; count: number }>
  /** With paging=cursor: the cursor of the next page, null at the end. */
  next?: string | null
}

/** The dashboard-static-analysis-v1 `_source` the payload detail serves as
 * `analysis`. The Go writer's payloadStaticAnalysis fields serialize
 * Go-capitalized except the json-tagged nested structs, so `Classification`,
 * `Rules` and each `Decoded` item are lowercase. Field names below are
 * read off the index mapping (elasticsearch-setup.sh) and the reader in
 * frontend-next `payload-analysis.$hash.tsx` `buildStaticView`, which
 * deliberately accepts either spelling because the two writers disagree --
 * hence the `| snake_case` unions here too. */
export interface StaticAnalysisDocWire {
  Fingerprint: string
  Analysis?: {
    Classification?: {
      code: string
      label: string
      platform: string
      category: string
      analysis_path: string
      dynamic: boolean
    } | null
    Magic?: string
    /** `Entropy` is the display string, `EntropyValue` the float (mapping). */
    Entropy?: string
    EntropyValue?: number
    MIME?: string
    ScriptType?: string
    StaticRiskScore?: number
    StaticRiskLevel?: string
    PackedLikely?: boolean
    Truncated?: boolean
    Hexdump?: string
    ASCII?: string[]
    UTF16?: string[]
    FormatInfo?: string[]
    Decoded?: Array<{ kind: string; source: string; preview: string }>
    Indicators?: string[]
    IOCs?: string[]
    Rules?: Array<{ name: string; severity: string; description: string }>
    /** The mapping writer spells it `YARA…`; the Rust struct `yara_matches`. */
    YARAMatches?: string[]
    yara_matches?: string[]
    Size?: string
    SHA256?: string
    SHA1?: string
    MD5?: string
  }
}

/** A yara-analysis-v1 `_source`: the scanner's per-sample result, namespaced
 * under `yara` by the importer. `size`/`mtime_ns` are scanner bookkeeping. */
export interface YaraDocWire {
  yara: {
    sha256?: string
    size?: number
    mtime_ns?: number
    scanned_at?: string
    matches?: string[]
    source?: string
    error?: string
  }
}

export interface SandboxOverview {
  display: string
  tab: string
  job?: string | null
  run_status?: string
  risk_score?: number | null
  risk_level?: string | null
  last_completed?: Omit<SandboxOverview, 'tab' | 'last_completed'>
}

/** GET /api/v1/payloads/{hash} (payload_detail.rs `PayloadDetail`). */
export interface PayloadDetailWire {
  hash: string
  inventory: PayloadInventoryWire | null
  analysis: StaticAnalysisDocWire | null
  yara: YaraDocWire[]
  size_bytes: number
  hex_preview: string[]
  /** The newest Workbench run with a deterministic child (payload_detail.rs
   * `workbench_static`); absent or null when none has run. */
  workbench_static?: WorkbenchStaticWire | null
  sandbox?: SandboxOverview | null
  /** False when neither an inventory row nor mirrored bytes exist: the file
   * left the store and only analysis records remain (APIARY#4078). Absent on
   * a backend from before it: the inventory row decides then. */
  sample_in_store?: boolean
  /** The analyses that hold a record for this hash, in tab order: static,
   * yara, workbench, sandbox, ghidra, revdeck, cape, github. */
  analyses?: string[]
}

/** A Workbench deterministic child, as the payload page shows it. */
export interface WorkbenchStaticWire {
  run_id: string
  run_state: string
  state: string
  summary: string
  result_url: string
  created_at?: string
  updated_at: string
  /** The deterministic result the run kept (null for runs from before). */
  result?: WorkbenchDeterministicWire | null
  /** The payload's deterministic runs, newest first, this one included. */
  history?: Array<{
    run_id: string
    state: string
    summary: string
    created_at: string
    has_result: boolean
  }>
}

/** POST /api/v1/payloads/{hash}/report, 201 (reports_api
 * `generate_payload_report`): `{id, generated}`, where `generated` is the
 * same stored record the generated-reports store serves. */
export interface PayloadReportWire {
  id: string
  generated: {
    id: string
    definition_id?: string
    name: string
    template: string
    theme: string
    title: string
    size_bytes: number
    created_at: string
    origin: string
  }
}

/** One sandbox-analysis-v1 `_source` (export-result.py `payload`). */
export interface SandboxRunWire {
  version?: number
  job: string
  sha256: string
  capture_name?: string
  source?: string
  requested_at: string
  started_at: string
  completed_at: string
  exit_status: string
  run_status?: string
  guest_started?: boolean
  failure_reason?: string
  timeout_reason?: string
  duration_seconds: number
  /** Raw engine value. Legacy records can omit it or carry malformed data. */
  risk_score?: unknown
  risk_level?: string
  network?: string
  file_type?: string
  platform: string
  analysis_path?: string
  execution_mode?: string
  classification?: {
    code: string
    label: string
    platform: string
    category: string
    analysis_path: string
    dynamic: boolean
  }
  hashes?: { md5: string; sha1: string; sha256: string }
  stdout?: string
  stderr?: string
  runner_log?: string
  changed_files?: string[]
  sockets_before?: string[]
  sockets_after?: string[]
  top_syscalls?: Array<{ name: string; count: number }>
  network_summary?: SandboxNetworkSummaryWire
  /** A flat list from older exporters; an object of lists from
   * sandbox/export-result.py (`remote_ips`, `dns_domains`, `download_urls`,
   * and the `static_*` lists from the strings pass). */
  iocs?: string[] | Record<string, string[] | undefined>
  windows_forensics?: unknown
  artifacts?: Record<string, string | string[]>
  /** run_options.rs `RunOptions` as the run stored them: what was asked and what was applied (#4102). */
  run_options?: {
    requested?: Record<string, unknown>
    applied?: { applied?: Record<string, unknown>; version?: number }
    hide_source?: boolean
    version?: number
  }
  techniques?: Array<{ id: string; name: string; evidence: string }>
  /** The network gateway's record (#4102 phase 3); absent before it. */
  netgw?: NetGwWire
  truncated?: boolean
  /** APIARY#4227 (Windows runner): the guest image, the Sysmon-derived behaviour and the screenshots. */
  guest_image?: string
  process_tree?: Array<{
    pid?: number
    ppid?: number
    image?: string
    command_line?: string
    user?: string
    integrity?: string
    started_at?: string
    parent_image?: string
    origin?: string
  }>
  files_written?: Array<{
    path?: string
    process?: string
    at?: string
    op?: string
  }>
  registry_changes?: string[]
  /** APIARY#4370: the live telemetry channel's record (run_sample.py telemetry_summary). */
  telemetry?: TelemetryWire
  screenshots?: {
    count?: number
    file?: string
    frames?: Array<{ index?: number; at?: string }>
  }
  /** APIARY#4220: the screen recording's facts (recorder.py); the video is a file beside the result. */
  recording?: RecordingWire | null
  /** APIARY#4369: the run's Suricata pass over its own capture (sandbox/ids/sbx_ids.py). */
  ids?: IdsWire
  /** APIARY#4370: the analyst and automation actions (live_control.py's log, and on
   * Windows the guest automation's steps), on Windows and Linux runs. */
  actions?: unknown[]
  /** APIARY#4370 (Windows): who drove the guest, and the automation profile the run applied. */
  control_mode?: string
  automation_profile?: unknown
  /** The Linux guest's simulated user's record (guest-interact.py summary). */
  interaction?: Record<string, unknown>
}

/** APIARY#4369: sbx_ids.py's summary.json, on sandbox-analysis-v1 and cape-analysis-v1
 * documents: the engine, the ruleset release that produced the alerts, how the pass
 * ran, and every alert as Suricata wrote it (the full EVE record). */
export interface IdsWire {
  status?: string
  mode?: string
  error?: string
  live_error?: string
  route?: string
  home_net?: string
  engine?: { name?: string; version?: string; image?: string }
  ruleset?: {
    version?: string
    sha256?: string
    rules?: number
    built_at?: string
    sources?: string[]
  }
  capture?: { file?: string; bytes?: number }
  started_at?: string
  finished_at?: string
  ready_seconds?: number
  start_overhead_ms?: number
  alerts_total?: number
  alerts_truncated?: boolean
  alerts?: Array<Record<string, unknown>>
  signatures?: Array<{
    sid?: number
    signature?: string
    category?: string
    severity?: number
    count?: number
  }>
}

/** APIARY#4370: guest_telemetry.py's cross-check of the live channel against the end-of-run Sysmon export. */
export interface TelemetryWire {
  enabled?: boolean
  delivered?: boolean
  reason?: string
  port?: string
  boots?: Array<{ boot?: number; at?: number; since?: number }>
  orchestrator_boot_lines?: string[]
  collector_log?: string
  crosscheck?: {
    export_events?: number
    live_events?: number
    matched?: number
    missing_live?: number
    missing_by_kind?: Record<string, number>
    missing_after_last_live?: number
    live_not_in_export?: number
    /** APIARY#4370: live events Sysmon logged after the export was taken (collection, shutdown). */
    live_after_export?: number
    collector_own_not_sent?: number
    latency_seconds?: {
      p50?: number | null
      p95?: number | null
      max?: number | null
    }
    live_latency_seconds?: {
      p50?: number | null
      p95?: number | null
      max?: number | null
    }
    boots?: Record<
      string,
      {
        events?: number
        backfilled_at_start?: number
        latency_seconds?: { p50?: number | null; p95?: number | null }
      }
    >
    pump?: {
      received?: number
      written?: number
      dropped?: Record<string, number>
    }
  }
}

/** sandbox/live/recorder.py's facts about one run's screen recording. */
export interface RecordingWire {
  file?: string
  bytes?: number
  frames?: number
  fps?: number
  seconds?: number
  max_bytes?: number
  truncated?: boolean
  stopped_by?: string
  content_type?: string
  expires_at?: string
  started_at?: string
  run_id?: string
}

/** A captured body inside `netgw.mitm.flows[]`. */
export interface NetGwBodyWire {
  size: number
  decoded_size: number
  sha256: string
  preview_b64: string
  truncated: boolean
}

/** One entry of `netgw.mitm.flows[]`: an HTTP exchange, or a TLS handshake one side refused. */
export interface NetGwFlowWire {
  kind: 'http' | 'tls_failed_client' | 'tls_failed_server' | string
  ts_start: number
  ts_end: number | null
  client: string
  server_addr: string
  sni: string
  tls_version: string
  cipher: string
  http_version: string
  method: string
  scheme: string
  host: string
  port: number
  path: string
  url: string
  status: number
  reason: string
  content_type: string
  request_headers: Array<[string, string]>
  response_headers: Array<[string, string]>
  request_body: NetGwBodyWire | null
  response_body: NetGwBodyWire | null
  error: string
}

/** The top-level `netgw` object on both sandbox-analysis-v1 and cape-analysis-v1 documents. */
export interface NetGwWire {
  mode: string
  tls_intercept: boolean
  tor_exit_country: string
  egress: { verdict: string; summary: Record<string, unknown> }
  guard: {
    gateway_drops: Record<string, number>
    host_guard_drops: Record<string, number>
  }
  mitm: {
    flow_count: number
    flows: NetGwFlowWire[]
    ssl_keys: { file: string; bytes: number } | null
  } | null
}

/** export-result.py's `network_summary`: tcpdump-derived counts and
 * bounded event lines for the host bridge capture and the guest capture. */
export interface SandboxNetworkSummaryWire {
  packets?: number
  bytes?: number
  protocols?: Record<string, number>
  events?: string[]
  attempts?: string[]
  remote_ips?: string[]
  dns_queries?: string[]
  guest_packets?: number
  guest_pcap_bytes?: number
  guest_protocols?: Record<string, number>
  guest_events?: string[]
  /** APIARY#4227 (Windows runner): per destination, from the host capture. */
  connections?: Array<{ proto?: string; dst?: string; packets?: number }>
  off_bridge_packets?: number
}

/** GET /api/v1/sandbox/{job} (detail.rs `sandbox_run`) and
 * GET /api/v1/store/sandbox-runs: the raw `_source`, which es_importer.rs's
 * `build_document` nests under the `sandbox` source label, plus the `_doc_id`
 * one_doc attaches. The Windows and GHOSTS sandboxes share the label, so one
 * row type covers all three. */
export interface SandboxRunDetailWire {
  sandbox: SandboxRunWire
  _doc_id?: string
}

/** GET /api/v1/store/sandbox-runs?offset&size: raw `_source` rows. */
export interface SandboxRunPageWire {
  total: number
  rows: SandboxRunDetailWire[]
}

/** GET /api/v1/sandbox/golden-image-status (sandbox_submit
 * `golden_image_status`): the host timer's own JSON with `configured`
 * stamped on. `configured: false` is the whole body when the timer has not
 * written, or the directory is unset. */
export interface GoldenImageStatusWire {
  configured: boolean
  BuiltAt?: string
  Checksum?: string
  [key: string]: unknown
}

/** GET /api/v1/sandbox/vnc (sandbox_submit `vnc_status`). A 404 is the
 * normal answer: no bridge configured, or nothing running. */
export interface SandboxVncStatusWire {
  sha256: string
  bridge_ws: string
}

/** POST /api/v1/sandbox/submit body (SubmitBody) and its 200 response. */
export interface SandboxSubmitBody {
  hash: string
}

export interface SandboxSubmitWire {
  target: 'windows' | 'linux'
  queued: true
}

/** One ghidra-analysis-v1 `_source` (ghidra-worker.py `result`). */
/** The annotations of a Ghidra job, as the service stores them (service/server.py): an object keyed by
 * address, each value `{display_name, comment, tags, confidence}`; an empty job has `{}`. Older documents
 * and fixtures carry a list of `{address, displayName, comment, tags}`. */
export type GhidraAnnotationEntriesWire =
  | Record<
      string,
      {
        display_name?: string
        comment?: string
        tags?: string[]
        confidence?: string
      }
    >
  | Array<{
      address: string
      displayName: string
      comment: string
      tags: string[]
    }>

export interface GhidraRunWire {
  run_id?: string
  artifact_id?: string
  version?: number
  sha256: string
  requested_at: string
  started_at: string
  completed_at: string
  exit_status: string
  analyzer_version?: string
  artifact_schema_version?: string
  service_sha256?: string
  functions: GhidraFunctionWire[]
  functions_truncated?: boolean
  functions_deepened?: number
  functions_deepened_truncated?: boolean
  strings?: string[]
  imports?: Array<{ name: string; count?: number } | string>
  findcrypt?: Array<{ name: string; address: string; algorithm?: string }>
  call_graph_svg?: string | null
  types?: Array<{
    name: string
    kind: string
    size: number
    fields?: Array<{ name: string; type: string; offset: number; size: number }>
    values?: Record<string, number>
  }>
  /** The service writes `addr`; `address` is what older documents and fixtures carry. */
  globals?: Array<{
    addr?: string
    address?: string
    name: string
    type: string
    size: number
  }>
  annotations?: {
    revision?: number
    entries?: GhidraAnnotationEntriesWire
  } | null
  /** The worker writes a bounded `hexdump_preview` and no permissions; `hex`/`ascii`/`permissions` are what older documents and fixtures carry. */
  memory_map?: Array<{
    name: string
    start: string
    end: string
    size: number
    permissions?: string
    hex?: string
    ascii?: string
    hexdump_preview?: { hex?: string; ascii?: string }
  }>
  ai_triage?: {
    summary?: string
    model?: string
    confidence?: string
    family_guess?: string
    behaviors?: string[]
    risk_level?: string
    workflow?: string
  } | null
  fuzzy_hashes?: { ssdeep?: string; tlsh?: string; imphash?: string } | null
  lief?: {
    format?: string
    architecture?: string
    entrypoint?: string
    is_pie?: boolean
    stripped?: boolean
    is_dll?: boolean | null
    compile_timestamp?: string | null
    section_count?: number
    libraries?: string[]
  } | null
  capa?: {
    capabilities?: Array<{
      name: string
      namespace: string
      matches: number
      attck?: string[]
    }>
    attack?: Array<{ id: string; tactic: string; technique: string }>
    mbc?: Array<{ id: string; objective: string; behavior: string }>
  } | null
  revdeck?: RevDeckRunWire | null
  /** APIARY#4338 part C: upstream YARA matches, the embedded payload digest, and where this sample was extracted from. */
  yara?: string[] | null
  embedded?: { children?: EmbeddedPayloadWire[]; truncated?: boolean } | null
  embedded_from?: Array<{
    sha256: string
    offset?: number
    source?: string
    kind?: string
    depth?: number
  }> | null
  revdeck_chat_threads?: unknown
  revdeck_recovery?: unknown
  report_pdf?: string | null
  /** Folded in by detail.rs `ghidra_run`, so the page keeps one hydrate. */
  ioc_correlation?: IocCorrelationWire
}

/** One recovered Ghidra function. `callers`/`callees` are the cross-
 * reference entries ({addr, name}); the deepening pass fills them only for
 * the functions it covered. */
export interface GhidraRefWire {
  name: string
  addr?: string
  address_space?: string
  artifact_id?: string
}

export interface GhidraFunctionWire {
  artifact_id?: string
  address_space?: string
  name: string
  address?: string
  size?: number
  callers?: GhidraRefWire[]
  callees?: GhidraRefWire[]
  signature?: string
  decompiled?: string
}

/** detail.rs `IocCorrelation`, attached to the Ghidra run as
 * `ioc_correlation`. `is_empty` and `has_floss_data` have no page field. */
export interface IocCorrelationWire {
  has_sandbox_run: boolean
  has_floss_data: boolean
  is_empty: boolean
  ips: IocKindCorrelationWire
  domains: IocKindCorrelationWire
  urls: IocKindCorrelationWire
  unc_paths: IocKindCorrelationWire
}

export interface IocKindCorrelationWire {
  floss_only: string[]
  sandbox_static_only: string[]
  confirmed_at_runtime: string[]
}

/** GET /api/v1/ghidra/{sha} (detail.rs `ghidra_run`) and
 * GET /api/v1/store/ghidra-runs: the raw `_source`, which es_importer.rs's
 * `build_document` nests under the `ghidra` source label, plus `_doc_id` and
 * the correlation folded in at the DOC level (not inside the label —
 * `ghidra_run` writes `doc["ioc_correlation"]` beside the nested result, and
 * frontend-next's ghidra.$sha.tsx:1103 reads it from there). */
export interface GhidraRunDetailWire {
  ghidra: GhidraRunWire
  /** detail.rs `ghidra_run`: the FLOSS strings as a display region, with their
   * totals and why there are none (#932). Absent from a backend before it. */
  floss_region?: DisplayRegion
  ioc_correlation?: IocCorrelationWire
  _doc_id?: string
}

/** GET /api/v1/analysis/performance (run_performance.rs, APIARY#4708). */
export type PerformanceSplit = 'recipe' | 'kind' | 'size'

/** One kind of duration over a group of attempts, or of runs. */
export type PerformanceSpansWire = {
  count: number
  p50_seconds: number | null
  p95_seconds: number | null
  p50_text: string | null
  p95_text: string | null
  /** Of `count`: an end is when the backend first saw it. */
  approximate: number
  missing: number
  /** The end lies before the start; in no figure. */
  excluded: number
}

export type PerformanceRowWire = {
  analyzer_id: string
  display_name: string
  /** The value of the split; empty without one. */
  split: string
  attempts: number
  retries: number
  open: number
  outcomes: Record<string, number>
  waiting: PerformanceSpansWire
  working: PerformanceSpansWire
  total: PerformanceSpansWire
  /** Queued until the result could be opened. Not sent by a backend before it. */
  report?: PerformanceSpansWire
}

export type PerformanceWire = {
  runs: number
  attempts: number
  /** Attempts from before times were kept. */
  without_record: number
  rows: PerformanceRowWire[]
  first_result: PerformanceSpansWire
}

/** GET /api/v1/store/ghidra-runs?offset&size: raw `_source` rows. */
export interface GhidraRunPageWire {
  total: number
  rows: GhidraRunDetailWire[]
}

/** GET /api/v1/ghidra-callgraph/{sha} (detail.rs `build_ghidra_callgraph`).
 * Built from the same per-function xrefs as the static graphviz SVG, capped
 * at 200 nodes. */
export interface GhidraCallGraphWire {
  nodes: Array<{ id: string; label: string; kind: 'function' | 'leaf' }>
  edges: Array<{ source: string; target: string }>
  truncated: boolean
}

/** POST /api/v1/ghidra/submit body (SubmitBody) and its 200 response. */
export interface GhidraSubmitBody {
  hash: string
}

export interface GhidraSubmitWire {
  queued: true
}

/** The revdeck-analysis-v1 `_source`'s `revdeck` field. The importer
 * (es_importer.rs `build_document`) nests the whole producer payload under
 * the `revdeck` source label, and detail.rs `revdeck_run` serves that same
 * nested field alone — so `sha`/`at` are not on the wire for this endpoint
 * and the adapter takes the subject sha. */
export type RevDeckCitationWire =
  | string
  | { kind?: string; raw: string; valid?: boolean; value?: string }

export interface RevDeckRunWire {
  workflow: string
  status: 'complete' | 'max_turns' | string
  answer: string
  /** A list on older documents; the worker writes the number of steps. */
  steps?: Array<{ tool: string; input: string; output: string }> | number | null
  tool_calls?: number
  /** Strings on older documents; the worker writes `{kind, raw, valid, value}` for each. */
  citations?: {
    valid: RevDeckCitationWire[]
    invalid: RevDeckCitationWire[]
  } | null
  warnings?: string[]
  error?: string
  /** APIARY#4173: the whole conversation. Absent on runs recorded before it. */
  transcript?: RevDeckTranscriptWire | null
  /** The first answer's parsed next steps, and where they were read from. */
  next_steps?: RevDeckStepWire[]
  next_steps_source?: 'block' | 'prose' | 'none' | string
  next_steps_rejected?: Array<{ step: unknown; reason: string }>
  /** The automatic follow-up turns that ran those steps. */
  followups?: RevDeckFollowupsWire | null
  /** The first answer, kept when a follow-up synthesis replaced `answer`. */
  initial_answer?: string
  verdict_source?: 'synthesis' | 'followups' | string
  /** APIARY#4338 part C: the analysis profile the run was given, and why. */
  profile?: {
    id: string
    title?: string
    auto?: boolean
    reasons?: string[]
  } | null
}

/** One recommended step (ghidra-worker.py revdeck_followup.normalize_step).
 * APIARY#4338 part C adds analyst questions (`kind: 'question'`, `text`) and
 * the manual-mode approval flag. */
export interface RevDeckStepWire {
  tool: string
  function?: string | null
  args?: Record<string, string | number | boolean>
  why?: string
  kind?: 'question' | string
  text?: string
  approved?: boolean
  skipped_by_analyst?: boolean
}

export interface RevDeckToolCallWire {
  tool: string
  /** JSON text, pretty-printed by the worker. */
  arguments?: string
  result?: string
  result_chars?: number
  result_truncated?: boolean
  /** Key of the whole output in the transcript artifact, when cut here. */
  result_ref?: string | null
  status: 'done' | 'failed' | 'not_run' | string
  duration_ms?: number | null
  at?: string
  /** `worker`: a read-only call APIARY's worker made itself (resolving or decompiling a named function). */
  actor?: 'revdeck' | 'worker' | string
}

export interface RevDeckMessageWire {
  role: 'user' | 'assistant' | string
  turn?: number
  at?: string
  actor?: string
  text?: string
  text_chars?: number
  text_ref?: string | null
  tool_calls?: RevDeckToolCallWire[]
  final?: boolean
  next_steps?: RevDeckStepWire[]
  followup?: {
    index: number
    kind: 'step' | 'synthesis' | string
    step?: RevDeckStepWire
    resolved_function?: string | null
  } | null
}

export interface RevDeckTranscriptWire {
  version: number
  workflow?: string
  system_prompt?: string
  messages: RevDeckMessageWire[]
  /** Where the full-length outputs live: `/api/v1/artifacts/{store}/{key}/{filename}`. */
  artifact?: { store: string; key: string; filename: string } | null
}

export interface RevDeckFollowupDoneWire {
  index: number
  kind: 'step' | 'synthesis' | string
  step: RevDeckStepWire
  resolved_function?: string | null
  status: 'done' | 'failed' | string
  error?: string | null
  answer?: string
  tool_calls?: number
  seconds?: number
  tokens_estimated?: number
}

export interface RevDeckFollowupsWire {
  status:
    | 'pending'
    | 'queued'
    | 'running'
    | 'done'
    | 'stopped'
    | 'none'
    | 'disabled'
    | string
  budget?: {
    turns: number
    tokens_estimated: number
    seconds: number
    step_budget?: number
  }
  used?: { turns: number; tokens_estimated: number; seconds: number }
  pending?: RevDeckStepWire[]
  done?: RevDeckFollowupDoneWire[]
  not_run?: RevDeckStepWire[]
  stop_reason?: string | null
  recommended_after_verdict?: RevDeckStepWire[]
  /** APIARY#4338 part C: auto / manual / hybrid, the verdict asked for, and the analyst's actions. */
  mode?: 'auto' | 'manual' | 'hybrid' | string
  finish_requested?: boolean
  analyst_actions?: Array<{
    action: string
    at?: string
    actor?: string
    text?: string
    mode?: string
    ignored?: string
  }>
}

/** GET /api/v1/store/revdeck?offset&size: raw `_source` rows. The importer's
 * `sha256` is on the doc (and under `file.hash`), never inside the nested
 * `revdeck` payload, so a row's subject comes from the side of the doc. */
export interface RevDeckRunPageWire {
  total: number
  rows: Array<{
    _doc_id: string
    sha256?: string
    file?: { hash?: { sha256?: string } }
    requested_at?: string
    completed_at?: string
    exit_status?: string
    revdeck?: RevDeckRunWire | null
  }>
}

/** One cape-analysis-v1 `_source` (cape-worker.py). The handler strips
 * `report` (CAPE's own unbounded report) and adds `report_summary`
 * (detail.rs `summarize_cape_report`) — but only on the DETAIL endpoint;
 * `GET /api/v1/cape/{sha}/raw` serves the doc's `cape` field verbatim, so a
 * raw read has no `report_summary` at all. */
export interface CapeRunWire {
  version?: number
  sha256: string
  requested_at: string
  started_at: string
  completed_at: string
  exit_status: string
  /** null on the failure envelope (cape-worker.py `failure_result`), which
   * is written when CAPE never accepted the sample. */
  task_id: number | null
  cape_status: string | null
  route?: string
  score?: number | null
  category?: string | null
  signatures: Array<{
    name: string
    description: string
    severity: number | null
  }>
  error?: string
  coverage?: RunEvidence[]
  report_summary?: {
    machine?: unknown
    package?: string
    route?: string
    timeout?: number
    duration?: number
    malscore?: number
    malstatus?: string
    summary?: Record<string, unknown>
    summary_keys?: string[]
    processes?: Array<{
      process_id: number
      process_name: string
      parent_id: number
      module_path: string
      first_seen: string
      call_count: number
    }>
    total_calls?: number
    payloads?: unknown[]
    configs?: unknown
    debug_log?: unknown
    debug_errors?: unknown[]
  } | null
}

/** GET /api/v1/store/cape?offset&size: raw `_source` rows, still nested under
 * the importer's `cape` source label, and served WITHOUT the summary
 * reduction. */
export interface CapeRunPageWire {
  total: number
  rows: Array<{ _doc_id: string; cape?: CapeRunWire }>
}

/** One github-analysis-v1 `_source` (collect-results.py `build_result`).
 * `requested_by` and `view_url` are added by detail.rs
 * `github_analysis_run`, so only the detail endpoint carries them. */
export interface GithubAnalysisWire {
  version?: number
  sha256: string
  requested_at: string
  started_at: string
  completed_at: string
  exit_status: string
  commit: string
  report_commit?: string
  run_id?: number | string | null
  run_url?: string
  sample_path?: string
  family?: string
  verdict?: {
    malicious: number
    suspicious: number
    total: number
    level: 'clean' | 'low' | 'medium' | 'high'
  }
  /** Absent on a progress document of the on-demand analysis. */
  scanners?: Array<{
    source: string
    ok: boolean
    positives: number
    total: number
    suspicious: boolean
    permalink: string
    error: string
  }>
  yara_auto_rules?: string[]
  report_pdf?: string | null
  error?: string
  requested_by?: string
  view_url?: string | null
}

/** GET /api/v1/store/github-analysis?offset&size: raw `_source` rows, still
 * nested under the `github_analysis` source label and without the two
 * doc-computed fields. The importer puts `file.hash.sha256`, `exit_status`
 * and `@timestamp` beside the label, so a row without a nested result has
 * no sha to link. */
export interface GithubAnalysisPageWire {
  total: number
  rows: Array<{
    github_analysis?: Partial<GithubAnalysisWire>
    _doc_id: string
    file?: { hash?: { sha256?: string } }
  }>
}

/** GET /api/v1/artifacts/{kind}/{key} (artifacts.rs `list`): one row per
 * filename, `data_base64` excluded, chunked artifacts collapsed. */
export interface ArtifactListWire {
  rows: Array<{
    filename: string
    kind: string
    content_type: string
    size_bytes: number
    imported_at: string
  }>
}

/** GET /api/v1/artifacts/{kind}/{key}/{filename} streams the bytes with the
 * stored content type, not JSON. `kind` is `ghidra` (key = sha256) or
 * `sandbox` (key = job); anything else is a 404. */
export interface ArtifactDownloadMetaWire {
  kind: 'ghidra' | 'sandbox'
  contentType: string
}

/** payload_kind.rs `PayloadClassification`, as GET
 * /api/v1/workbench/analyzers returns it under `classification`. */
export interface PayloadClassificationWire {
  code: string
  label: string
  platform: string
  category: string
  analysis_path: string
  dynamic: boolean
  /** payload_kind.rs `truncated`; absent from a backend that predates #4043. */
  truncated?: boolean
}

/** workbench_domain.rs `WorkbenchOptionSchema`: the bounds a recipe's
 * per-analyzer options are validated against. */
export interface WorkbenchOptionSchemaWire {
  timeout_min_seconds: number
  timeout_max_seconds: number
  queue_age_min_seconds: number
  queue_age_max_seconds: number
  retry_limit_max: number
}

/** workbench_domain.rs `WorkbenchOptions` -- the whole per-analyzer option
 * set. Three numbers, on every analyzer. */
export interface WorkbenchOptionsWire {
  timeout_seconds: number
  max_queue_age_seconds: number
  retry_limit: number
}

/** run_options.rs `Capability` / `Choice`: whether a route honours an option. */
export interface RunCapabilityWire {
  option: string
  supported: boolean
  reason: string
}

export interface RunChoiceWire {
  id: string
  label: string
  supported: boolean
  reason: string
}

/** run_options.rs `RouteSpec`: a route's run-option surface. */
export interface RouteRunSpecWire {
  route: string
  duration_default_seconds: number
  duration_max_seconds: number
  duration_min_seconds: number
  capabilities: RunCapabilityWire[]
  start_locations: RunChoiceWire[]
  /** APIARY#4673: the folders a file run may be started in; absent before it. */
  working_directories?: RunChoiceWire[]
  interactivity: RunChoiceWire[]
  locales: RunChoiceWire[]
  command_line_pe_only: boolean
  /** Network modes with the host's live support (#4102 phase 3); absent before it. */
  network_modes?: RunChoiceWire[]
  tor_countries?: RunChoiceWire[]
  /** APIARY#4227: the guest images, default first; absent before it. */
  guest_images?: RunChoiceWire[]
  /** APIARY#4221: "file" and/or "url"; absent before it (file only). */
  targets?: string[]
  /** APIARY#4221: the browsers a URL run may name, live from the images' inventory. */
  browsers?: RunChoiceWire[]
  /** APIARY#4224: software sets (one per image today). */
  software_sets?: RunChoiceWire[]
  /** APIARY#4224: each guest image's build-time inventory, by image id. */
  inventory?: Record<string, ImageInventoryWire>
  /** APIARY#4338: control modes and bounds; absent before it. */
  control?: {
    control_modes: RunChoiceWire[]
    extend_max_seconds: number
    idle_fallback_default_seconds: number
    reboot_reason?: string
    fixed_end_reason?: string
    automation_reason?: string
  }
}

/** analyzer_readiness.rs `ImageInventory` (APIARY#4224). */
export interface ImageInventoryWire {
  image: string
  generated_at: string
  image_sha256: string
  os: string
  os_version: string
  arch: string
  locales: string[]
  software_sets: string[]
  browsers: Array<{ id: string; label: string; version: string }>
  applications: Array<{ name: string; version: string; publisher: string }>
  hotfixes: Array<{ id: string; description: string }>
}

/** run_options.rs `RunOptions`, per sandbox analyzer. */
export interface SandboxRunOptionsWire {
  duration_seconds: number
  start_location: string
  /** APIARY#4673: a folder below the start location and the folder the sample is started in; left out when empty. */
  start_subfolder?: string
  working_directory?: string
  change_extension: boolean
  hide_source: boolean
  command_line: string
  browser: string
  auto_confirm_uac: boolean
  elevate: boolean
  software_set: string
  locale: string
  interactivity: string
  /** Phase 3: '' or 'isolated' | 'fakenet' | 'mitm' | 'tor' | 'guarded' | 'proxy'. Blank is stored as isolated. */
  network_mode?: string
  /** Only valid with network_mode 'guarded'. */
  tls_intercept?: boolean
  /** 'any' or a two-letter code; only valid with 'tor'. Blank is stored as any. */
  tor_exit_country?: string
  /** APIARY#4227: the guest image; blank is the route default. */
  guest_image?: string
  /** APIARY#4220: live view and screen recording; absent before it. */
  live_video?: boolean
  /** APIARY#4338: control mode, add-time cap, idle fallback and automation profile; absent before it. */
  control_mode?: string
  extend_max_seconds?: number
  idle_fallback_seconds?: number
  automation_profile?: string
  /** The resolved profile a run carries (read only). */
  automation?: { id: string; name: string }
}

/** `GET /api/v1/workbench/placement` (APIARY#4673). */
export interface RunPlacementWire {
  sample_folder: string
  working_directory: string
}

/** automation_profiles.rs `AutomationProfile` plus `editable` (APIARY#4338). */
export interface AutomationProfileWire {
  id: string
  owner: string
  name: string
  description: string
  builtin: boolean
  editable?: boolean
  actions: {
    click_dialogs: boolean
    extra_labels?: string[]
    move_mouse: boolean
    scroll: boolean
    type_text: boolean
    open_documents: boolean
    enable_macros: boolean
    browse_urls?: string[]
    reboot?: boolean
  }
  timing: {
    start_delay_seconds: number
    interval_min_ms: number
    interval_max_ms: number
    reboot_after_seconds?: number
  }
  analyzers_after?: string[]
  defaults_for?: string[]
  updated_at: string
}

export interface AutomationProfilesWire {
  profiles: AutomationProfileWire[]
  defaults?: Record<string, string>
  types?: string[]
  analyzers_after?: string[]
  reboot_reason?: string
  /** APIARY#4370: the routes that run a profile's reboot, and why the others skip it. */
  reboot_routes?: string[]
  reboot_unsupported?: string
}

/** live_view.rs `create_feed_session` (APIARY#4338). */
export interface LiveFeedGrantWire {
  token: string
  run_id: string
  analyzer_id: string
  expires_at: string
  session_ends_at: string
  control_mode: string
  may_control: boolean
  may_watch: boolean
  extend_max_seconds: number
  idle_fallback_seconds: number
  duration_seconds: number
  automation_profile: { id: string; name: string } | null
}

/** run_options.rs `RunPrivacy`: run-level visibility and retention. */
export interface RunPrivacyWire {
  visibility: 'only_me' | 'team' | 'link' | string
  auto_delete_days: number
  /** APIARY#4228: share links created when the run is queued (visibility link). */
  share_links?: Array<{ label: string; expires_in_days: number }>
}

/** run_presets.rs `RunPreset` and `RunPresetPrefs`. */
export interface RunPresetWire {
  id: string
  owner: string
  name: string
  route_options: Record<string, SandboxRunOptionsWire>
  /** The analyzers the preset picks (workbench ids plus github). Absent from a backend that predates #4102 addendum 6. */
  analyzers?: string[]
  privacy: RunPrivacyWire
  created_at: string
  updated_at: string
}

export interface RunPresetPrefsWire {
  owner: string
  autosave: boolean
  selected_preset: string
  updated_at: string
}

export interface RunPresetListWire {
  presets: RunPresetWire[]
  prefs: RunPresetPrefsWire
}

export interface RunPresetEnvelopeWire {
  preset: RunPresetWire
}

export interface RunPresetPrefsEnvelopeWire {
  prefs: RunPresetPrefsWire
}

/** workbench_domain.rs `WorkbenchAnalyzer`. `availability` is
 * configured | unconfigured | unavailable (not the page's three words);
 * `concurrency`, `result_link_shape` and `available` have no page field. */
export interface WorkbenchAnalyzerWire {
  id: string
  display_name: string
  description: string
  accepted_kinds: string[]
  availability: 'configured' | 'unconfigured' | 'unavailable' | string
  available: boolean
  applicable: boolean
  reason: string
  result_link_shape: string
  required_role: 'admin' | 'viewer' | string
  confirmation: 'none' | 'detonation' | string
  concurrency_class: string
  local_only: boolean
  externally_publishing: boolean
  detonates: boolean
  gpu_consuming: boolean
  requires_opt_in: boolean
  default_options: WorkbenchOptionsWire
  option_schema: WorkbenchOptionSchemaWire
  /** The route's run-option surface (#4102); null for routes that take none. */
  run_options?: RouteRunSpecWire | null
}

/** GET /api/v1/workbench/analyzers?hash= */
export interface AnalyzerCatalogWire {
  classification: PayloadClassificationWire
  analyzers: WorkbenchAnalyzerWire[]
}

/** workbench_domain.rs `WorkbenchSelection` -- one analyzer and its options,
 * the unit both the run and the recipe bodies are built from. */
export interface WorkbenchSelectionWire {
  analyzer_id: string
  /** Omitted when the caller sets none: the backend fills its catalog defaults. */
  options?: WorkbenchOptionsWire
  /** Run options for a sandbox route (#4102). */
  run?: SandboxRunOptionsWire
}

/** orchestrator's deterministic result, as the backend keeps it on the child
 * (payload_static_analysis.rs `StaticAnalysis`). */
export interface WorkbenchDeterministicWire {
  size_bytes: number
  magic: string
  entropy: number
  packed_likely: boolean
  truncated: boolean
  iocs: string[]
  rules: Array<{ name: string; severity: string; description: string }>
  yara_matches: string[]
  risk_score: number
  risk_level: string
}

/** workbench_domain.rs `WorkbenchChild`. Empty-string fields are skipped in
 * serialization (`skip_serializing_if`), so they arrive only when set. */
export interface WorkbenchChildWire {
  analyzer_id: string
  display_name: string
  state: string
  reason?: string
  summary?: string
  result_url?: string
  /** The deterministic analysis's full result (workbench_domain.rs `WorkbenchChild::result`). */
  result?: WorkbenchDeterministicWire
  target_hash?: string
  options: WorkbenchOptionsWire
  created_at: string
  updated_at: string
  deadline: string
  queue_deadline: string
  attempts: number
  retryable: boolean
  cancelable: boolean
  detonates: boolean
  gpu_consuming: boolean
  local_only: boolean
  stale: boolean
  /** The normalized run options the child was submitted with (#4102); absent on a child that took none. */
  run_options?: SandboxRunOptionsWire
}

/** workbench_domain.rs `WorkbenchRun`. */
/** GET /api/v1/workbench/runs/{id}/shares/{share_id}: the redacted report. */
export interface SharedRunViewWire {
  run: {
    id: string
    payload_sha256: string
    state: string
    created_at: string
    updated_at: string
    /** The labels of the run's tags. */
    tags?: string[]
    children: Array<{
      analyzer_id: string
      display_name: string
      state: string
      summary: string
    }>
  }
  share: { id: string; expires_at: string }
}

export interface RunShareWire {
  id: string
  created_by: string
  created_at: string
  expires_at: string
  revoked_at: string
  label?: string
  /** Who revoked it, when not the run's owner (dash#557). */
  revoked_by?: string
}

/** GET /api/v1/workbench/runs/{id}/shares/{share_id}/access (owner or admin). */
export interface RunShareAccessWire {
  share_id: string
  views: number
  last_access_at: string
  failed_attempts: number
  locked_at: string
  has_code: boolean
  entries: Array<{
    at: string
    via: string
    user: string
    outcome: string
    client: string
    user_agent: string
  }>
}

export interface WorkbenchRunWire {
  schema_version: number
  id: string
  /** Share links issued for this run (#4102). Present on the owner's reads. */
  shares?: RunShareWire[]
  payload_sha256: string
  payload_kind: string
  /** APIARY#4221: a URL run's target. */
  url?: { url?: string; mode?: string } | null
  owner: string
  recipe_id?: string
  recipe_revision: number
  recipe_name?: string
  recipe_snapshot?: WorkbenchSelectionWire[]
  idempotency_key: string
  /** only_me or team; absent on a run created before privacy existed, which reads as only_me (#4102). */
  visibility?: string
  /** RFC 3339 expiry for the retention sweep; empty keeps the run. */
  expires_at?: string
  state: string
  created_at: string
  updated_at: string
  children: WorkbenchChildWire[]
  /** apiary-dashboard#607: archived runs are out of the owner's run count;
   * absent on runs written before the flag existed (active). */
  archived?: boolean
  archived_at?: string
  archived_by?: string
  /** APIARY#4674: the comparison this run is one side of. */
  comparison?: { id: string; label: string }
  /** APIARY#4697: one record per attempt, oldest first; absent on a run from
   * before they were kept. */
  attempt_log?: RunAttemptWire[]
}

/** run_attempts.rs `Attempt`. An empty text is left out of the answer. */
export type RunAttemptWire = {
  analyzer_id: string
  number: number
  queued_at: string
  started_at?: string
  /** `host`: the host's own time; `observed`: when the backend first saw it. */
  started_source?: string
  finished_at?: string
  finished_source?: string
  /** Absent while the attempt is open. */
  state?: string
  reason?: string
  job?: string
  admission: {
    policy: string
    environment?: string
    observed_at?: string
    /** `fresh`, `stale`, `missing` or `not_applicable`. */
    observation: string
    /** `passed`, `failed`, `unmeasured` or `not_applicable`. */
    isolation: string
    /** `admitted` or `refused`. */
    decision: string
  }
  cleanup: {
    /** `pending`, `passed`, `failed`, `unmeasured`, `not_applicable`; empty
     * while the attempt is open. */
    state: string
    checked_at?: string
    reason?: string
  }
}

/** POST /api/v1/workbench/comparisons and .../preview (APIARY#4674): one
 * sample or address, and exactly two variants of what runs on it. */
export interface RunComparisonBody extends Omit<
  CreateWorkbenchRunBody,
  'analyzers' | 'recipe_id' | 'recipe_revision' | 'recipe_name'
> {
  operation_id: string
  name: string
  variants: Array<{ label: string; analyzers: WorkbenchSelectionWire[] }>
}

/** What a comparison would run, worked out by the backend. */
export interface RunComparisonPreviewWire {
  ok: boolean
  reasons: string[]
  variants: Array<{
    member: string
    label: string
    ok: boolean
    reason: string
    sandbox?: string | null
    guest_seconds?: number
    image?: string
  }>
  differences: RunDifferenceWire[]
  unchanged: Array<{ setting: string; value: string }>
  guest_seconds: number
  guest_text: string
  order_text: string
  /** The sandboxes a comparison cannot use, and why. */
  left_out: Array<{ analyzer_id: string; text: string }>
  quota: { active: number; max: number; runs: number }
}

export interface RunDifferenceWire extends Record<string, unknown> {
  setting: string
  a: string
  b: string
}

/** GET /api/v1/workbench/comparisons/{id}. */
export interface RunComparisonWire {
  id: string
  name: string
  owner: string
  payload_sha256: string
  url?: { url?: string; mode?: string } | null
  created_at: string
  state: string
  state_text: string
  cancelled_at: string
  cancelled_by: string
  cancelable: boolean
  members: Array<{
    member: string
    label: string
    run_id: string
    state: string
    state_text: string
    reason: string
    retryable: boolean
    children: Array<{
      analyzer_id: string
      display_name: string
      state: string
      reason: string
      summary: string
      retryable: boolean
      attempts: number
    }>
    image?: { planned: string; started: string; changed: boolean }
  }>
  differences: RunDifferenceWire[]
  unchanged: Array<{ setting: string; value: string }>
  image_note: string
  compare: { ready: boolean; reason: string }
}

/** What cancelling did to each run. */
export interface RunComparisonCancelWire {
  comparison: RunComparisonWire
  outcome: Array<{
    member: string
    label: string
    cancelled: boolean
    text: string
  }>
}

/** The caller's own runs that count toward the per-owner limit, as the
 * backend counts them (apiary-dashboard#607). */
export interface RunQuotaWire {
  active: number
  max: number
}

/** GET and POST /api/v1/workbench/runs/{id}/tags, DELETE .../tags/{tag_id}
 * (APIARY#4399). `added_by` is empty unless the caller is an administrator. */
export interface RunTagsWire {
  tags: Array<{
    id: string
    label: string
    added_by: string
    added_at: string
  }>
  can_edit: boolean
  max_label: number
}

/** What a note on a run's recording is written on (APIARY#4666): an event by
 * its place in the recorded feed's file order, a screen frame, or a time. */
export type RunNoteAnchor =
  | { kind: 'event'; index: number }
  | { kind: 'frame'; shot: string; at_ms?: number }
  | { kind: 'time'; at_ms: number }

/** GET /api/v1/run-reports/{kind}/{id}/handoff (handoff.rs, APIARY#4700): what
 * the small bundle would hold and leave out. The zip's manifest says the same. */
export type HandoffCategoryWire = {
  category: string
  /** `included`, `omitted` or `review` (left out until somebody decides). */
  state: string
  /** Null for what is never read at all. */
  count: number | null
  reason: string
}

export type HandoffFileWire = {
  path: string
  bytes: number
  sha256: string
  what: string
}

export type RunHandoffWire = {
  schema: string
  profile: string
  revision: number
  /** Names exactly these contents; the download asks for it. */
  plan: string
  run: { kind: string; id: string }
  files: HandoffFileWire[]
  categories: HandoffCategoryWire[]
  integrity: string
}

/** GET, POST /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/notes, PUT and
 * DELETE .../notes/{note_id}. Times are milliseconds after the recording's
 * first event. */
export interface RunNotesWire {
  notes: Array<{
    id: string
    anchor: RunNoteAnchor
    precision: 'event' | 'frame' | 'time'
    at_ms: number
    end_ms?: number
    text: string
    available: boolean
    revision: string
    version: number
    created_by: string
    created_at: string
    history: Array<{ text: string; by: string; at: string }>
  }>
  revision: string | null
  max_chars: number
}

/** The body of a new note. */
export interface NewRunNote {
  anchor: RunNoteAnchor
  revision: string
  text: string
  end_ms?: number
}

/** GET /api/v1/workbench/runs/{id}/family-hints (APIARY#4399): what the
 * analyses of the run's sample name it, worded by the backend. */
export interface FamilyHintsWire {
  hints: Array<{
    kind: 'family' | 'rule'
    name: string
    source: string
    certainty: string
    basis: string
    /** Where to look the family up, an outside page; null for a rule. */
    url: string | null
  }>
  note: string
  unread: string[]
}

/** GET and POST /api/v1/workbench/runs/{id}/explanations/{analyzer_id}
 * (APIARY#4399): the local model's words on one request, as its queue job. */
export interface RequestExplanationWire {
  job: {
    status: string
    model: string
    requested_at: string
    finished_at: string | null
    error: string | null
    queue_ahead?: number | null
    result: {
      explanation: string
      cut_by_token_limit?: boolean
      evidence_cut?: boolean
    } | null
  } | null
  used: number
  limit: number
}

/** POST /api/v1/workbench/runs/archive (apiary-dashboard#607). */
export interface ArchiveRunsWire {
  changed: string[]
  unchanged: string[]
  missing: string[]
  quota: RunQuotaWire | null
}

/** GET /api/v1/workbench/runs?hash&limit -- the calling operator's runs.
 * With `paging=cursor` (apiary-dashboard#554) the answer also carries the
 * full match count and the next page's cursor (null once the list ends); a
 * backend that predates it answers `runs` only. */
export interface WorkbenchRunListWire {
  runs: WorkbenchRunWire[]
  total?: number
  next?: string | null
  /** apiary-dashboard#607: absent on a backend that predates the archive. */
  quota?: RunQuotaWire | null
}

/** GET /api/v1/workbench/runs/{id} and POST
 * /api/v1/workbench/runs/{id}/children/{analyzer_id}/{action}. */
export interface WorkbenchRunEnvelopeWire {
  run: WorkbenchRunWire
}

/** POST /api/v1/workbench/runs (CreateRunBody) and its 200 response. The
 * owner is taken from the forwarded `X-Actor-Username` header, not the body;
 * a body naming another operator is parsed and dropped. */
export interface CreateWorkbenchRunBody {
  payload_sha256: string
  /** APIARY#4221: a URL target instead of payload_sha256, and "open" or "download". */
  target_url?: string
  url_mode?: string
  /** APIARY#4223: the tools collection placed into the guest. */
  tools?: RunToolWire[]
  /** Run-level privacy and retention (#4102). */
  privacy?: RunPrivacyWire
  recipe_id?: string
  recipe_revision?: number
  recipe_name?: string
  analyzers: WorkbenchSelectionWire[]
}

export interface CreateWorkbenchRunWire {
  run: WorkbenchRunWire
  reused: boolean
  /** APIARY#4228: the queue-time share links, each with its code once (or the reason it failed). */
  shares?: Array<{
    share?: RunShareWire
    code?: string | null
    /** The link's token, signed by the backend (apiary-dashboard#578). */
    token?: string
    label?: string
    error?: string
  }>
}

/** POST /api/v1/workbench/shares/open (apiary-dashboard#578): the report, or
 * why not, in the shared page's words. */
export type OpenShareLinkWire =
  | { opened: true; view: SharedRunViewWire }
  | {
      opened: false
      refused:
        | 'malformed'
        | 'signature'
        | 'expired'
        | 'unavailable'
        | 'code'
        | 'locked'
      message: string
      attempts_left?: number
    }

/** run_tools.rs `ToolRef` (APIARY#4223). */
export interface RunToolWire {
  sha256: string
  name: string
  size?: number
  kind?: string
}

/** POST /api/v1/payloads/upload (APIARY#4222). */
export interface PayloadUploadWire {
  payload: {
    sha256: string
    size: number
    name: string
    origin: string
    new: boolean
    classification: PayloadClassificationWire
  }
  email: null | {
    format: string
    subject: string
    from: string
    attachments: Array<{
      sha256?: string
      name: string
      size?: number
      classification?: PayloadClassificationWire
      error?: string
    }>
    urls: string[]
    skipped: string[]
  }
}

/** POST /api/v1/workbench/tools (APIARY#4223). */
export interface ToolUploadWire {
  tool: RunToolWire
  classification: PayloadClassificationWire
}

/** workbench_domain.rs `WorkbenchRecipe`. */
export interface WorkbenchRecipeWire {
  schema_version: number
  id: string
  revision: number
  name: string
  description: string
  owner: string
  scope: string
  created_at: string
  /** Read back from the store: a saved recipe always carries its options. */
  analyzers: Array<WorkbenchSelectionWire & { options: WorkbenchOptionsWire }>
}

/** GET /api/v1/workbench/recipes */
export interface WorkbenchRecipeListWire {
  recipes: WorkbenchRecipeWire[]
}

/** POST /api/v1/workbench/recipes (SaveRecipeBody) and its 200 response.
 * `base_revision` is the optimistic-lock check: a mismatch is a 409. */
export interface SaveWorkbenchRecipeBody {
  id?: string
  name: string
  description?: string
  scope: string
  analyzers: WorkbenchSelectionWire[]
  base_revision?: number
}

export interface SaveWorkbenchRecipeWire {
  recipe: WorkbenchRecipeWire
}

/** gpu_queue.rs `GpuJob`. `started_at`/`finished_at`/`error` are plain
 * strings ("" when unset) and `result` is free JSON -- a drained
 * vault-rag job's `{answer, citations}` -- with no page field. */
export interface GpuJobWire {
  job_id: string
  job_type: string
  ref: string
  model: string
  estimated_vram_mib: number
  status: string
  requested_at: string
  started_at: string
  finished_at: string
  abort_requested: boolean
  error: string
  attempts: number
  result: unknown
}

/** GET /api/v1/gpu-queue */
export type GpuQueueWire = GpuJobWire[]

/** POST /api/v1/gpu-queue/{job_id}/abort. The backend only flags the job;
 * the drainer moves it to `aborted` on its next tick, and setting the flag
 * on a running or finished job is a documented no-op. */
export interface GpuAbortWire {
  ok: true
  job_id: string
  abort_requested: true
}

/** run_report_llm.rs (APIARY#4146): one run report's GPU queue job as the
 * report reads it, the queue document without its payload. `result` is the
 * drainer's (report_llm.py): `{summary, cut_by_token_limit, evidence_cut,
 * seconds, output_tokens, ...}` for a summary, `{rules, rejected, linter,
 * attempts, ...}` for Sigma. */
export interface RunReportLlmJobWire {
  job_id: string
  job_type: string
  ref: string
  model: string
  estimated_vram_mib: number
  status: string
  requested_at: string
  started_at: string | null
  finished_at: string | null
  abort_requested: boolean
  error: string | null
  attempts: number
  result: unknown
  queue_ahead?: number | null
}

/** GET /api/v1/run-reports/{kind}/{id}/llm */
export interface RunReportLlmWire {
  kind: string
  id: string
  summary: RunReportLlmJobWire | null
  sigma: RunReportLlmJobWire | null
}

/** POST /api/v1/run-reports/{kind}/{id}/llm/{task} */
export interface RunReportLlmRequestWire {
  reused: boolean
  job: RunReportLlmJobWire
}

/** ml_health.rs `ModelHealth`: one row per model, its newest retrain. */
export interface ModelHealthWire {
  model: string
  timestamp: string
  accepted: boolean
  reason: string
  anomaly_rate_new: number
  anomaly_rate_previous: number
  train_samples: number
}

/** GET /api/v1/ml-health */
export type MlHealthWire = ModelHealthWire[]

/** GET /api/v1/store/yara?offset&size: raw `_source` rows. */
export interface YaraRunPageWire {
  total: number
  rows: Array<{ _doc_id: string; yara?: YaraDocWire['yara'] }>
}

/** GET /api/v1/store/static-analysis?offset&size: raw `_source` rows. */
export interface StaticAnalysisPageWire {
  total: number
  rows: Array<{ _doc_id: string } & StaticAnalysisDocWire>
}

/** GET /api/v1/store/workbench-runs?offset&size: raw `_source` rows. */
export interface WorkbenchRunPageWire {
  total: number
  rows: Array<{ _doc_id: string } & Partial<WorkbenchRunWire>>
}

/** One payload extracted from a sample (ghidra-worker.py `_child_digest`, APIARY#4338 part C). */
export interface EmbeddedPayloadWire {
  kind: 'pe' | 'elf' | 'zip' | string
  sha256: string
  size?: number
  offset?: number
  source?: string
  depth?: number
  ai_triage?: {
    risk_level?: string
    family_guess?: string
    summary?: string
  } | null
  yara?: string[]
  archive?: {
    entries?: Array<{ name: string; size?: number; encrypted?: boolean }>
    entries_total?: number
  } | null
  children?: EmbeddedPayloadWire[]
}

/** apiary-dashboard#673: /api/v1/workbench/archive-selections, as the backend
 * answers it. The page draws these fields as they are. */
export type ArchiveMemberWire = {
  id: string
  /** Its place in the archive, from 1. */
  number: number
  name: string
  name_clipped: boolean
  size: number
  compressed: number
  sha256: string | null
  kind: string | null
  analyzers: { id: string; name: string; detonates: boolean }[]
  selectable: boolean
  reason: string | null
}

export type ArchiveChosenWire = {
  member: string
  analyzers: string[]
  name: string
  sha256: string
  run_id: string
  error: string
}

/** upload_ledger.rs `Tally`: null age when there is none. */
export type UploadTallyWire = {
  count: number
  oldest_age_seconds: number | null
}

export type UploadCountsWire = {
  pending_receipts: UploadTallyWire
  missing_objects: UploadTallyWire
  unreferenced_objects: UploadTallyWire
  abandoned_temporary_files: UploadTallyWire
  uploads_in_progress: UploadTallyWire
}

/** One upload folder against its receipts (APIARY#4698); not available where
 * the backend cannot list it. */
export type UploadComparisonWire =
  | { available: false }
  | (UploadCountsWire & {
      available: true
      /** False when there were more receipts than one read takes. */
      complete: boolean
      receipts: number
      objects: number
    })

/** GET /api/v1/payloads/upload/reconciliation. */
export type UploadReceiptsWire = {
  samples: UploadComparisonWire
  tools: UploadComparisonWire
}

export type ArchiveSelectionWire = {
  id: string
  parent_sha256: string
  revision: string
  state: string
  state_label: string
  created_at: string
  expires_at: string
  decided_at: string
  chosen: ArchiveChosenWire[]
  max_selected: number
  total: number | null
  omitted: number | null
  changed: boolean
  unavailable: string | null
  members: ArchiveMemberWire[]
}

export type ArchiveSelectionListWire = {
  selections: {
    id: string
    parent_sha256: string
    state: string
    state_label: string
    created_at: string
    expires_at: string
    chosen: number
  }[]
}

export type ArchiveApprovalWire = {
  selection: Pick<
    ArchiveSelectionWire,
    'id' | 'state' | 'state_label' | 'chosen'
  >
  reused: boolean
}

/** What the operator confirmed: the members by id, each with its analyzers. */
export type ArchiveApproval = {
  revision: string
  members: { member: string; analyzers: string[] }[]
}

/** GET /api/v1/payloads/{hash}/derivations (derivations.rs, APIARY#4663):
 * `parents` are the runs that produced the file, `children` the files the runs
 * on it produced. */
export type DerivationDirection = 'parents' | 'children'

export type DerivationRowWire = {
  /** The other end of the link; null for a run that opened a web address. */
  sha256: string | null
  kind: string
  /** The sandbox job, or the sample's hash for CAPE (one result per sample). */
  run: string
  /** The Workbench run; empty when the document names none. */
  run_id: string
  at: string
  analyzer_version: string
  /** The run document the link was read from. */
  evidence: string
  operation: string
  name: string
  path: string
  size: number | null
  pid: number | null
  /** The writing program, where a guest named it instead of a process id. */
  process: string
  /** Who took the checksum: the analysis host from the file, or the guest the
   * sample ran on, which the sample can influence (apiary-sandbox#52). */
  reported_by: 'host' | 'guest'
  /** Children only: the run left a copy of the sample itself. */
  same_as_parent?: boolean
}

export type DerivationsWire = {
  /** Null for a capture without a SHA-256: nothing to match by. */
  sha256: string | null
  direction: DerivationDirection
  rows: DerivationRowWire[]
  next: string | null
  truncated: boolean
}

/** GET /api/v1/payloads/{hash}/pages (document_preview.rs, APIARY#4726):
 * which pages of a PDF file have a picture, and why others have none. */
export interface DocumentPageWire {
  page: number
  state: 'rendered' | 'incomplete' | 'blank' | 'failed' | 'skipped'
  label: string
  /** The words for the picture, or for its place when there is none. */
  text: string
  has_picture: boolean
  width: number | null
  height: number | null
}

export interface DocumentPagesWire {
  state:
    | 'complete'
    | 'partial'
    | 'encrypted'
    | 'failed'
    | 'waiting'
    | 'too_large'
    | 'unsupported'
    | 'unavailable'
  label: string
  note: string
  pages_total: number
  pages: DocumentPageWire[]
  renderer: string | null
  rendered_at: string | null
}

/** GET /api/v1/mail-attachments: every attachment of the stored mail, by whether
 * the payload inventory holds its bytes (APIARY#4716). Only states that occur. */
export interface MailAttachmentsWire {
  mails: number
  /** Below `mails` when only the newest were read. */
  read: number
  unreadable: number
  with_attachments: number
  attachments: number
  /** Attachments beyond what one mail may list. */
  left_out: number
  distinct: number
  states: { state: string; label: string; count: number }[]
  compared: number
  stored: number
  /** Null when nothing could be compared. */
  stored_percent: number | null
  from: string | null
  to: string | null
}

/** One part of an indicator's context: our sightings, the alerts, the runs the
 * reader may see, or the sources' opinions. */
export interface ContextPartWire {
  state: 'found' | 'none' | 'unavailable' | 'not_applicable'
  label: string
  count: number
  last_at: string
  /** An address of this dashboard; empty when there is nothing to open. */
  href: string
}

/** GET /api/v1/context (APIARY#4725), one row per different value asked for. */
export interface ContextRowWire {
  /** The spellings the value was asked in. */
  inputs: string[]
  kind: string
  value: string
  outcome: 'known' | 'no_record' | 'incomplete' | 'not_answered'
  outcome_label: string
  /** The parts are absent from a row that is not answered. */
  sightings?: ContextPartWire & { first_at?: string; sensors?: string[] }
  alerts?: ContextPartWire
  runs?: ContextPartWire
  opinions?: ContextPartWire & {
    sources: {
      source: string
      verdict: string
      summary: string
      looked_up_at: string
    }[]
    relevance: { state: string; label: string } | null
  }
}

export interface IndicatorContextWire {
  checked_at: string
  runs_scope: 'own' | 'all' | 'none'
  rows: ContextRowWire[]
}
