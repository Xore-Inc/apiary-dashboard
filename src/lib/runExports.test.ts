import { describe, expect, it } from 'vitest'
import { capeReportModel } from './runReportModel'
import { classify, capeIocs } from './runIocs'
import { jsonSummary, layoutProcesses, mispEvent, processSvg, stixBundle, textReport } from './runExports'
import type { ExportContext } from './runExports'

const SHA = 'a'.repeat(64)
const raw = {
  score: 8,
  started_at: '2026-11-30T19:31:12+00:00',
  run_options: { requested: { duration_seconds: 90 }, applied: {} },
  config_placeholder: true,
  report: {
    CAPE: { configs: [{ family: 'demo', c2: ['198.51.100.9:443'], mutex: 'm1' }] },
    malstatus: 'Malicious',
    malscore: 8,
    info: { machine: { label: 'win11-cape' }, duration: 100 },
    target: { file: { name: 'sample.dll', type: 'PE32 (DLL) Intel 80386', sha256: SHA, md5: 'b'.repeat(32) } },
    signatures: [{ name: 'injection', severity: 3, description: 'Process injection <x>' }],
    ttps: [{ signature: 'injection', ttps: ['T1055'] }],
    network: {
      domains: [{ domain: 'c2.example.test', ip: '198.51.100.9' }],
      dns: [{ request: 'c2.example.test', type: 'A', first_seen: 1, answers: [] }],
      http: [{ uri: 'http://c2.example.test/beacon', host: 'c2.example.test', method: 'POST', data: 'POST /beacon HTTP/1.1\r\nHost: c2.example.test\r\n\r\n', count: 1, first_seen: 1 }],
      tcp: [{ dst: '198.51.100.9', dport: 443, time: 1 }],
      udp: [],
    },
    behavior: {
      processtree: [{ pid: 10, name: 'sample.dll', parent_id: 0, environ: {}, children: [{ pid: 11, name: 'child.exe', parent_id: 10, environ: {}, children: [] }] }],
      processes: [
        { process_id: 10, process_name: 'sample.dll', calls: [], file_activities: { read_files: [], write_files: [], delete_files: [] }, environ: {} },
        { process_id: 11, process_name: 'child.exe', calls: [{ api: 'connect' }], file_activities: { read_files: [], write_files: ['x'], delete_files: [] }, environ: {} },
      ],
    },
  },
}
const model = capeReportModel(raw, SHA)
let counter = 0
const ctx: ExportContext = { uuid: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`, now: '2026-11-30T19:40:00Z' }

describe('classify', () => {
  it('names the kind of each indicator from its shape', () => {
    expect(classify('203.0.113.7')).toBe('ip')
    expect(classify('https://a.example.test/x')).toBe('url')
    expect(classify('a.example.test')).toBe('domain')
    expect(classify('a'.repeat(64))).toBe('sha256')
    expect(classify('b'.repeat(32))).toBe('md5')
    expect(classify('not an indicator')).toBeNull()
  })
})

describe('capeIocs', () => {
  it('collects hashes, domains, addresses and URLs once each, with their source', () => {
    const iocs = capeIocs(raw.report, SHA)
    const pairs = iocs.map((i) => `${i.kind}:${i.value}`)
    expect(pairs).toContain(`sha256:${SHA}`)
    expect(pairs).toContain(`domain:c2.example.test`)
    expect(pairs).toContain(`url:http://c2.example.test/beacon`)
    expect(pairs.filter((p) => p === 'ip:198.51.100.9')).toHaveLength(1)
    expect(iocs.find((i) => i.value === 'c2.example.test')?.source).toBe('CAPE domains')
  })
})

describe('model additions', () => {
  it('lists the techniques, the configuration and a ticker line', () => {
    expect(model.techniques).toEqual([{ id: 'T1055', name: 'injection', source: 'CAPE: injection' }])
    expect(model.config).toEqual([
      { label: 'demo C2', value: '198.51.100.9:443' },
      { label: 'demo Mutex', value: 'm1' },
    ])
    expect(model.ticker).toBe('Latest notable event: Process injection <x>')
  })
})

describe('exports', () => {
  it('writes a text report with the header, findings, processes, indicators and techniques', () => {
    const text = textReport(model)
    expect(text).toContain('Verdict: Malicious (8.0 / 10)')
    expect(text).toContain('- pid 11 child.exe [malicious]')
    expect(text).toContain('- Domain: c2.example.test (CAPE domains)')
    expect(text).toContain('- T1055 injection (CAPE: injection)')
  })

  it('writes a JSON summary that names its schema and the sample', () => {
    const json = JSON.parse(jsonSummary(model))
    expect(json.schema).toBe('apiary-run-report-summary/1')
    expect(json.sha256).toBe(SHA)
    expect(json.processes.map((p: { pid: number }) => p.pid)).toEqual([10, 11])
    expect(json.configuration[0]).toEqual({ label: 'demo C2', value: '198.51.100.9:443' })
  })

  it('writes a STIX 2.1 bundle: an indicator per IOC, an attack-pattern per technique, and a report that refers to them', () => {
    const bundle = JSON.parse(stixBundle(model, ctx))
    expect(bundle.type).toBe('bundle')
    const indicators = bundle.objects.filter((o: { type: string }) => o.type === 'indicator')
    expect(indicators.every((o: { spec_version: string; pattern_type: string }) => o.spec_version === '2.1' && o.pattern_type === 'stix')).toBe(true)
    expect(indicators.map((o: { pattern: string }) => o.pattern)).toContain("[domain-name:value = 'c2.example.test']")
    expect(indicators.map((o: { pattern: string }) => o.pattern)).toContain(`[file:hashes.'SHA-256' = '${SHA}']`)
    const attacks = bundle.objects.filter((o: { type: string }) => o.type === 'attack-pattern')
    expect(attacks[0].external_references[0]).toEqual({ source_name: 'mitre-attack', external_id: 'T1055' })
    const report = bundle.objects.find((o: { type: string }) => o.type === 'report')
    expect(report.object_refs).toHaveLength(indicators.length + attacks.length)
  })

  it('writes a MISP event with typed attributes and the threat level from the verdict', () => {
    const misp = JSON.parse(mispEvent(model, ctx)).Event
    expect(misp.threat_level_id).toBe('1')
    expect(misp.Attribute.map((a: { type: string }) => a.type)).toEqual(expect.arrayContaining(['domain', 'url', 'ip-dst', 'sha256']))
    expect(misp.Tag).toEqual([{ name: 'mitre-attack-pattern:T1055' }])
  })

  it('lays the process tree out with parents centred over their children, and writes an escaped SVG', () => {
    const laid = layoutProcesses(model.processes)
    const parent = laid.find((l) => l.process.pid === 10)!
    const child = laid.find((l) => l.process.pid === 11)!
    expect(parent.x).toBe(child.x)
    expect(child.y).toBeGreaterThan(parent.y)
    const svg = processSvg(model)
    expect(svg.startsWith('<?xml')).toBe(true)
    expect(svg).toContain('<rect')
    expect(svg).toContain('child.exe')
    expect(svg.match(/<rect /g)).toHaveLength(2)
  })
})

describe('STIX string escaping', () => {
  it('escapes the backslash before the quote so a value cannot end its own literal', () => {
    const bundle = JSON.parse(stixBundle({ ...model, iocs: [{ id: 'x', kind: 'url', value: "http://a.example/x'y\\z", source: 's' }] }, ctx))
    const pattern = bundle.objects.find((o: { type: string }) => o.type === 'indicator').pattern
    expect(pattern).toBe("[url:value = 'http://a.example/x\\'y\\\\z']")
  })
})

describe('STIX hash patterns', () => {
  it('escapes a hash value taken from the report like any other literal', () => {
    const bundle = JSON.parse(stixBundle({ ...model, iocs: [{ id: 'x', kind: 'md5', value: "abc'] OR [x:y = 'z", source: 's' }] }, ctx))
    const pattern = bundle.objects.find((o: { type: string }) => o.type === 'indicator').pattern
    expect(pattern).toBe("[file:hashes.MD5 = 'abc\\'] OR [x:y = \\'z']")
  })
})
