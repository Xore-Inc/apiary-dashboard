// The run report's exports (APIARY #4102, phase 2, slice 4): the text report,
// the JSON summary, STIX 2.1, MISP JSON, and the process graph as SVG. Pure:
// every function takes the run's model, and the ids and time come in as
// parameters so the output is deterministic under test.

import type { RunReportModel } from '#/lib/runReportModel'
import type { ReportProcess } from '#/lib/runReport'
import { flattenProcesses } from '#/lib/runReport'
import { IOC_LABEL } from '#/lib/runIocs'
import type { IocKind } from '#/lib/runIocs'

export type ExportContext = { uuid: () => string; now: string }

const SUMMARY_SCHEMA = 'apiary-run-report-summary/1'

/** The verdict and the sample, in the words the page uses. */
function header(model: RunReportModel): string[] {
  return [
    model.title,
    '='.repeat(model.title.length),
    `Target: ${model.target}`,
    `SHA-256: ${model.sha}`,
    `OS and arch: ${model.osArch}`,
    `Started: ${model.startedAt ?? 'not recorded'}`,
    `Duration: ${model.durationSeconds === null ? 'not recorded' : `${model.durationSeconds} s`}`,
    `Verdict: ${model.verdictLabel} (${model.score})`,
  ]
}

/** Plain text: the header, the key findings, processes, indicators and techniques. */
export function textReport(model: RunReportModel): string {
  const processes = flattenProcesses(model.processes)
  const lines = [
    ...header(model),
    '',
    'Key findings',
    ...(model.findings.length
      ? model.findings.map((f) => `- ${f}`)
      : ['- none recorded']),
    '',
    `Processes (${processes.length})`,
    ...processes.map((p) =>
      `- pid ${p.pid} ${p.name} [${p.verdict}] ${p.commandLine}`.trimEnd(),
    ),
    '',
    `Indicators (${model.iocs.length})`,
    ...model.iocs.map(
      (i) => `- ${IOC_LABEL[i.kind]}: ${i.value} (${i.source})`,
    ),
    '',
    `ATT&CK techniques (${model.techniques.length})`,
    ...model.techniques.map((t) => `- ${t.id} ${t.name} (${t.source})`),
    '',
    'Malware configuration',
    ...(model.config.length
      ? model.config.map((c) => `- ${c.label}: ${c.value}`)
      : ['- none extracted']),
    '',
  ]
  return lines.join('\n')
}

/** A machine-readable summary of the same record: the schema is named in the file. */
export function jsonSummary(model: RunReportModel): string {
  const summary = {
    schema: SUMMARY_SCHEMA,
    kind: model.kind,
    sandbox: model.sandbox,
    title: model.title,
    sha256: model.sha,
    target: model.target,
    os_and_arch: model.osArch,
    started_at: model.startedAt,
    duration_seconds: model.durationSeconds,
    verdict: model.verdict,
    score: model.score,
    findings: model.findings,
    processes: flattenProcesses(model.processes).map((p) => ({
      pid: p.pid,
      parent_pid: p.parentPid,
      name: p.name,
      command_line: p.commandLine,
      path: p.path,
      verdict: p.verdict,
      counters: p.counters,
    })),
    indicators: model.iocs.map((i) => ({
      type: i.kind,
      value: i.value,
      source: i.source,
    })),
    techniques: model.techniques.map((t) => ({
      id: t.id,
      name: t.name,
      source: t.source,
    })),
    configuration: model.config.map((c) => ({
      label: c.label,
      value: c.value,
    })),
    not_recorded: model.notes,
  }
  return `${JSON.stringify(summary, null, 2)}\n`
}

/** A value inside a STIX string literal: the backslash first, then the quote. */
const stixString = (v: string) => v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

const STIX_PATTERN: Record<IocKind, (value: string) => string> = {
  ip: (v) => `[ipv4-addr:value = '${stixString(v)}']`,
  domain: (v) => `[domain-name:value = '${stixString(v)}']`,
  url: (v) => `[url:value = '${stixString(v)}']`,
  // Hashes come from the report too (CAPE's target.file): escaped like the rest.
  sha256: (v) => `[file:hashes.'SHA-256' = '${stixString(v)}']`,
  md5: (v) => `[file:hashes.MD5 = '${stixString(v)}']`,
  sha1: (v) => `[file:hashes.'SHA-1' = '${stixString(v)}']`,
}

/** A STIX 2.1 bundle: an indicator per IOC, an attack-pattern per technique, and a report that refers to them all. */
export function stixBundle(model: RunReportModel, ctx: ExportContext): string {
  const common = { spec_version: '2.1', created: ctx.now, modified: ctx.now }
  const indicators = model.iocs.map((i) => ({
    type: 'indicator',
    ...common,
    id: `indicator--${ctx.uuid()}`,
    name: `${IOC_LABEL[i.kind]} ${i.value}`,
    description: `Seen in ${i.source} of ${model.title}.`,
    pattern: STIX_PATTERN[i.kind](i.value),
    pattern_type: 'stix',
    valid_from: ctx.now,
    labels: [
      model.verdict === 'malicious'
        ? 'malicious-activity'
        : model.verdict === 'unknown'
          ? 'unknown'
          : 'suspicious-activity',
    ],
  }))
  const attacks = model.techniques.map((t) => ({
    type: 'attack-pattern',
    ...common,
    id: `attack-pattern--${ctx.uuid()}`,
    name: t.name || t.id,
    external_references: [{ source_name: 'mitre-attack', external_id: t.id }],
  }))
  const refs = [...indicators, ...attacks].map((o) => o.id)
  const report = {
    type: 'report',
    ...common,
    id: `report--${ctx.uuid()}`,
    name: model.title,
    published: ctx.now,
    report_types: ['malware'],
    object_refs: refs.length ? refs : [`note--${ctx.uuid()}`],
  }
  const objects = refs.length ? [...indicators, ...attacks, report] : [report]
  return `${JSON.stringify({ type: 'bundle', id: `bundle--${ctx.uuid()}`, objects }, null, 2)}\n`
}

const MISP_TYPE: Record<IocKind, { type: string; category: string }> = {
  ip: { type: 'ip-dst', category: 'Network activity' },
  domain: { type: 'domain', category: 'Network activity' },
  url: { type: 'url', category: 'Network activity' },
  sha256: { type: 'sha256', category: 'Payload delivery' },
  md5: { type: 'md5', category: 'Payload delivery' },
  sha1: { type: 'sha1', category: 'Payload delivery' },
}

/** A MISP event: one attribute per indicator, the techniques as tags, and the sample's verdict as the threat level. */
export function mispEvent(model: RunReportModel, ctx: ExportContext): string {
  const threat =
    model.verdict === 'malicious'
      ? '1'
      : model.verdict === 'suspicious'
        ? '2'
        : model.verdict === 'unknown'
          ? '4'
          : '3'
  const event = {
    Event: {
      uuid: ctx.uuid(),
      info: model.title,
      date: ctx.now.slice(0, 10),
      threat_level_id: threat,
      analysis: '2',
      distribution: '0',
      published: false,
      Attribute: model.iocs.map((i) => ({
        type: MISP_TYPE[i.kind].type,
        category: MISP_TYPE[i.kind].category,
        value: i.value,
        to_ids: model.verdict !== 'unknown',
        comment: `Seen in ${i.source}`,
      })),
      Tag: model.techniques.map((t) => ({
        name: `mitre-attack-pattern:${t.id}`,
      })),
    },
  }
  return `${JSON.stringify(event, null, 2)}\n`
}

/** One process in a tree layout: depth down, leaves spread across. Deterministic. */
export type LaidOut = { process: ReportProcess; x: number; y: number }
export function layoutProcesses(
  roots: ReportProcess[],
  gapX = 150,
  gapY = 90,
): LaidOut[] {
  const out: LaidOut[] = []
  let leaf = 0
  const place = (node: ReportProcess, depth: number): number => {
    if (node.children.length === 0) {
      const x = leaf * gapX
      leaf += 1
      out.push({ process: node, x, y: depth * gapY })
      return x
    }
    const xs = node.children.map((child) => place(child, depth + 1))
    const x = (xs[0] + xs[xs.length - 1]) / 2
    out.push({ process: node, x, y: depth * gapY })
    return x
  }
  roots.forEach((root) => place(root, 0))
  return out
}

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const escapeXml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c)

/** The process graph as a standalone SVG file: boxes with name and pid, lines from parent to child. */
export function processSvg(model: RunReportModel): string {
  const laid = layoutProcesses(model.processes)
  const byKey = new Map(laid.map((l) => [l.process.key, l]))
  const width = Math.max(320, ...laid.map((l) => l.x + 160))
  const height = Math.max(120, ...laid.map((l) => l.y + 70))
  const edges = laid
    .filter((l) => l.process.children.length > 0)
    .flatMap((parent) =>
      parent.process.children.map((child) => {
        const c = byKey.get(child.key)
        return c
          ? `<line x1="${parent.x + 70}" y1="${parent.y + 50}" x2="${c.x + 70}" y2="${c.y}" stroke="#888" />`
          : ''
      }),
    )
  const nodes = laid.map(
    (l) =>
      `<g><rect x="${l.x}" y="${l.y}" width="140" height="50" rx="6" fill="#f4f4f4" stroke="#555" /><text x="${l.x + 8}" y="${l.y + 20}" font-family="monospace" font-size="12">${escapeXml(l.process.name || 'unnamed')}</text><text x="${l.x + 8}" y="${l.y + 38}" font-family="monospace" font-size="11">pid ${l.process.pid} · ${l.process.verdict}</text></g>`,
  )
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<title>${escapeXml(`${model.title}: process graph`)}</title>`,
    ...edges,
    ...nodes,
    '</svg>',
    '',
  ].join('\n')
}
