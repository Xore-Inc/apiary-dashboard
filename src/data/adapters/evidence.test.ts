// Evidence slice adapters: one realistic wire fixture per endpoint, mapped to
// the page types the payload/analysis pages already render.
import { describe, expect, it } from 'vitest'
import type { AnalyzerId } from '../types'
import type {
  CapeRunWire,
  GhidraRunDetailWire,
  GhidraRunWire,
  GithubAnalysisWire,
  RevDeckRunWire,
  SandboxRunDetailWire,
  SandboxRunWire,
} from '../contracts/evidence'
import {
  analyzerCatalog,
  artifactRows,
  capeRuns,
  capturedPayloads,
  createWorkbenchRunBody,
  ghidraCallGraph,
  ghidraRunPage,
  githubAnalysis,
  githubAnalysisPage,
  goldenImageStatus,
  gpuJobs,
  modelHealths,
  payloadAnalysis,
  absentPayload,
  revDeckRun,
  revDeckRuns,
  sandboxRun,
  workbenchRun,
  yaraRuns,
} from './evidence'
import { runState } from '../runState'

const optionSchema = {
  timeout_min_seconds: 30,
  timeout_max_seconds: 3600,
  queue_age_min_seconds: 60,
  queue_age_max_seconds: 86400,
  retry_limit_max: 3,
}

const inventory = {
  _doc_id: 'inv-1',
  Hash: 'a'.repeat(64),
  Size: 18_432,
  SizeH: '4.50 KiB',
  Mtime: '2026-10-01 09:12:44',
  MtimeUTC: '2026-10-01T09:12:44Z',
  MIME: 'application/x-dosexec',
  Kind: 'PE32',
  KindCode: 'pe32',
  Platform: 'windows',
  AnalysisPath: 'windows-sandbox',
  Dynamic: true,
  Sources: ['cowrie', 'suricata'],
  Copies: 2,
  Preview: 'MZ\x90\x00',
  PreviewTruncated: false,
  GitHubAnalysisURL: 'https://github.test/x/y',
}

const detail = {
  hash: 'b'.repeat(64),
  inventory: null,
  analysis: null,
  yara: [],
  size_bytes: 0,
  hex_preview: [],
}

const staticDoc = {
  Fingerprint: 'fp-1',
  Analysis: {
    Classification: {
      code: 'pe32',
      label: 'Windows PE',
      platform: 'windows',
      category: 'binary',
      analysis_path: 'windows-sandbox',
      dynamic: true,
    },
    Magic: 'Windows PE/DOS executable',
    MIME: 'application/x-dosexec',
    StaticRiskScore: 82,
    StaticRiskLevel: 'high',
    PackedLikely: true,
    Entropy: '7.81',
    Hexdump: '00000000  4d 5a 90 00  |MZ..|',
    Indicators: ['mimikatz', 'CreateRemoteThread'],
    IOCs: [
      '198.51.100.4',
      'cnc.example.test',
      '/tmp/.x',
      'http://cnc.example.test/b',
    ],
    Decoded: [
      {
        kind: 'base64',
        source: 'ASCII[128..196]',
        preview: 'TVqQAAMAAAAEAAAA',
      },
    ],
    SHA256: 'c'.repeat(64),
    MD5: 'd'.repeat(32),
    SHA1: 'e'.repeat(40),
  },
}

const sandboxWire = {
  job: 'sbx-8812',
  sha256: 'f'.repeat(64),
  requested_at: '2026-10-01T09:00:00Z',
  started_at: '2026-10-01T09:00:05Z',
  completed_at: '2026-10-01T09:04:31Z',
  exit_status: 'ok',
  run_status: 'completed',
  duration_seconds: 266,
  risk_score: 78,
  risk_level: 'high',
  platform: 'linux-x86_64',
  changed_files: ['/etc/cron.d/kworker', '/tmp/.x'],
  sockets_before: [],
  sockets_after: ['198.51.100.4:4444'],
  top_syscalls: [
    { name: 'socket', count: 12 },
    { name: 'execve', count: 3 },
  ],
  iocs: ['198.51.100.4', 'cnc.example.test'],
  techniques: [
    { id: 'T1071.001', name: 'Web protocols', evidence: 'HTTP GET to /b' },
  ],
  stdout: 'started\n',
  stderr: '',
} satisfies SandboxRunWire

// The importer nests the payload under the producer's source label, so every
// row the store or a detail endpoint serves carries it under `sandbox`.
const sandboxDetail = { sandbox: sandboxWire } satisfies SandboxRunDetailWire

const ghidraWire = {
  sha256: '1'.repeat(64),
  requested_at: '2026-10-01T10:00:00Z',
  started_at: '2026-10-01T10:00:02Z',
  completed_at: '2026-10-01T10:12:00Z',
  exit_status: 'ok',
  functions: [
    {
      name: 'main',
      address: '0x1400',
      size: 412,
      signature: 'int main(int, char **)',
      callers: [],
      callees: [{ addr: '0x1500', name: 'connect' }],
      decompiled: 'void main() { connect(); }',
    },
    {
      name: 'connect',
      address: '0x1500',
      size: 96,
      callers: [{ addr: '0x1400', name: 'main' }],
      callees: [],
    },
  ],
  imports: [{ name: 'ws2_32.dll', count: 2 }],
  strings: ['cmd.exe', '/c whoami'],
  lief: {
    format: 'PE',
    architecture: 'x86:LE:64',
    entrypoint: '0x1400',
    is_pie: false,
    stripped: true,
    is_dll: false,
    compile_timestamp: '2024-03-01T00:00:00Z',
    section_count: 6,
    libraries: ['ws2_32.dll'],
  },
  capa: {
    capabilities: [
      {
        name: 'create_remote_thread',
        namespace: 'host/process/thread/create',
        matches: 1,
        attck: ['T1055'],
      },
    ],
    attack: [
      {
        id: 'T1055',
        tactic: 'defense-evasion',
        technique: 'Process Injection',
      },
    ],
    mbc: [],
  },
  fuzzy_hashes: {
    ssdeep: '3:AXGBicFlg',
    tlsh: 'T1abc',
    imphash: '0'.repeat(32),
  },
  types: [
    {
      name: 'conn',
      kind: 'class',
      size: 32,
      fields: [{ name: 'fd', type: 'int', offset: 0, size: 4 }],
    },
  ],
  ai_triage: {
    summary: 'C2 beacon',
    model: 'qwen2.5-coder:14b',
    confidence: 'high',
    family_guess: 'Generic Downloader',
    behaviors: ['beacon'],
  },
} satisfies GhidraRunWire

// `ioc_correlation` is written by detail.rs BESIDE the label, not inside it.
const emptyKinds = {
  floss_only: [],
  sandbox_static_only: [],
  confirmed_at_runtime: [],
}
const flossRegion = {
  id: 'floss',
  title: 'Decoded strings (FLOSS)',
  lists: [
    {
      id: 'decoded_strings',
      caption: 'Decoded (1)',
      items: ['AAA'],
      code: true,
    },
  ],
}
const ghidraDetail = {
  ghidra: ghidraWire,
  floss_region: flossRegion,
  ioc_correlation: {
    has_sandbox_run: true,
    has_floss_data: true,
    is_empty: false,
    ips: {
      floss_only: ['198.51.100.4'],
      sandbox_static_only: [],
      confirmed_at_runtime: ['198.51.100.4'],
    },
    domains: emptyKinds,
    urls: emptyKinds,
    unc_paths: emptyKinds,
  },
} satisfies GhidraRunDetailWire

const githubWire = {
  sha256: '2'.repeat(64),
  requested_at: '2026-10-01T11:00:00Z',
  started_at: '2026-10-01T11:00:01Z',
  completed_at: '2026-10-01T11:06:00Z',
  exit_status: 'ok',
  commit: 'a1b2c3d',
  run_url: 'https://github.test/org/repo/actions/runs/99',
  sample_path: 'samples/payload.bin',
  family: 'Generic Downloader',
  verdict: { malicious: 3, suspicious: 1, total: 12, level: 'high' },
  scanners: [
    {
      source: 'clamav',
      ok: true,
      positives: 2,
      total: 1,
      suspicious: false,
      permalink: 'https://scan.test/1',
      error: '',
    },
    {
      source: 'yara',
      ok: true,
      positives: 1,
      total: 1,
      suspicious: true,
      permalink: '',
      error: '',
    },
    {
      source: 'vt',
      ok: false,
      positives: 0,
      total: 0,
      suspicious: false,
      permalink: '',
      error: 'rate limited',
    },
  ],
  yara_auto_rules: ['loader_gen'],
  report_pdf: 'reports/payload.pdf',
  view_url:
    'https://raw.githubusercontent.test/org/repo/main/reports/payload.pdf',
  requested_by: 'xore',
} satisfies GithubAnalysisWire

describe('evidence adapters', () => {
  it('maps GET /payloads, with and without the source census', () => {
    const withAggs = capturedPayloads({
      total: 1,
      rows: [inventory],
      source_buckets: [{ key: 'cowrie', doc_count: 7 }],
    })
    expect(withAggs.payloads[0]).toEqual({
      hash: 'a'.repeat(64),
      sources: ['cowrie', 'suricata'],
      kind: 'PE32',
      platform: 'windows',
      mime: 'application/x-dosexec',
      sizeBytes: 18_432,
      copies: 2,
      dynamic: true,
      preview: 'MZ\x90\x00',
      capturedAt: '2026-10-01T09:12:44Z',
    })
    expect(withAggs.sources).toEqual([
      { id: 'cowrie', label: 'cowrie', count: 7 },
    ])
    // Without ?aggs=sources there are no buckets, so the page has no census.
    expect(capturedPayloads({ total: 1, rows: [inventory] }).sources).toEqual(
      [],
    )
  })

  it('keeps sandbox activity, previous evidence and lookup failures distinct from no run', () => {
    const sandbox = {
      display: 'running · last completed: suspicious, risk 60',
      run_status: 'running',
      tab: 'sandbox?run=run_' + 'a'.repeat(64),
      last_completed: {
        job: 'linux-1',
        run_status: 'completed',
        risk_level: 'suspicious',
        risk_score: 60,
        display: 'suspicious, risk 60',
      },
    }
    for (const value of [
      sandbox,
      { display: 'unavailable', tab: 'sandbox' },
      null,
    ]) {
      expect(
        payloadAnalysis({ ...detail, sandbox: value }, {} as never, 0).sandbox,
      ).toEqual(value ?? undefined)
    }
  })

  it('maps GET /payloads/{hash}, classifying bare IOC strings by shape', () => {
    const analysis = payloadAnalysis(
      { ...detail, hash: 'b'.repeat(64), analysis: staticDoc },
      {} as never,
      82,
    )
    expect(analysis.iocs).toEqual([
      { id: 'ioc-0', kind: 'ip', value: '198.51.100.4' },
      { id: 'ioc-1', kind: 'domain', value: 'cnc.example.test' },
      { id: 'ioc-2', kind: 'path', value: '/tmp/.x' },
      { id: 'ioc-3', kind: 'url', value: 'http://cnc.example.test/b' },
    ])
    expect(analysis.hashes).toEqual({
      md5: 'd'.repeat(32),
      sha1: 'e'.repeat(40),
      sha256: 'c'.repeat(64),
      ssdeep: '',
      tlsh: '',
    })
    expect(analysis.classification).toBe('Windows PE')
    expect(analysis.packingLikelihood).toBe(80)
    expect(analysis.decoded).toEqual([
      { encoding: 'ASCII[128..196]', value: 'TVqQAAMAAAAEAAAA' },
    ])
  })

  it('maps GET /payloads/{hash} for a file not in the store (APIARY#4078)', () => {
    const hash = 'a'.repeat(64)
    const gone = {
      hash,
      inventory: null,
      analysis: null,
      yara: [],
      size_bytes: 0,
      hex_preview: [],
      sample_in_store: false,
      analyses: ['ghidra', 'cape'],
    }
    expect(payloadAnalysis(gone, absentPayload(hash), 0)).toMatchObject({
      sampleInStore: false,
      ghidra: true,
      hashes: { sha256: hash },
    })
    // An older backend sends neither field: the inventory row says whether the file is stored.
    expect(
      payloadAnalysis({ ...detail, inventory, hash }, {} as never, 0),
    ).toMatchObject({ sampleInStore: true, ghidra: false })
    expect(
      payloadAnalysis({ ...detail, hash }, {} as never, 0).sampleInStore,
    ).toBe(false)
  })

  it('knows a file that only a run names from one with analyses', () => {
    const analysed = (analyses?: string[]) =>
      payloadAnalysis({ ...detail, analyses }, {} as never, 0).analysed
    expect([analysed([]), analysed(['ghidra']), analysed()]).toEqual([
      false,
      true,
      true,
    ])
  })

  it('maps GET /payloads/{hash} with no analysis document at all', () => {
    const analysis = payloadAnalysis(
      {
        ...detail,
        hash: 'b'.repeat(64),
        hex_preview: ['00000000  4d 5a  |MZ|'],
      },
      {} as never,
      0,
    )
    expect(analysis).toMatchObject({
      fileType: '',
      packingLikelihood: 5,
      yara: [],
      iocs: [],
      strings: [],
      decoded: [],
      sections: [],
      ghidra: false,
    })
    expect('classification' in analysis).toBe(false)
    // ssdeep/tlsh and sections have no field on this index (gap).
    expect(analysis.hashes.ssdeep).toBe('')
    expect(analysis.preview).toBe('00000000  4d 5a  |MZ|')
  })

  it('maps GET /sandbox/{job} and /store/sandbox-runs, keeping the risk verdict', () => {
    const run = sandboxRun(sandboxDetail)
    expect(
      sandboxRun({ sandbox: { ...sandboxWire, run_status: 'failed' } }),
    ).toMatchObject({ risk: null, verdict: 'unknown' })
    expect(run).toMatchObject({
      job: 'sbx-8812',
      hash: 'f'.repeat(64),
      at: '2026-10-01T09:04:31Z',
      verdict: 'malicious',
      risk: 78,
      durationSeconds: 266,
    })
    expect(run.changedPaths).toEqual(['/etc/cron.d/kworker', '/tmp/.x'])
    expect(run.syscalls).toEqual([
      { id: 'socket', label: 'socket', count: 12 },
      { id: 'execve', label: 'execve', count: 3 },
    ])
    expect(run.route.name).toBe('linux-qemu')
    // logs/exports/network are empty: the worker writes raw text, not these fields.
    expect(run.logs.domainState).toBe('')
    expect(run.exported).toEqual([])
  })

  it("maps the Linux exporter's iocs object and network summary (APIARY#4041)", () => {
    const run = sandboxRun({
      sandbox: {
        ...sandboxWire,
        iocs: {
          remote_ips: ['203.0.113.16'],
          dns_domains: ['tracker.example.test'],
          download_urls: [],
          static_remote_ips: ['198.51.100.114'],
          static_download_urls: ['http://%s:%d/Mozi.a'],
          static_unc_paths: [],
          confirmed_remote_ips: [],
        },
        network_summary: {
          packets: 5000,
          bytes: 2361516,
          protocols: { TCP: 4951, ARP: 11 },
          remote_ips: ['203.0.113.16'],
          attempts: ['connect(5, 192.0.2.1:53) = 0'],
          events: ['IP 192.0.2.2 > 192.0.2.1'],
          dns_queries: ['tracker.example.test'],
          guest_packets: 4999,
          guest_pcap_bytes: 2514148,
          guest_protocols: { TCP: 4950 },
          guest_events: [],
        },
      },
    })
    // Every list is strings: the object itself once reached React and crashed the page.
    expect(run.iocsDynamic).toEqual(['203.0.113.16', 'tracker.example.test'])
    expect(run.iocsStatic).toEqual(['198.51.100.114', 'http://%s:%d/Mozi.a'])
    expect(run.staticIocs).toEqual({
      remoteIps: ['198.51.100.114'],
      uncPaths: [],
      downloadUrls: ['http://%s:%d/Mozi.a'],
      downloadCradles: 0,
    })
    expect(run.packets).toBe(5000)
    expect(run.dns).toEqual(['tracker.example.test'])
    expect(run.network).toMatchObject({
      bytes: 2361516,
      remoteIps: ['203.0.113.16'],
      attempts: ['connect(5, 192.0.2.1:53) = 0'],
      guest: { packets: 4999, pcapBytes: 2514148 },
    })
    expect(run.network.protocols).toEqual([
      { id: 'TCP', label: 'TCP', count: 4951 },
      { id: 'ARP', label: 'ARP', count: 11 },
    ])
  })

  it('reads a Windows sandbox run off the same row type', () => {
    expect(
      sandboxRun({ sandbox: { ...sandboxWire, platform: 'windows-kvm' } }).route
        .name,
    ).toBe('windows-kvm')
    // APIARY#4182: the guest image the runner booted names the guest.
    expect(
      sandboxRun({ sandbox: { ...sandboxWire, guest_image: 'debian-arm64' } })
        .route.vm,
    ).toBe('Debian 13 server (ARM64)')
    expect(
      sandboxRun({ sandbox: { ...sandboxWire, guest_image: 'android14' } })
        .route.snapshot,
    ).toBe('fresh copy of the golden image')
    expect(sandboxRun({ sandbox: { ...sandboxWire } }).route.vm).toBe('')
  })

  it("maps the Windows runner's process tree, files, flows and screenshots (APIARY#4227)", () => {
    const run = sandboxRun({
      sandbox: {
        ...sandboxWire,
        platform: 'Windows',
        guest_image: 'win11',
        process_tree: [
          {
            pid: 4120,
            ppid: 3312,
            image: 'C:\\Users\\s.iverson\\Downloads\\Setup.exe',
            command_line: 'Setup.exe /S',
            user: 'DESKTOP\\s.iverson',
            integrity: 'Medium',
            started_at: '2026-12-01T20:00:05Z',
            parent_image: 'C:\\Windows\\explorer.exe',
          },
        ],
        files_written: [
          {
            path: 'C:\\Users\\s.iverson\\AppData\\Roaming\\x.dat',
            process: 'C:\\x\\Setup.exe',
            at: '2026-12-01T20:00:06Z',
            op: 'create',
          },
        ],
        registry_changes: ['SetValue HKU\\...\\Run\\upd = x.exe (Setup.exe)'],
        network_summary: {
          packets: 40,
          connections: [{ proto: 'tcp', dst: '10.10.10.1:443', packets: 12 }],
          off_bridge_packets: 0,
        },
        screenshots: {
          count: 3,
          file: 'windows-job.screenshots.png',
          frames: [{ index: 0, at: '2026-12-01T20:00:00Z' }],
        },
      },
    })
    expect(run.guestImage).toBe('win11')
    expect(run.processTree?.[0]).toMatchObject({
      pid: 4120,
      ppid: 3312,
      integrity: 'Medium',
      commandLine: 'Setup.exe /S',
    })
    expect(run.filesWritten?.[0].op).toBe('create')
    expect(run.registryChanges).toHaveLength(1)
    expect(run.flows).toEqual([
      { proto: 'tcp', dst: '10.10.10.1:443', packets: 12 },
    ])
    expect(run.offBridgePackets).toBe(0)
    expect(run.screenshots).toMatchObject({
      count: 3,
      file: 'windows-job.screenshots.png',
    })
  })

  it("keeps the Windows guest's live telemetry record whole (APIARY#4370)", () => {
    const telemetry = {
      enabled: true,
      delivered: true,
      port: 'COM1',
      boots: [
        { boot: 1, at: 1, since: 0 },
        { boot: 2, at: 9, since: 40 },
      ],
      crosscheck: {
        export_events: 310,
        matched: 310,
        missing_live: 0,
        pump: { dropped: { noise: 2 } },
      },
    }
    const run = sandboxRun({
      sandbox: {
        ...sandboxWire,
        platform: 'Windows',
        guest_image: 'win11',
        telemetry,
      },
    })
    expect(run.telemetry).toEqual(telemetry)
    expect(sandboxRun(sandboxDetail).telemetry).toBeUndefined()
  })

  it('leaves the Windows-only fields out of a Linux run', () => {
    const run = sandboxRun(sandboxDetail)
    expect(run.processTree).toBeUndefined()
    expect(run.screenshots).toBeUndefined()
  })

  it('maps GET /sandbox/golden-image-status, absent when unconfigured', () => {
    expect(goldenImageStatus({ configured: false })).toBeUndefined()
    expect(
      goldenImageStatus({
        configured: true,
        path: '/var/dockge/sandbox/golden-images/win11-analysis.qcow2',
        built_at: '2026-09-01T00:00:00Z',
        age_days: 42,
        checksum_written: true,
        checksum_verified: false,
        stale_monthly: true,
        stale_iso_eval: false,
        checked_at: '2026-10-12T09:00:00Z',
      }),
    ).toEqual({
      builtAt: '2026-09-01T00:00:00Z',
      ageDays: 42,
      checksumWritten: true,
      checksumVerified: false,
      staleMonthly: true,
      staleIsoEval: false,
      checkedAt: '2026-10-12T09:00:00Z',
    })
  })

  it('reports a missing golden image as the writer wrote it', () => {
    expect(
      goldenImageStatus({
        configured: true,
        error: 'golden image not found',
        path: '/var/dockge/sandbox/golden-images/win11-analysis.qcow2',
      }),
    ).toMatchObject({
      builtAt: '',
      ageDays: 0,
      error: 'golden image not found',
    })
  })

  it('maps GET /ghidra/{sha}, narrowing a free-form type kind to the page three', () => {
    const [analysis] = ghidraRunPage({ total: 1, rows: [ghidraDetail] }).runs
    expect(analysis.run.exitStatus).toBe('ok')
    expect(analysis.functionsTotal).toBe(2)
    expect(analysis.functions[0]).toMatchObject({
      name: 'main',
      calls: 1,
      callers: [],
      callees: [
        {
          name: 'connect',
          address: '0x1500',
          target: analysis.functions[1].id,
        },
      ],
    })
    expect(analysis.lief).toMatchObject({
      format: 'PE',
      architecture: 'x86:LE:64',
      sectionCount: 6,
      libraries: ['ws2_32.dll'],
    })
    expect(analysis.capa[0]).toEqual({
      capability: 'create_remote_thread',
      namespace: 'host/process/thread/create',
      matches: 1,
      attck: 'T1055',
    })
    // The backend's region, as it came: nothing is counted here (#932).
    expect(analysis.floss).toBe(flossRegion)
    expect(analysis.types).toEqual([
      {
        name: 'conn',
        kind: 'typedef',
        size: 32,
        fields: [{ name: 'fd', type: 'int', offset: 0, size: 4 }],
      },
    ])
    // An enum has `values`, not `fields`; the page prints each as `name = value` and must not throw (APIARY#4078).
    // The service stores annotations as an object keyed by address (empty: {}), not a list; the Deep dive threw on .map (APIARY#4078).
    const [noted] = ghidraRunPage({
      total: 1,
      rows: [
        {
          ...ghidraDetail,
          ghidra: {
            ...ghidraWire,
            annotations: {
              revision: 3,
              entries: {
                '0x401000': {
                  display_name: 'main',
                  comment: 'entry',
                  tags: ['crypto'],
                },
              },
            },
          },
        },
      ],
    }).runs
    expect(noted.annotations).toEqual({
      revision: 3,
      entries: [
        {
          address: '0x401000',
          displayName: 'main',
          comment: 'entry',
          tags: ['crypto'],
        },
      ],
    })
    const [mapped] = ghidraRunPage({
      total: 1,
      rows: [
        {
          ...ghidraDetail,
          ghidra: {
            ...ghidraWire,
            globals: [
              {
                addr: '0x8000',
                name: 'Elf32_Ehdr_00008000',
                size: 52,
                type: 'Elf32_Ehdr',
              },
            ],
            memory_map: [
              {
                name: 'segment_1.1',
                start: '0x8000',
                end: '0x80d3',
                size: 212,
                hexdump_preview: { hex: '7f454c46', ascii: '.ELF' },
              },
            ],
          },
        },
      ],
    }).runs
    expect(mapped.globals).toEqual([
      {
        address: '0x8000',
        name: 'Elf32_Ehdr_00008000',
        size: 52,
        type: 'Elf32_Ehdr',
      },
    ])
    expect(mapped.memoryMap).toEqual([
      {
        name: 'segment_1.1',
        start: '0x8000',
        end: '0x80d3',
        size: 212,
        permissions: '',
        hex: '7f454c46',
        ascii: '.ELF',
      },
    ])
    const [empty] = ghidraRunPage({
      total: 1,
      rows: [
        {
          ...ghidraDetail,
          ghidra: { ...ghidraWire, annotations: { revision: 0, entries: {} } },
        },
      ],
    }).runs
    expect(empty.annotations).toEqual({ revision: 0, entries: [] })
    const [withEnum] = ghidraRunPage({
      total: 1,
      rows: [
        {
          ...ghidraDetail,
          ghidra: {
            ...ghidraWire,
            types: [
              {
                name: 'Mode',
                kind: 'enum',
                size: 4,
                values: { READ: 1, WRITE: 2 },
              },
              { name: 'Bare', kind: 'struct', size: 0 },
            ],
          },
        },
      ],
    }).runs
    expect(withEnum.types).toEqual([
      {
        name: 'Mode',
        kind: 'enum',
        size: 4,
        fields: [
          { name: 'READ', type: '1', offset: 0, size: 0 },
          { name: 'WRITE', type: '2', offset: 0, size: 0 },
        ],
      },
      { name: 'Bare', kind: 'struct', size: 0, fields: [] },
    ])
    // cryptoConstants has no algorithm name on the wire.
    expect(analysis.aiTriage.confidence).toBe('high')
  })

  it('maps GET /ghidra-callgraph/{sha} as-is, truncated flag included', () => {
    const wire = {
      nodes: [{ id: '0x1400', label: 'main', kind: 'function' as const }],
      edges: [{ source: '0x1400', target: '0x1500' }],
      truncated: true,
    }
    expect(ghidraCallGraph(wire)).toEqual(wire)
  })

  it('maps a Rev·Deck run as the worker writes it: citations as objects, steps as a count (APIARY#4078)', () => {
    const run = revDeckRun(
      {
        workflow: 'program_triage',
        status: 'complete',
        answer: 'Packed.',
        steps: 4,
        tool_calls: 5,
        citations: {
          valid: [
            {
              kind: 'import',
              raw: '[import:connect]',
              valid: true,
              value: 'connect',
            },
          ],
          invalid: [
            {
              kind: 'function',
              raw: '[function:0x10001000]',
              valid: false,
              value: '0x10001000',
            },
            '[string:0x1]',
          ],
        },
      },
      'a'.repeat(64),
      '2026-11-30T22:55:10+00:00',
    )
    expect(run).toMatchObject({
      steps: [],
      toolCalls: 5,
      citations: {
        valid: ['[import:connect]'],
        invalid: ['[function:0x10001000]', '[string:0x1]'],
      },
      verdict: '1 of 3 citations valid',
    })
  })

  it('maps GET /revdeck and /store/revdeck, taking the subject sha from the row', () => {
    const revdeck: RevDeckRunWire = {
      status: 'complete',
      answer: 'It beaconed.',
      steps: [{ tool: 'decompile', input: 'main', output: '…' }],
      citations: { valid: ['a', 'b'], invalid: ['c'] },
      workflow: 'revdeck-v1',
    }
    const [run] = revDeckRuns({
      total: 1,
      rows: [{ _doc_id: 'rd-1', revdeck, sha256: '9'.repeat(64) }],
    })
    expect(run).toMatchObject({
      sha: '9'.repeat(64),
      status: 'completed',
      verdict: '2 of 3 citations valid',
      summary: 'It beaconed.',
      workflow: 'revdeck-v1',
      transcript: [],
    })
  })

  // APIARY#4173: the transcript, the parsed next steps and the follow-up turns that ran them.
  it('maps a Rev·Deck transcript with tool calls, a cut output and follow-ups', () => {
    const wire: RevDeckRunWire = {
      workflow: 'program_triage',
      status: 'complete',
      answer: '# Verdict\n\n- botnet',
      initial_answer: 'First answer.',
      tool_calls: 3,
      next_steps: [
        {
          tool: 'decompile_function',
          function: '0x10a4c',
          args: {},
          why: 'iptables',
        },
      ],
      transcript: {
        version: 1,
        system_prompt: 'You are…',
        artifact: {
          store: 'ghidra',
          key: 'a'.repeat(64),
          filename: `${'a'.repeat(64)}_revdeck_transcript.json`,
        },
        messages: [
          {
            role: 'user',
            turn: 0,
            at: '2026-12-01T12:00:00Z',
            text: 'Run the triage.',
          },
          {
            role: 'assistant',
            turn: 0,
            at: '2026-12-01T12:00:05Z',
            text: '',
            tool_calls: [
              {
                tool: 'list_strings',
                arguments: '{\n  "min_length": 4\n}',
                result: '{"count": 689',
                result_chars: 9000,
                result_truncated: true,
                result_ref: 'o1',
                status: 'done',
                duration_ms: 1200,
              },
              {
                tool: 'get_xrefs',
                arguments: '{}',
                result: '',
                status: 'not_run',
              },
            ],
          },
          {
            role: 'assistant',
            turn: 0,
            at: '2026-12-01T12:01:00Z',
            text: 'Firmware.',
            final: true,
            next_steps: [
              {
                tool: 'decompile_function',
                function: '0x10a4c',
                why: 'iptables',
              },
            ],
          },
          {
            role: 'user',
            turn: 1,
            text: 'Automatic follow-up 1',
            followup: {
              index: 1,
              kind: 'step',
              step: {
                tool: 'decompile_function',
                function: '0x10a4c',
                why: 'iptables',
              },
              resolved_function: '0x10a4c',
            },
          },
          {
            role: 'assistant',
            turn: 1,
            actor: 'worker',
            text: '',
            tool_calls: [
              {
                tool: 'list_functions',
                arguments: '{"query": "0x10a4c"}',
                result: '{}',
                status: 'done',
                actor: 'worker',
              },
            ],
          },
        ],
      },
      followups: {
        status: 'done',
        budget: { turns: 4, tokens_estimated: 40000, seconds: 1500 },
        used: { turns: 2, tokens_estimated: 5100, seconds: 95 },
        done: [
          {
            index: 1,
            kind: 'step',
            step: {
              tool: 'decompile_function',
              function: '0x10a4c',
              why: 'iptables',
            },
            resolved_function: '0x10a4c',
            status: 'done',
            answer: 'Adds DROP rules.',
            tool_calls: 4,
            seconds: 60,
          },
          {
            index: 2,
            kind: 'synthesis',
            step: { tool: 'synthesis', why: 'verdict' },
            status: 'done',
            answer: '',
          },
        ],
        not_run: [
          { tool: 'list_strings', args: { min_length: 6 }, why: 'URLs' },
        ],
        stop_reason: 'stopped at the turn budget',
      },
    }
    const run = revDeckRun(wire, 'a'.repeat(64))
    expect(run.transcript).toHaveLength(5)
    expect(run.transcript[1].toolCalls?.[0]).toMatchObject({
      tool: 'list_strings',
      status: 'complete',
      outputChars: 9000,
      outputRef: 'o1',
      durationMs: 1200,
    })
    expect(run.transcript[1].toolCalls?.[1]).toMatchObject({
      status: 'pending',
    })
    expect(run.transcript[2]).toMatchObject({
      final: true,
      nextSteps: [
        { tool: 'decompile_function', function: '0x10a4c', why: 'iptables' },
      ],
    })
    expect(run.transcript[3].followup).toEqual({
      index: 1,
      kind: 'step',
      step: {
        tool: 'decompile_function',
        function: '0x10a4c',
        why: 'iptables',
      },
      resolvedFunction: '0x10a4c',
    })
    expect(run.transcript[4]).toMatchObject({ actor: 'worker' })
    expect(run.followups).toMatchObject({
      status: 'done',
      used: { turns: 2, tokens: 5100, seconds: 95 },
      stopReason: 'stopped at the turn budget',
      notRun: [{ tool: 'list_strings', args: { min_length: 6 } }],
    })
    expect(run.followups?.steps[0]).toMatchObject({
      status: 'completed',
      finding: 'Adds DROP rules.',
      resolvedFunction: '0x10a4c',
    })
    expect(run).toMatchObject({
      initialAnswer: 'First answer.',
      systemPrompt: 'You are…',
      artifact: { store: 'ghidra' },
    })
  })

  // #413: the run's time is the row's own (completed, else requested); the nested payload carries none.
  it('takes a RevDeck run time from its row, completed before requested', () => {
    const revdeck: RevDeckRunWire = {
      status: 'complete',
      answer: 'a',
      workflow: 'revdeck-v1',
    }
    const [done, queued] = revDeckRuns({
      total: 2,
      rows: [
        {
          _doc_id: 'rd-1',
          sha256: '9'.repeat(64),
          requested_at: '2026-11-28T10:00:00Z',
          completed_at: '2026-11-28T10:05:00Z',
          revdeck,
        },
        {
          _doc_id: 'rd-2',
          sha256: '8'.repeat(64),
          requested_at: '2026-11-28T11:00:00Z',
          revdeck,
        },
      ],
    })
    expect(done.at).toBe('2026-11-28T10:05:00Z')
    expect(queued.at).toBe('2026-11-28T11:00:00Z')
  })

  it('maps GET /cape and /store/cape, dropping rows the importer gave no summary', () => {
    const doc = {
      sha256: '3'.repeat(64),
      requested_at: '2026-10-01T11:50:00Z',
      started_at: '2026-10-01T11:50:01Z',
      completed_at: '2026-10-01T12:00:00Z',
      exit_status: 'ok',
      cape_status: 'reported',
      score: 9.1,
      task_id: 8812,
      signatures: [
        { name: 'anti_vm', severity: 3, description: 'CPUID check' },
      ],
      report_summary: {
        malscore: 9.1,
        malstatus: 'Malicious',
        total_calls: 412,
        summary_keys: ['behavior', 'network'],
        payloads: ['dump-1'],
        debug_errors: [],
        processes: [
          {
            process_id: 1200,
            process_name: 'powershell.exe',
            parent_id: 812,
            module_path: 'C:\\tmp\\p.exe',
            first_seen: '2026-10-01T11:55:12Z',
            call_count: 14,
          },
        ],
      },
    } satisfies CapeRunWire
    const runs = capeRuns({
      total: 2,
      rows: [{ _doc_id: 'a', cape: doc }, { _doc_id: 'b' }],
    })
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({
      sha: '3'.repeat(64),
      status: 'completed',
      malscore: 9.1,
      malstatus: 'Malicious',
      taskId: 8812,
      capeStatus: 'reported',
      totalCalls: 412,
      sections: ['behavior', 'network'],
      dumps: ['dump-1'],
    })
    expect(runs[0].processes).toEqual([
      { pid: 1200, name: 'powershell.exe', commandLine: 'C:\\tmp\\p.exe' },
    ])
  })

  it('keeps a null task and status for a failed submission instead of printing task 0', () => {
    const failed = {
      sha256: '5'.repeat(64),
      requested_at: '2026-10-01T11:50:00Z',
      started_at: '2026-10-01T11:50:01Z',
      completed_at: '2026-10-01T11:50:02Z',
      exit_status: 'error',
      task_id: null,
      cape_status: null,
      error: 'cape submit refused',
      signatures: [],
    } satisfies CapeRunWire
    const [run] = capeRuns({ total: 1, rows: [{ _doc_id: 'f', cape: failed }] })
    expect(run).toMatchObject({
      sha: '5'.repeat(64),
      status: 'failed',
      taskId: null,
      capeStatus: null,
    })
  })

  it('maps report_summary.package onto the run, and leaves it off when the report has none', () => {
    const base = {
      sha256: '3'.repeat(64),
      requested_at: '2026-10-01T11:50:00Z',
      started_at: '2026-10-01T11:50:01Z',
      completed_at: '2026-10-01T12:00:00Z',
      exit_status: 'ok',
      cape_status: 'reported',
      task_id: 8812,
      signatures: [],
    }
    const [withPackage, withoutPackage] = capeRuns({
      total: 2,
      rows: [
        {
          _doc_id: 'a',
          cape: {
            ...base,
            report_summary: { package: 'dll', malscore: 4 },
          } satisfies CapeRunWire,
        },
        {
          _doc_id: 'b',
          cape: {
            ...base,
            sha256: '4'.repeat(64),
            report_summary: { malscore: 4 },
          } satisfies CapeRunWire,
        },
      ],
    })
    expect(withPackage.package).toBe('dll')
    expect(withoutPackage).not.toHaveProperty('package')
  })

  it('maps GET /github-analysis/{sha}, reading one scanner failure as undetected', () => {
    const run = githubAnalysis(githubWire)
    expect(run.status).toBe('published')
    expect(run).toMatchObject({
      sha: '2'.repeat(64),
      detections: 3,
      engines: 12,
      risk: 'high',
      family: 'Generic Downloader',
      yaraRules: ['loader_gen'],
      repoPath: 'samples/payload.bin',
      requestedBy: 'xore',
      reportPdf: 'reports/payload.pdf',
    })
    expect(run.results).toEqual([
      {
        engine: 'clamav',
        verdict: 'malicious',
        permalink: 'https://scan.test/1',
      },
      { engine: 'yara', verdict: 'suspicious', label: 'Suspicious' },
      { engine: 'vt', verdict: 'undetected' },
    ])
  })

  it('reads a store row, whose only loss is the requester and the view url', () => {
    // `report_pdf` is a writer field the store rows do carry, so a store row
    // still reads as published; only detail.rs adds requested_by/view_url.
    const {
      requested_by: _requestedBy,
      view_url: _viewUrl,
      ...storeRow
    } = githubWire
    const run = githubAnalysis(storeRow)
    expect(run.status).toBe('published')
    expect(run.requestedBy).toBe('unknown')
    expect(run.commit).toEqual({ sha: 'a1b2c3d', url: '' })
  })

  it('reads a row with no rendered report as a dry run', () => {
    expect(githubAnalysis({ ...githubWire, report_pdf: null }).status).toBe(
      'dry_run',
    )
  })

  it('maps GET /artifacts/{kind}/{key}', () => {
    expect(
      artifactRows({
        rows: [
          {
            filename: 'call-graph.svg',
            kind: 'call graph',
            content_type: 'image/svg+xml',
            size_bytes: 2048,
            imported_at: '2026-10-01T10:12:00Z',
          },
        ],
      }),
    ).toEqual([
      {
        filename: 'call-graph.svg',
        kind: 'call graph',
        contentType: 'image/svg+xml',
        sizeBytes: 2048,
        importedAt: '2026-10-01T10:12:00Z',
      },
    ])
  })

  it('maps GET /workbench/analyzers, renaming the wire ids onto the page set', () => {
    const catalog = analyzerCatalog({
      classification: {
        code: 'pe32',
        label: 'Windows PE',
        platform: 'windows',
        category: 'binary',
        analysis_path: 'windows-sandbox',
        dynamic: true,
      },
      analyzers: [
        {
          id: 'deterministic',
          display_name: 'Static',
          description: 'Hashes and rules',
          gpu_consuming: false,
          accepted_kinds: ['PE32'],
          availability: 'configured',
          required_role: 'viewer',
          detonates: false,
          confirmation: 'none',
          externally_publishing: false,
          requires_opt_in: false,
          applicable: true,
          default_options: {
            timeout_seconds: 300,
            max_queue_age_seconds: 3600,
            retry_limit: 0,
          },
          option_schema: optionSchema,
        },
        {
          id: 'windows-sandbox',
          display_name: 'Windows sandbox',
          description: 'Detonates on KVM',
          gpu_consuming: false,
          accepted_kinds: ['PE32'],
          availability: 'unconfigured',
          reason: 'no snapshot',
          required_role: 'admin',
          detonates: true,
          confirmation: 'detonate',
          externally_publishing: false,
          requires_opt_in: false,
          applicable: false,
          reason_unavailable: '',
          default_options: {
            timeout_seconds: 600,
            max_queue_age_seconds: 7200,
            retry_limit: 1,
          },
          option_schema: optionSchema,
        },
      ],
    } as never)
    expect(catalog.classification.category).toBe('executable')
    expect(catalog.analyzers[0]).toMatchObject({
      id: 'static',
      label: 'Static',
      gpu: false,
      availability: 'available',
      requiredRole: 'viewer',
      localOnly: true,
    })
    expect(catalog.analyzers[1]).toMatchObject({
      id: 'sandbox',
      availability: 'unavailable',
      availabilityNote: 'no snapshot',
      requiredRole: 'admin',
      detonates: true,
      confirmation: 'detonate',
      applicable: false,
    })
  })

  it('maps each analyzer default_options and option_schema onto the page shape', () => {
    const catalog = analyzerCatalog({
      classification: {
        code: 'elf',
        label: 'ELF',
        platform: 'linux',
        category: 'binary',
        analysis_path: 'linux-sandbox',
        dynamic: true,
      },
      analyzers: [
        {
          id: 'linux-sandbox',
          display_name: 'Linux sandbox',
          description: 'Detonates on QEMU',
          gpu_consuming: false,
          accepted_kinds: ['ELF'],
          availability: 'configured',
          required_role: 'admin',
          detonates: true,
          confirmation: 'detonate',
          externally_publishing: false,
          requires_opt_in: false,
          applicable: true,
          default_options: {
            timeout_seconds: 600,
            max_queue_age_seconds: 7200,
            retry_limit: 2,
          },
          option_schema: optionSchema,
        },
      ],
    } as never)
    expect(catalog.analyzers[0].defaultOptions).toEqual({
      timeoutSeconds: 600,
      maxQueueAgeSeconds: 7200,
      retryLimit: 2,
    })
    expect(catalog.analyzers[0].optionSchema).toEqual({
      timeoutMinSeconds: 30,
      timeoutMaxSeconds: 3600,
      queueAgeMinSeconds: 60,
      queueAgeMaxSeconds: 86400,
      retryLimitMax: 3,
    })
  })

  it('maps GET /workbench/runs/{id}', () => {
    const child = {
      analyzer_id: 'deterministic',
      display_name: 'Static',
      state: 'completed',
      summary: '12 rules',
      created_at: '2026-10-01T13:00:00Z',
      updated_at: '2026-10-01T13:00:04Z',
      attempts: 1,
      retryable: false,
      cancelable: false,
      options: {
        timeout_seconds: 60,
        max_queue_age_seconds: 60,
        retry_limit: 0,
      },
    }
    const run = workbenchRun({
      id: 'wr-77',
      payload_sha256: '4'.repeat(64),
      payload_kind: 'PE32',
      owner: 'xore',
      recipe_name: 'full sweep',
      visibility: 'team',
      expires_at: '2026-10-08T13:00:00Z',
      state: 'completed',
      created_at: '2026-10-01T13:00:00Z',
      updated_at: '2026-10-01T13:00:04Z',
      children: [
        child,
        {
          ...child,
          analyzer_id: 'ghidra',
          display_name: 'Ghidra',
          state: 'running',
          summary: 'decompiling',
        },
      ],
    } as never)
    expect(run).toMatchObject({
      id: 'wr-77',
      hash: '4'.repeat(64),
      payloadKind: 'PE32',
      owner: 'xore',
      label: 'full sweep',
      state: 'completed',
      visibility: 'team',
      expiresAt: '2026-10-08T13:00:00Z',
    })
    expect(run.children[0].limits).toEqual({
      timeoutSeconds: 60,
      maxQueueAgeSeconds: 60,
      retryLimit: 0,
    })
    const withOptions = workbenchRun({
      id: 'wr-78',
      payload_sha256: '4'.repeat(64),
      payload_kind: 'PE32',
      owner: 'xore',
      state: 'completed',
      created_at: '',
      updated_at: '',
      children: [
        {
          ...child,
          analyzer_id: 'cape',
          run_options: {
            duration_seconds: 90,
            start_location: 'appdata',
            change_extension: false,
            hide_source: false,
            command_line: '',
            browser: 'none',
            auto_confirm_uac: false,
            elevate: false,
            software_set: 'default',
            locale: 'default',
            interactivity: 'automated',
            network_mode: 'guarded',
            tls_intercept: true,
            tor_exit_country: 'any',
          },
        },
      ],
    } as never)
    expect(withOptions.children[0].runOptions).toMatchObject({
      durationSeconds: 90,
      networkMode: 'guarded',
      tlsIntercept: true,
      interactivity: 'automated',
    })
    expect(run.children[0].runOptions).toBeUndefined()
    expect(
      workbenchRun({
        id: 'r',
        payload_sha256: 'a',
        payload_kind: 'x',
        owner: 'o',
        state: 'queued',
        created_at: '',
        updated_at: '',
        children: [],
      } as never),
    ).toMatchObject({ visibility: 'only_me' })
    expect(
      run.children.map((c) => [c.analyzerId, c.label, c.state, c.summary]),
    ).toEqual([
      ['static', 'Static', 'completed', '12 rules'],
      ['ghidra', 'Ghidra', 'running', 'decompiling'],
    ])
  })

  it("keeps each share link's creator and revoker, for the owner's panel (dash#557)", () => {
    const shares = [
      {
        id: 's1',
        created_by: 'apiary-admin',
        created_at: '2026-12-06T10:00:00Z',
        expires_at: '2026-12-13T10:00:00Z',
        revoked_at: '',
      },
      {
        id: 's2',
        created_by: 'xore',
        created_at: '2026-12-06T09:00:00Z',
        expires_at: '2026-12-13T09:00:00Z',
        revoked_at: '2026-12-06T11:00:00Z',
        revoked_by: 'apiary-admin',
      },
    ]
    const run = workbenchRun({
      id: 'wr-79',
      payload_sha256: '4'.repeat(64),
      payload_kind: 'PE32',
      owner: 'xore',
      state: 'completed',
      created_at: '',
      updated_at: '',
      children: [],
      shares,
    } as never)
    expect(run.shares).toEqual([
      {
        id: 's1',
        createdAt: '2026-12-06T10:00:00Z',
        expiresAt: '2026-12-13T10:00:00Z',
        createdBy: 'apiary-admin',
      },
      {
        id: 's2',
        createdAt: '2026-12-06T09:00:00Z',
        expiresAt: '2026-12-13T09:00:00Z',
        revokedAt: '2026-12-06T11:00:00Z',
        createdBy: 'xore',
        revokedBy: 'apiary-admin',
      },
    ])
  })

  it('shows every backend run state as itself, and an unknown one as unknown, never as queued', () => {
    // workbench_domain.rs: the states the backend writes for a run or a child.
    for (const state of [
      'queued',
      'claimed',
      'running',
      'completed',
      'partial',
      'failed',
      'timed_out',
      'cancelled',
      'skipped',
    ])
      expect(runState(state)).toBe(state)
    expect(runState('succeeded')).toBe('unknown (succeeded)')
    expect(runState('some-future-state')).toBe('unknown (some-future-state)')
  })

  it("maps the payload detail's workbench static run onto the analysis, and leaves it out when none ran", () => {
    const base = {
      hash: 'b'.repeat(64),
      inventory: null,
      analysis: null,
      yara: [],
      size_bytes: 0,
      hex_preview: [],
    }
    const card = {
      run_id: 'run_x',
      run_state: 'completed',
      state: 'completed',
      summary: 'risk 85/100 (critical); 83 IOC(s); 2 rule match(es)',
      result_url: '/payload-analysis/x',
      updated_at: '2026-11-28T21:59:04Z',
    }
    const with_ = payloadAnalysis(
      { ...base, workbench_static: card },
      {} as never,
      0,
    )
    expect(with_.workbench).toEqual({
      runId: 'run_x',
      runState: 'completed',
      state: 'completed',
      summary: card.summary,
      resultHref: '/payload-analysis/x',
      createdAt: card.updated_at,
      updatedAt: card.updated_at,
      history: [],
    })
    expect(
      payloadAnalysis({ ...base, workbench_static: null }, {} as never, 0),
    ).not.toHaveProperty('workbench')
    const kept = payloadAnalysis(
      {
        ...base,
        workbench_static: {
          ...card,
          result: {
            size_bytes: 10,
            magic: 'ELF',
            entropy: 6.5,
            packed_likely: false,
            truncated: false,
            iocs: ['203.0.113.7'],
            rules: [],
            yara_matches: [],
            risk_score: 85,
            risk_level: 'critical',
          },
          history: [
            {
              run_id: 'run_old',
              state: 'completed',
              summary: 'risk 5/100 (low)',
              created_at: '2026-11-27T00:00:00Z',
              has_result: false,
            },
          ],
        },
      },
      {} as never,
      0,
    )
    expect(kept.workbench?.deterministic).toEqual({
      sizeBytes: 10,
      magic: 'ELF',
      entropy: 6.5,
      packedLikely: false,
      truncated: false,
      iocs: ['203.0.113.7'],
      rules: [],
      yaraMatches: [],
      riskScore: 85,
      riskLevel: 'critical',
    })
    expect(kept.workbench?.history).toEqual([
      {
        runId: 'run_old',
        state: 'completed',
        summary: 'risk 5/100 (low)',
        createdAt: '2026-11-27T00:00:00Z',
        hasResult: false,
      },
    ])
    expect(payloadAnalysis(base, {} as never, 0)).not.toHaveProperty(
      'workbench',
    )
  })

  it('builds the POST /workbench/runs body, mapping page ids back to wire ids', () => {
    const body = createWorkbenchRunBody(
      '5'.repeat(64),
      ['static', 'sandbox'],
      {
        static: { timeoutSeconds: 120, maxQueueAgeSeconds: 900, retryLimit: 1 },
        sandbox: {
          timeoutSeconds: 600,
          maxQueueAgeSeconds: 3600,
          retryLimit: 0,
        },
      },
      { id: 'rc-1', name: 'full sweep', revision: 3 },
    )
    expect(body.payload_sha256).toBe('5'.repeat(64))
    expect(body.recipe_id).toBe('rc-1')
    expect(body.analyzers).toEqual([
      {
        analyzer_id: 'deterministic',
        options: {
          timeout_seconds: 120,
          max_queue_age_seconds: 900,
          retry_limit: 1,
        },
      },
      {
        analyzer_id: 'linux-sandbox',
        options: {
          timeout_seconds: 600,
          max_queue_age_seconds: 3600,
          retry_limit: 0,
        },
      },
    ])
  })

  // Every analyzer the page can name, with and without options. The wire id is the
  // backend's (workbench_domain.rs ALLOWED_ANALYZERS); `yara` has none of its own
  // (the deterministic analysis runs it), so the dialog never sends it.
  const everyAnalyzer: Array<[AnalyzerId, string]> = [
    ['static', 'deterministic'],
    ['yara', 'yara'],
    ['sandbox', 'linux-sandbox'],
    ['cape', 'cape'],
    ['ghidra', 'ghidra'],
    ['revdeck', 'revdeck'],
    ['github', 'github'],
  ]
  const tuned = { timeoutSeconds: 120, maxQueueAgeSeconds: 900, retryLimit: 2 }

  it.each(everyAnalyzer)(
    '%s with options: sends its wire id and the three numbers',
    (id, wire) => {
      const body = createWorkbenchRunBody('5'.repeat(64), [id], { [id]: tuned })
      expect(body.analyzers).toEqual([
        {
          analyzer_id: wire,
          options: {
            timeout_seconds: 120,
            max_queue_age_seconds: 900,
            retry_limit: 2,
          },
        },
      ])
    },
  )

  it.each(everyAnalyzer)(
    '%s without options: sends its wire id and no options object, so the backend fills its defaults',
    (id, wire) => {
      const body = createWorkbenchRunBody('5'.repeat(64), [id], {})
      expect(body.analyzers).toEqual([{ analyzer_id: wire }])
      expect(body.analyzers[0]).not.toHaveProperty('options')
    },
  )

  it('keeps the options of one analyzer and leaves the other without', () => {
    const body = createWorkbenchRunBody('5'.repeat(64), ['static', 'ghidra'], {
      ghidra: tuned,
    })
    expect(body.analyzers).toEqual([
      { analyzer_id: 'deterministic' },
      {
        analyzer_id: 'ghidra',
        options: {
          timeout_seconds: 120,
          max_queue_age_seconds: 900,
          retry_limit: 2,
        },
      },
    ])
  })

  it('sends the Windows sandbox route when the dialog names it, with options or without', () => {
    const wireRoutes = { sandbox: 'windows-sandbox' } as const
    expect(
      createWorkbenchRunBody(
        '5'.repeat(64),
        ['sandbox'],
        { sandbox: tuned },
        undefined,
        undefined,
        undefined,
        wireRoutes,
      ).analyzers,
    ).toEqual([
      {
        analyzer_id: 'windows-sandbox',
        options: {
          timeout_seconds: 120,
          max_queue_age_seconds: 900,
          retry_limit: 2,
        },
      },
    ])
    expect(
      createWorkbenchRunBody(
        '5'.repeat(64),
        ['sandbox'],
        {},
        undefined,
        undefined,
        undefined,
        wireRoutes,
      ).analyzers,
    ).toEqual([{ analyzer_id: 'windows-sandbox' }])
  })

  it('maps GET /gpu-queue and /ml-health', () => {
    expect(
      gpuJobs([
        {
          job_id: 'gj-1',
          job_type: 'decompile',
          ref: '6'.repeat(64),
          model: 'qwen2.5-coder:14b',
          estimated_vram_mib: 18_000,
          status: 'running',
          requested_at: '2026-10-01T14:00:00Z',
          started_at: '2026-10-01T14:00:02Z',
          finished_at: '',
          abort_requested: false,
          error: '',
          attempts: 1,
          result: null,
        },
      ]),
    ).toEqual([
      {
        id: 'gj-1',
        analyzer: 'workbench',
        hash: '6'.repeat(64),
        file: '6'.repeat(64),
        at: '2026-10-01T14:00:00Z',
        summary: 'decompile · qwen2.5-coder:14b',
        detail: { jobId: 'gj-1', jobType: 'decompile', status: 'running' },
      },
    ])
    expect(
      modelHealths([
        {
          model: 'anomaly',
          timestamp: '2026-10-01T15:00:00Z',
          accepted: true,
          reason: 'stable',
          anomaly_rate_new: 0.031,
          anomaly_rate_previous: 0.028,
          train_samples: 91_204,
        },
      ]),
    ).toEqual([
      {
        model: 'anomaly',
        timestamp: '2026-10-01T15:00:00Z',
        accepted: true,
        reason: 'stable',
        anomalyRateNew: 0.031,
        anomalyRatePrevious: 0.028,
        trainSamples: 91_204,
      },
    ])
  })

  it('maps GET /store/yara, skipping a row the scanner errored on', () => {
    const rows = yaraRuns({
      total: 2,
      rows: [
        {
          _doc_id: 'a',
          yara: {
            sha256: '7'.repeat(64),
            scanned_at: '2026-10-01T16:00:00Z',
            matches: ['loader_gen', 'c2_beacon'],
          },
        },
        {
          _doc_id: 'b',
          yara: { sha256: '8'.repeat(64), matches: [], error: 'scan failed' },
        },
      ],
    })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      analyzer: 'yara',
      hash: '7'.repeat(64),
      file: '777777777777',
      summary: '2 rules matched',
      matches: ['loader_gen', 'c2_beacon'],
    })
    expect(rows[1]).toMatchObject({
      summary: '0 rules matched',
      detail: { error: 'scan failed' },
    })
  })

  it('maps a sandbox detail row carrying the importer doc id', () => {
    const detailWire: SandboxRunDetailWire = {
      ...sandboxDetail,
      _doc_id: 'sbx:8812',
    }
    expect(sandboxRun(detailWire).job).toBe('sbx-8812')
  })
})
describe('githubAnalysisPage on partial store rows', () => {
  it('reads a row with no nested result by the importer sha, and leaves out a row with no sha', () => {
    const rows = githubAnalysisPage({
      total: 3,
      rows: [
        { _doc_id: 'a', file: { hash: { sha256: 'a'.repeat(64) } } },
        { _doc_id: 'b', github_analysis: { exit_status: 'running' } },
        {
          _doc_id: 'c',
          github_analysis: {
            sha256: 'c'.repeat(64),
            exit_status: 'ok',
            completed_at: '2026-12-01T01:30:00Z',
          },
        },
      ],
    })
    expect(rows.map((r) => r.sha)).toEqual(['a'.repeat(64), 'c'.repeat(64)])
    expect(rows[0]).toMatchObject({ results: [], detections: 0, engines: 0 })
  })
})
