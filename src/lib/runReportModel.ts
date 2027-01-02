// The run report's view model (APIARY #4102, phase 2): the header, the stats,
// the process tree and the notes for one sandbox run, built from CAPE's full
// report or from the Linux sandbox's stored run. Pure: the page only renders it.
//
// Where a sandbox does not produce a thing, the model says so in `notes`
// instead of filling the field with an empty value.

import type { SandboxRecording, SandboxRun } from '#/data/types'
import { idsOf, recordingOf } from '#/data/adapters/evidence'
import { formatBytes, formatDateTime, formatNumber } from '#/lib/format'
import {
  capeProcesses,
  linuxProcesses,
  traceProcesses,
  countProcesses,
  flattenProcesses,
} from '#/lib/runReport'
import type { ReportProcess } from '#/lib/runReport'
import { networkModeLabel } from '#/lib/networkModes'
import { netGwOf } from '#/data/adapters/netgw'
import { capeNetwork, linuxNetwork } from '#/lib/runNetwork'
import type { NetworkView } from '#/lib/runNetwork'
import { findingsMatrix } from '#/lib/runFindings'
import { capeIocs, linuxIocs } from '#/lib/runIocs'
import type { IocRow } from '#/lib/runIocs'
import type { FindingRow } from '#/lib/runFindings'
import { actionRowsOf, controlModeLabel } from '#/lib/runActions'
import type { ActionRow } from '#/lib/runActions'

export type RunVerdict = 'malicious' | 'suspicious' | 'benign' | 'unknown'

export interface RunReportModel {
  /** Which sandbox ran it, from the run's stored route (dash#548): never assumed. */
  kind: 'cape' | 'linux' | 'windows'
  /** The route's name in words, e.g. "Windows sandbox" (for notes and exports). */
  sandbox: string
  /** APIARY#4146: the run's key for the local-LLM jobs and the zip: a sandbox job id, or the CAPE SHA-256. */
  reportKind: 'sandbox' | 'cape'
  reportId: string
  title: string
  /** The sample's file name where the run records one, else its short hash. */
  target: string
  sha: string
  osArch: string
  startedAt: string | null
  durationSeconds: number | null
  verdict: RunVerdict
  verdictLabel: string
  /** The score as the sandbox states it, e.g. "6.0 / 10" or "46 / 100". */
  score: string
  /** Key findings, one line each. */
  findings: string[]
  tags: string[]
  stats: Array<{ label: string; value: number }>
  processes: ReportProcess[]
  processCount: number
  /** Options the run was asked for. */
  requested: Array<{ label: string; value: string }>
  /** Options the host applied, where it reports them. */
  applied: Array<{ label: string; value: string }>
  /** Commands the run executed, for the Actions tab. */
  commands: string[]
  /** APIARY#4370: the analyst and automation actions, in time order, every entry kept. */
  actions: ActionRow[]
  /** APIARY#4370: who drove the guest: the control mode, the automation and its profile. */
  control: Array<{ label: string; value: string }>
  /** APIARY#4370: the automation's own record (the Linux guest's simulated user), every field. */
  automation: Array<{ label: string; value: string }>
  /** What this sandbox does not record, shown where the data would be. */
  notes: string[]
  network: NetworkView
  /** The page's own path, which the process links are built from. */
  basePath: string
  /** Indicators of compromise: addresses, domains, URLs and hashes, with their source. */
  iocs: IocRow[]
  /** ATT&CK techniques the run named, with where each came from. */
  techniques: Array<{ id: string; name: string; source: string }>
  /** Malware configuration the extractor recovered, as label and value rows. Empty when none was extracted. */
  config: Array<{ label: string; value: string }>
  /** The latest notable event, for the header ticker. */
  ticker: string
  /** Key findings: processes, signatures, network threats and MITRE techniques, by class. */
  matrix: FindingRow[]
  /** APIARY#4220: the run's screen recording, when it was started with live video. */
  recording?: RecordingView | null
}

const humanize = (key: string) =>
  key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : ''
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** Key and value rows for a flat options record; empty values are dropped so
 * a row never reads "undefined". */
export function optionRows(
  options: Record<string, unknown>,
): Array<{ label: string; value: string }> {
  const mode =
    typeof options.network_mode === 'string' ? options.network_mode : ''
  return Object.entries(options)
    .filter(([key, value]) => {
      if (value === null || value === undefined || value === '') return false
      // Network options (phase 3): TLS interception is shown when it is on, the exit country only with Tor.
      if (key === 'tls_intercept') return value === true
      if (key === 'tor_exit_country') return mode === 'tor'
      // APIARY#4220: the run id and the recording's expiry ride along for the host; the recording panel shows the expiry.
      if (key === 'run_id' || key === 'recording_expires_at') return false
      return true
    })
    .map(([key, value]) => {
      if (key === 'network_mode')
        return { label: 'Network mode', value: networkModeLabel(String(value)) }
      if (key === 'tls_intercept')
        return { label: 'TLS interception', value: 'On (HTTPS decrypted)' }
      if (key === 'tor_exit_country')
        return {
          label: 'Tor exit country',
          value:
            String(value) === 'any'
              ? 'Any country'
              : String(value).toUpperCase(),
        }
      if (key === 'live_video')
        return {
          label: 'Live video',
          value: value === true ? 'On (streamed and recorded)' : 'Off',
        }
      if (key === 'interactivity' && value === 'live')
        return {
          label: 'Interactivity',
          value: 'Analyst control in the live view',
        }
      return {
        label: humanize(key),
        value: Array.isArray(value) ? value.join(' ') : String(value),
      }
    })
}

/** A profile as the run stored it: an id, or (Windows) the profile itself, by name. */
function profileText(value: unknown): string {
  if (typeof value === 'string')
    return value === 'auto' ? "The payload type's default" : value
  const profile = record(value)
  return (
    text(profile.name) ||
    text(profile.id) ||
    (Object.keys(profile).length ? JSON.stringify(profile) : '')
  )
}

/** APIARY#4370: who drove the guest, from what the run stored. Rows only for what it recorded. */
export function controlRows(input: {
  mode: string
  requested: Record<string, unknown>
  applied: Record<string, unknown> | null
  profile: unknown
}): Array<{ label: string; value: string }> {
  const mode =
    input.mode ||
    text(input.requested.control_mode) ||
    text(input.applied?.control_mode)
  const profile =
    profileText(input.profile) ||
    profileText(input.requested.automation_profile)
  const rows = [
    mode ? { label: 'Who drives', value: controlModeLabel(mode) } : null,
    text(input.applied?.who_drives)
      ? { label: 'Who drove', value: text(input.applied?.who_drives) }
      : null,
    text(input.requested.interactivity)
      ? { label: 'Interactivity', value: text(input.requested.interactivity) }
      : null,
    num(input.requested.idle_fallback_seconds)
      ? {
          label: 'Idle hand-over after',
          value: `${num(input.requested.idle_fallback_seconds)} s`,
        }
      : null,
    num(input.requested.extend_max_seconds)
      ? {
          label: 'Time the analyst could add',
          value: `${num(input.requested.extend_max_seconds)} s`,
        }
      : null,
    profile ? { label: 'Automation profile', value: profile } : null,
    text(input.applied?.automation_profile)
      ? {
          label: 'Automation profile on this sandbox',
          value: text(input.applied?.automation_profile),
        }
      : null,
  ]
  return rows.filter((r): r is { label: string; value: string } => r !== null)
}

/** Every field of a flat record as label and value rows (lists joined, objects as JSON). */
export function recordRows(
  value: unknown,
): Array<{ label: string; value: string }> {
  return Object.entries(record(value)).map(([key, v]) => ({
    label: humanize(key),
    value: Array.isArray(v)
      ? v.length
        ? v
            .map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x)))
            .join(' · ')
        : 'none'
      : typeof v === 'object' && v !== null
        ? JSON.stringify(v)
        : String(v),
  }))
}

function capeVerdict(malstatus: string, score: number): RunVerdict {
  const word = malstatus.toLowerCase()
  if (word.includes('malicious')) return 'malicious'
  if (word.includes('suspicious')) return 'suspicious'
  if (word.includes('clean') || word.includes('benign')) return 'benign'
  if (score >= 7) return 'malicious'
  if (score >= 4) return 'suspicious'
  return score > 0 ? 'benign' : 'unknown'
}

const VERDICT_WORD: Record<RunVerdict, string> = {
  malicious: 'Malicious',
  suspicious: 'Suspicious',
  benign: 'No threats detected',
  unknown: 'Unknown',
}

/** Why a Linux run has no verdict: the exporter's `run_status` says it did not
 * complete (export-result.py writes `failed` for a timeout or a guest that
 * never started). Null for a completed run. A run that never ran the sample
 * must not read "No threats detected" (the backend's PDF makes the same call). */
function incompleteRun(run: SandboxRun): string | null {
  // Older records carry no run_status: read as completed, as before.
  const status = run.diagnostics.run_status as string | undefined
  return status && status !== 'completed'
    ? `The run did not complete (run status ${status}), so it has no verdict.`
    : null
}

function windowsName(machine: string): string {
  const match = /win(\d+)/i.exec(machine)
  return match ? `Windows ${match[1]}` : machine || 'Windows'
}

const WINDOWS_IMAGE_NAME: Record<string, string> = {
  win11: 'Windows 11',
  win10: 'Windows 10',
  server2025: 'Windows Server 2025',
}

/** The run's real route, guest image and OS, from its stored fields (dash#548):
 * `route.name` says which sandbox, `guestImage` which Windows image. */
export function sandboxIdentity(run: SandboxRun): {
  kind: 'linux' | 'windows'
  sandbox: string
  os: string
  title: string
} {
  if (run.route.name === 'windows-kvm') {
    const image = (run.guestImage ?? '').trim()
    const os =
      WINDOWS_IMAGE_NAME[image.toLowerCase()] ??
      (image && image !== 'default' ? `Windows (${image})` : 'Windows')
    return {
      kind: 'windows',
      sandbox: 'Windows sandbox',
      os,
      title:
        os === 'Windows'
          ? 'Windows sandbox run report'
          : `Windows sandbox run report (${os})`,
    }
  }
  return {
    kind: 'linux',
    sandbox: 'Linux sandbox',
    os: 'Linux',
    title: 'Linux sandbox run report',
  }
}

function architecture(fileType: string): string {
  if (/x86-64|x86_64|AMD64/i.test(fileType)) return 'x64'
  if (/Intel 80386/i.test(fileType)) return 'x86 (32-bit)'
  if (/ARM64|aarch64/i.test(fileType)) return 'ARM64'
  if (/ARM/i.test(fileType)) return 'ARM (32-bit)'
  return ''
}

/** CAPE's extracted configuration: each config's fields as label and value rows. */
function capeConfig(
  report: Record<string, unknown>,
): Array<{ label: string; value: string }> {
  const cape = record(report.CAPE)
  return list(cape.configs).flatMap((entry, i) => {
    const config = record(entry)
    const family = text(config.family) || text(config.name) || `config ${i + 1}`
    return Object.entries(config)
      .filter(([key]) => key !== 'family' && key !== 'name')
      .map(([key, value]) => ({
        label: `${family} ${humanize(key)}`,
        value: Array.isArray(value)
          ? value.map(String).join(', ')
          : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value),
      }))
  })
}

/** The most severe signature, else the last important process: the event the header shows. */
function capeTicker(
  signatures: Array<Record<string, unknown>>,
  processes: ReportProcess[],
): string {
  const severe = [...signatures]
    .sort((a, b) => num(b.severity) - num(a.severity))
    .at(0)
  if (severe && num(severe.severity) >= 2)
    return `Latest notable event: ${text(severe.description) || text(severe.name)}`
  const important = flattenProcesses(processes).filter((p) => p.important)
  const last = important.at(-1)
  return last
    ? `Latest notable event: ${last.name} (pid ${last.pid}) ${last.verdict}`
    : 'No notable event was recorded for this run.'
}

/** CAPE's report for one payload (`cape-analysis-v1`, verbatim from `/api/v1/cape/{sha}/raw`). */
export function capeReportModel(
  raw: Record<string, unknown>,
  sha: string,
): RunReportModel {
  const report = record(raw.report)
  const info = record(report.info)
  const machine = record(info.machine)
  const target = record(report.target)
  const file = record(target.file)
  const behavior = record(report.behavior)
  const summary = record(behavior.summary)
  const signatures = list(report.signatures).map((s) => record(s))
  const severe = signatures.filter((s) => num(s.severity) >= 3)
  const score = num(raw.score) || num(report.malscore)
  const malstatus = text(report.malstatus)
  const verdict = capeVerdict(malstatus, score)
  const network = record(report.network)
  const processes = capeProcesses(report)
  const arch = architecture(text(file.type))
  const name = text(file.name) || text(file.sha256) || sha
  const applied = record(record(raw.run_options).applied)
  const requested = record(record(raw.run_options).requested)
  const apiCalls = list(behavior.processes).reduce<number>(
    (total, p) => total + list(record(p).calls).length,
    0,
  )
  const tcp = list(network.tcp).length
  const udp = list(network.udp).length
  const findings = [
    ...severe.slice(0, 5).map((s) => text(s.description) || text(s.name)),
    ...(summary.created_services && list(summary.created_services).length
      ? [`${list(summary.created_services).length} service(s) created`]
      : []),
    ...(list(report.ttps).length
      ? [`${list(report.ttps).length} ATT&CK technique signature(s)`]
      : []),
  ].filter(Boolean)
  const notes = [
    "Parent chain and per-process counters come from CAPE's own process tree and API log.",
    'Browser data (the navigation chain) needs URL mode, which is Phase 6 of the run-options epic.',
  ]
  const noProcesses =
    processes.length === 0 ? ['CAPE recorded no process for this run.'] : []
  // APIARY#4369: the task's Suricata pass over CAPE's capture, beside CAPE's own network signatures.
  const ids =
    raw.ids && typeof raw.ids === 'object' ? idsOf(raw.ids) : undefined
  const networkView = capeNetwork(
    report,
    Date.parse(text(raw.started_at))
      ? Date.parse(text(raw.started_at)) / 1000
      : null,
    sha,
    netGwOf(raw.netgw),
    ids,
    raw.dns_rows,
  )
  const basePath = `/reports/cape/${sha}`
  const matrix = findingsMatrix({
    processes,
    signatures: signatures.map((s) => ({
      name: text(s.name),
      severity: num(s.severity),
      description: text(s.description),
    })),
    threats: networkView.threats,
    techniques: list(report.ttps).flatMap((entry) => {
      const t = record(entry)
      return list(t.ttps).map((id) => ({
        id: text(id),
        name: text(t.signature),
        signature: text(t.signature),
      }))
    }),
    processHref: (process) => `${basePath}/process/${process.pid}`,
    signaturesNote:
      signatures.length === 0 ? 'CAPE raised no signatures for this run.' : '',
    networkNote:
      networkView.threats.length === 0
        ? 'No network signatures or Suricata alerts were raised for this run.'
        : '',
    mitreNote:
      list(report.ttps).length === 0
        ? 'CAPE mapped no techniques for this run.'
        : '',
  })
  return {
    kind: 'cape',
    sandbox: 'CAPE',
    reportKind: 'cape',
    reportId: sha,
    title: 'CAPE run report',
    target: name,
    sha,
    osArch: [windowsName(text(machine.label) || text(machine.platform)), arch]
      .filter(Boolean)
      .join(' · '),
    startedAt: text(raw.started_at) || text(info.started) || null,
    durationSeconds: num(info.duration) || null,
    verdict,
    verdictLabel: VERDICT_WORD[verdict],
    score: `${score.toFixed(1)} / 10`,
    findings,
    tags: [
      text(raw.package) || text(info.package),
      text(machine.label),
      text(raw.route) ? `route ${text(raw.route)}` : '',
    ].filter(Boolean),
    stats: [
      { label: 'Processes', value: countProcesses(processes) },
      { label: 'API calls', value: apiCalls },
      { label: 'Signatures', value: signatures.length },
      { label: 'Network flows', value: tcp + udp },
    ],
    processes,
    processCount: countProcesses(processes),
    requested: optionRows(requested),
    applied: optionRows(applied),
    commands: list(summary.executed_commands)
      .map((c) => text(c))
      .filter(Boolean),
    actions: actionRowsOf(raw.actions),
    control: controlRows({
      mode: text(raw.control_mode),
      requested,
      applied,
      profile: raw.automation_profile,
    }),
    automation: [],
    notes: [...noProcesses, ...notes],
    network: networkView,
    basePath,
    matrix,
    iocs: capeIocs(report, sha),
    techniques: list(report.ttps).flatMap((entry) => {
      const t = record(entry)
      return list(t.ttps).map((id) => ({
        id: text(id),
        name: text(t.signature),
        source: `CAPE: ${text(t.signature)}`,
      }))
    }),
    config: capeConfig(report),
    ticker: capeTicker(signatures, processes),
    recording:
      raw.recording && typeof raw.recording === 'object'
        ? recordingView(recordingOf(raw.recording), 'cape')
        : null,
  }
}

/** The Linux sandbox's stored run (`sandbox-analysis-v1`, through the sandbox adapter). */
export function sandboxReportModel(run: SandboxRun): RunReportModel {
  const incomplete = incompleteRun(run)
  const verdict: RunVerdict = incomplete ? 'unknown' : run.verdict
  const assessmentNote =
    incomplete ??
    (run.risk === null
      ? 'The sandbox supplied no valid risk score on its 0–100 scale. Review the recorded findings.'
      : null)
  // APIARY#4182: the desktop guest records the process tree (strace); older runs only ps.
  const traced = (run.processTree?.length ?? 0) > 0
  const processes = traced
    ? traceProcesses(run.processTree ?? [])
    : linuxProcesses(run.processesAdded, run.hash)
  const requested = run.runOptions ? optionRows(run.runOptions.requested) : []
  const applied = run.runOptions?.applied
    ? optionRows(run.runOptions.applied)
    : []
  const commands =
    run.runOptions?.applied &&
    Array.isArray(run.runOptions.applied.command_line_argv)
      ? [run.runOptions.applied.command_line_argv.map(String).join(' ')]
      : []
  const techniques = run.techniques.map((t) => t.name || t.id)
  const iocs = run.iocsDynamic.length + run.iocsStatic.length
  const kernelVersion =
    /Linux \S+ ([\d.]+[\w.-]*)/.exec(run.logs.kernel)?.[1] ?? ''
  const identity = sandboxIdentity(run)
  const osArch = [
    identity.os,
    identity.kind === 'linux' ? kernelVersion : '',
    architecture(run.fileType),
  ]
    .filter(Boolean)
    .join(' · ')
  const networkView = linuxNetwork(run, run.job, identity.sandbox)
  const basePath = `/reports/sandbox/${run.job}`
  const matrix = findingsMatrix({
    processes,
    signatures: [],
    threats: networkView.threats,
    techniques: run.techniques.map((t) => ({ id: t.id, name: t.name })),
    processHref: (process) => `${basePath}/process/${process.pid}`,
    signaturesNote: `The ${identity.sandbox} produces no signature set, so there are no signature rows.`,
    networkNote:
      networkView.threats.length === 0
        ? (networkView.notes.threats[0] ?? '')
        : '',
    mitreNote:
      run.techniques.length === 0
        ? 'The run recorded no ATT&CK technique.'
        : '',
  })
  return {
    kind: identity.kind,
    sandbox: identity.sandbox,
    reportKind: 'sandbox',
    reportId: run.job,
    title: identity.title,
    target: run.hash.slice(0, 16),
    sha: run.hash,
    osArch,
    startedAt: run.startedAt || null,
    durationSeconds: run.durationSeconds || null,
    verdict,
    verdictLabel: incomplete
      ? 'Run did not complete'
      : verdict === 'unknown'
        ? 'Assessment unavailable'
        : VERDICT_WORD[verdict],
    score: assessmentNote ? 'no score' : `${run.risk} / 100`,
    findings: [
      ...(assessmentNote ? [assessmentNote] : []),
      ...techniques.slice(0, 5),
      ...(iocs > 0 ? [`${iocs} IOC(s) from the run and the static pass`] : []),
    ],
    tags: [run.route.name, run.job].filter(Boolean),
    stats: [
      traced
        ? { label: 'Processes', value: countProcesses(processes) }
        : { label: 'Processes added', value: processes.length },
      ...(identity.kind === 'windows'
        ? [
            { label: 'Files written', value: run.filesWritten?.length ?? 0 },
            {
              label: 'Registry changes',
              value: run.registryChanges?.length ?? 0,
            },
          ]
        : [
            {
              label: 'Syscalls',
              value: run.syscalls.reduce((total, s) => total + s.count, 0),
            },
          ]),
      { label: 'Packets', value: run.packets },
      { label: 'Remote IPs', value: run.network.remoteIps.length },
    ],
    processes,
    processCount: traced ? countProcesses(processes) : processes.length,
    requested,
    applied,
    commands,
    actions: actionRowsOf(run.actions),
    control: controlRows({
      mode: run.controlMode ?? '',
      requested: run.runOptions?.requested ?? {},
      applied: run.runOptions?.applied ?? null,
      profile: run.automationProfile,
    }),
    automation: recordRows(
      run.interaction ?? record(run.runOptions?.applied?.interaction),
    ),
    notes: [
      ...(assessmentNote ? [assessmentNote] : []),
      traced
        ? identity.kind === 'windows'
          ? "The process tree comes from the guest's Sysmon log: every process the run started, under the process that started it. There is no per-process API log in the Windows sandbox."
          : "The process tree comes from the run's system-call trace: every process the run started, under the process that started it. There is no per-process API log on Linux."
        : `The ${identity.sandbox} records no parent chain and no per-process API log: the process list is what the guest's ps shows after the run that was not there before.`,
      ...(identity.kind === 'windows'
        ? [
            run.registryChanges
              ? `Registry: ${run.registryChanges.length} value(s) set or deleted, from the guest's Sysmon log; reads are not recorded.`
              : 'No registry changes were recorded for this run.',
          ]
        : [
            'No registry: the Linux sandbox does not record registry activity.',
          ]),
      `No modules or injections: not recorded by the ${identity.sandbox}.`,
      run.recording
        ? 'Browser data needs URL mode (Phase 6).'
        : 'Browser data needs URL mode (Phase 6). This run was started without live video, so it has no screen recording.',
    ],
    network: networkView,
    basePath,
    matrix,
    iocs: linuxIocs(
      { dynamic: run.iocsDynamic, staticOnly: run.iocsStatic },
      run.hash,
    ),
    techniques: run.techniques.map((t) => ({
      id: t.id,
      name: t.name,
      source: identity.sandbox,
    })),
    config: [],
    ticker: (() => {
      const all = flattenProcesses(processes)
      const last = all.at(-1)
      return last
        ? `Latest notable event: ${last.name} started (pid ${last.pid})`
        : 'No process was recorded for this run.'
    })(),
    recording: run.recording
      ? recordingView(
          run.recording,
          run.route.name === 'windows-kvm'
            ? 'windows-sandbox'
            : 'linux-sandbox',
        )
      : null,
  }
}

/** What the report's player shows for one recording (APIARY#4220). */
export interface RecordingView {
  /** The run-scoped stream, or '' when the recording names no Workbench run. */
  src: string
  summary: string
}

export function recordingView(
  rec: SandboxRecording,
  analyzer: 'windows-sandbox' | 'linux-sandbox' | 'cape',
): RecordingView | null {
  if (!rec.file) return null
  const facts = [
    `${formatNumber(Math.round(rec.seconds))} s at ${rec.fps} frame${rec.fps === 1 ? '' : 's'} per second`,
    formatBytes(rec.bytes),
    rec.truncated ? `cut at the ${formatBytes(rec.maxBytes)} cap` : '',
    rec.expiresAt
      ? `deleted ${formatDateTime(rec.expiresAt)} (the run's auto-delete, else 30 days)`
      : '',
  ].filter(Boolean)
  return {
    src: rec.runId
      ? `/api/run-recording/${encodeURIComponent(rec.runId)}/${analyzer}`
      : '',
    summary: `Recorded by the host from the guest's display. ${facts.join(', ')}.`,
  }
}
