import { describe, expect, it } from 'vitest'
import {
  capeProcesses,
  countProcesses,
  importantOnly,
  linuxProcesses,
  psChanges,
} from './runReport'
import { capeReportModel, optionRows } from './runReportModel'

const PS_HEADER =
  'USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND'
const ps = (pid: number, command: string) =>
  `sandbox      ${pid}  0.0  0.1  1000  200 ?        S    19:27   0:00 ${command}`

describe('psChanges', () => {
  it('lists the processes that appear after the sample and the ones that went away', () => {
    const before = [PS_HEADER, ps(10, 'bash'), ps(11, 'sleep 1')]
    const after = [
      PS_HEADER,
      ps(10, 'bash'),
      ps(12, '/home/sandbox/Downloads/sample --version'),
    ]
    expect(psChanges(before, after)).toEqual({
      added: ['12 /home/sandbox/Downloads/sample --version'],
      removed: ['11 sleep 1'],
    })
  })

  it('counts a reused pid as a change when its command differs', () => {
    expect(psChanges([ps(10, 'bash')], [ps(10, 'sh')])).toEqual({
      added: ['10 sh'],
      removed: ['10 bash'],
    })
  })
})

describe('linuxProcesses', () => {
  it('builds a flat list and marks the process that runs the sample as important', () => {
    const nodes = linuxProcesses(
      ['12 /home/sandbox/Downloads/abc --version', '13 /usr/bin/cron -f'],
      'abc',
    )
    expect(nodes).toHaveLength(2)
    expect(nodes[0]).toMatchObject({
      pid: 12,
      name: 'abc',
      important: true,
      counters: null,
      parentPid: null,
      depth: 0,
    })
    expect(nodes[1]).toMatchObject({ pid: 13, name: 'cron', important: false })
  })
})

const cape = {
  behavior: {
    processtree: [
      {
        pid: 100,
        name: 'rundll32.exe',
        parent_id: 4688,
        module_path: 'C:\\Windows\\rundll32.exe',
        environ: { CommandLine: 'rundll32.exe sample.dll,Run' },
        children: [
          {
            pid: 101,
            name: 'svc.exe',
            parent_id: 100,
            environ: { CommandLine: 'svc.exe' },
            children: [],
          },
        ],
      },
    ],
    processes: [
      {
        process_id: 100,
        process_name: 'rundll32.exe',
        calls: [{ api: 'NtOpenKey' }, { api: 'LdrLoadDll' }],
        file_activities: {
          read_files: ['a'],
          write_files: [],
          delete_files: [],
        },
        environ: { CommandLine: 'rundll32.exe sample.dll,Run' },
      },
      {
        process_id: 101,
        process_name: 'svc.exe',
        calls: [
          { api: 'NtSetValueKey' },
          { api: 'NtCreateFile' },
          { api: 'connect' },
        ],
        file_activities: {
          read_files: [],
          write_files: ['C:\\x.exe'],
          delete_files: [],
        },
        environ: { CommandLine: 'svc.exe' },
      },
      {
        process_id: 200,
        process_name: 'orphan.exe',
        calls: [],
        file_activities: { read_files: [], write_files: [], delete_files: [] },
        environ: {},
        parent_id: 100,
      },
    ],
  },
}

describe('capeProcesses', () => {
  it('keeps the CAPE tree, counts each process, and adds processes missing from the tree at the top', () => {
    const nodes = capeProcesses(cape)
    expect(nodes.map((n) => n.pid)).toEqual([100, 200])
    const [root] = nodes
    expect(root.children[0]).toMatchObject({ pid: 101, parentPid: 100 })
    expect(root.counters).toEqual({
      apiCalls: 2,
      files: 1,
      registry: 1,
      modules: 1,
      network: 0,
    })
    expect(root.children[0].counters).toEqual({
      apiCalls: 3,
      files: 1,
      registry: 1,
      modules: 0,
      network: 1,
    })
    expect(nodes[1].counters).toEqual({
      apiCalls: 0,
      files: 0,
      registry: 0,
      modules: 0,
      network: 0,
    })
  })

  it('marks the root and any process that wrote, changed the registry or used the network as important', () => {
    const nodes = capeProcesses(cape)
    expect(nodes[0].important).toBe(true)
    expect(nodes[0].children[0].important).toBe(true)
    expect(nodes[1].important).toBe(false)
  })

  it('keeps the chain of parents when only important processes are shown', () => {
    const nested = {
      behavior: {
        processtree: [
          {
            pid: 1,
            name: 'root.exe',
            parent_id: 0,
            environ: {},
            children: [
              {
                pid: 2,
                name: 'mid.exe',
                parent_id: 1,
                environ: {},
                children: [
                  {
                    pid: 3,
                    name: 'leaf.exe',
                    parent_id: 2,
                    environ: {},
                    children: [],
                  },
                ],
              },
            ],
          },
        ],
        processes: [
          {
            process_id: 3,
            process_name: 'leaf.exe',
            calls: [{ api: 'NtCreateFile' }],
            file_activities: {
              read_files: [],
              write_files: ['x'],
              delete_files: [],
            },
            environ: {},
          },
        ],
      },
    }
    const shown = importantOnly(capeProcesses(nested))
    expect(countProcesses(shown)).toBe(3)
    expect(shown[0].children[0].children[0].pid).toBe(3)
  })
})

describe('capeReportModel', () => {
  const raw = {
    score: 6,
    started_at: '2026-11-30T19:31:12+00:00',
    run_options: {
      requested: { duration_seconds: 90, command_line: '' },
      applied: { task_timeout_seconds: 90 },
    },
    report: {
      malstatus: 'Suspicious',
      malscore: 6,
      info: { machine: { label: 'win11-cape' }, duration: 268 },
      target: {
        file: {
          name: 'sample.dll',
          type: 'PE32 executable (DLL) (GUI) Intel 80386, for MS Windows',
        },
      },
      signatures: [
        {
          name: 'stealth_network',
          severity: 1,
          description: 'Network activity detected',
        },
        { name: 'injection', severity: 3, description: 'Process injection' },
      ],
      behavior: cape.behavior,
      network: { tcp: [{}, {}], udp: [{}] },
      ttps: [{ ttps: ['T1497'] }],
    },
  }

  it("maps the verdict, score, OS and architecture from CAPE's report", () => {
    const model = capeReportModel(raw, 'abc')
    expect(model.verdict).toBe('suspicious')
    expect(model.verdictLabel).toBe('Suspicious')
    expect(model.score).toBe('6.0 / 10')
    expect(model.osArch).toBe('Windows 11 · x86 (32-bit)')
    expect(model.durationSeconds).toBe(268)
    expect(model.findings).toContain('Process injection')
    expect(model.findings).not.toContain('Network activity detected')
  })

  it('keeps the requested and applied options as rows and drops empty values', () => {
    const model = capeReportModel(raw, 'abc')
    expect(model.requested).toEqual([
      { label: 'Duration seconds', value: '90' },
    ])
    expect(model.applied).toEqual([
      { label: 'Task timeout seconds', value: '90' },
    ])
    expect(optionRows({ a: '', b: null, c: 'x' })).toEqual([
      { label: 'C', value: 'x' },
    ])
  })

  it('shows the network mode by its label, TLS interception only when on, and the Tor exit country only for Tor', () => {
    expect(
      optionRows({
        network_mode: 'guarded',
        tls_intercept: true,
        tor_exit_country: 'any',
      }),
    ).toEqual([
      { label: 'Network mode', value: 'Guarded internet' },
      { label: 'TLS interception', value: 'On (HTTPS decrypted)' },
    ])
    expect(
      optionRows({
        network_mode: 'isolated',
        tls_intercept: false,
        tor_exit_country: 'any',
      }),
    ).toEqual([{ label: 'Network mode', value: 'Isolated' }])
    expect(
      optionRows({
        network_mode: 'tor',
        tls_intercept: false,
        tor_exit_country: 'de',
      }),
    ).toEqual([
      { label: 'Network mode', value: 'Tor' },
      { label: 'Tor exit country', value: 'DE' },
    ])
    expect(
      optionRows({ network_mode: 'tor', tor_exit_country: 'any' })[1],
    ).toEqual({ label: 'Tor exit country', value: 'Any country' })
  })

  it('says what CAPE does not record instead of inventing it', () => {
    const model = capeReportModel(raw, 'abc')
    expect(model.notes.join(' ')).toContain('Browser data')
    expect(model.stats.find((s) => s.label === 'Network flows')?.value).toBe(3)
  })
})

describe('traceProcesses (APIARY#4182)', () => {
  it('nests the desktop guest strace tree by parent and marks the spawned shell', async () => {
    const lib = await import('#/lib/runReport')
    const tree = lib.traceProcesses([
      {
        pid: 100,
        ppid: 0,
        image: '/usr/bin/libreoffice',
        commandLine: 'libreoffice --norestore invoice.odt',
        user: 'rachel',
        integrity: '',
        startedAt: '',
        parentImage: '',
      },
      {
        pid: 101,
        ppid: 100,
        image: '/usr/lib/libreoffice/program/soffice.bin',
        commandLine: 'soffice.bin',
        user: 'rachel',
        integrity: '',
        startedAt: '',
        parentImage: '',
      },
      {
        pid: 103,
        ppid: 101,
        image: '/bin/sh',
        commandLine: '/bin/sh -c curl …',
        user: 'rachel',
        integrity: '',
        startedAt: '',
        parentImage: '',
      },
      {
        pid: 104,
        ppid: 103,
        image: '/usr/bin/curl',
        commandLine: 'curl -s http://x',
        user: 'rachel',
        integrity: '',
        startedAt: '',
        parentImage: '',
      },
    ])
    expect(tree).toHaveLength(1)
    expect(lib.countProcesses(tree)).toBe(4)
    const flat = lib.flattenProcesses(tree)
    expect(flat.map((p) => [p.name, p.depth])).toEqual([
      ['libreoffice', 0],
      ['soffice.bin', 1],
      ['sh', 2],
      ['curl', 3],
    ])
    expect(flat.find((p) => p.name === 'sh')?.verdict).toBe('suspicious')
    expect(flat[0].verdict).toBe('key')
  })
})
