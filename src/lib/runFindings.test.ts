import { describe, expect, it } from 'vitest'
import { capeProcesses, flattenProcesses } from './runReport'
import { findingsMatrix, classOfSeverity } from './runFindings'

const report = {
  behavior: {
    processtree: [
      {
        pid: 1,
        name: 'sample.exe',
        parent_id: 0,
        environ: {},
        children: [
          {
            pid: 2,
            name: 'writer.exe',
            parent_id: 1,
            environ: {},
            children: [],
          },
          {
            pid: 3,
            name: 'quiet.exe',
            parent_id: 1,
            environ: {},
            children: [],
          },
        ],
      },
    ],
    processes: [
      {
        process_id: 1,
        process_name: 'sample.exe',
        calls: [],
        file_activities: { read_files: [], write_files: [], delete_files: [] },
        environ: {},
      },
      {
        process_id: 2,
        process_name: 'writer.exe',
        calls: [{ api: 'connect' }],
        file_activities: {
          read_files: [],
          write_files: ['x'],
          delete_files: [],
        },
        environ: {},
      },
      {
        process_id: 3,
        process_name: 'quiet.exe',
        calls: [{ api: 'LdrLoadDll' }],
        file_activities: { read_files: [], write_files: [], delete_files: [] },
        environ: {},
      },
    ],
  },
}

describe('process verdicts', () => {
  it('classes the sample as key, a writer with network as malicious, and a module-only process as benign', () => {
    const verdicts = Object.fromEntries(
      flattenProcesses(capeProcesses(report)).map((p) => [p.pid, p.verdict]),
    )
    expect(verdicts).toEqual({ 1: 'key', 2: 'malicious', 3: 'benign' })
  })

  it('calls a process malicious when it both changed something and used the network', () => {
    const withNetwork = structuredClone(report)
    withNetwork.behavior.processes[1].file_activities.write_files = []
    withNetwork.behavior.processes[1].calls = [{ api: 'connect' }]
    const verdicts = Object.fromEntries(
      flattenProcesses(capeProcesses(withNetwork)).map((p) => [
        p.pid,
        p.verdict,
      ]),
    )
    expect(verdicts[2]).toBe('suspicious')
    withNetwork.behavior.processes[1].calls = [
      { api: 'NtSetValueKey' },
      { api: 'connect' },
      { api: 'NtWriteFile' },
    ]
    withNetwork.behavior.processes[1].file_activities.write_files = ['y']
    const again = Object.fromEntries(
      flattenProcesses(capeProcesses(withNetwork)).map((p) => [
        p.pid,
        p.verdict,
      ]),
    )
    expect(again[2]).toBe('malicious')
  })
})

describe('classOfSeverity', () => {
  it('maps CAPE severity to the three classes', () => {
    expect([
      classOfSeverity(3),
      classOfSeverity(2),
      classOfSeverity(1),
    ]).toEqual(['malicious', 'suspicious', 'key'])
  })
})

describe('findingsMatrix', () => {
  it('sorts processes, signatures, threats and techniques into the classes, with the items', () => {
    const processes = capeProcesses(report)
    const matrix = findingsMatrix({
      processes,
      signatures: [
        { name: 'injection', severity: 3, description: 'inject' },
        { name: 'packer', severity: 2, description: 'packed' },
        { name: 'info', severity: 1, description: 'note' },
      ],
      threats: [
        {
          id: 't1',
          signature: 'c2',
          severity: 3,
          description: 'beacon',
          categories: 'network',
        },
      ],
      techniques: [
        { id: 'T1497', name: 'Virtualization', signature: 'packer' },
        { id: 'T1059', name: 'Command' },
      ],
      processHref: (p) => `/reports/cape/abc/process/${p.pid}`,
      signaturesNote: '',
      networkNote: '',
      mitreNote: '',
    })
    const byId = Object.fromEntries(matrix.map((row) => [row.id, row]))
    expect(byId.processes.cells.key.map((i) => i.label)).toEqual([
      'sample.exe (pid 1)',
    ])
    expect(byId.processes.cells.malicious.map((i) => i.label)).toEqual([
      'writer.exe (pid 2)',
    ])
    expect(byId.processes.cells.malicious[0].href).toBe(
      '/reports/cape/abc/process/2',
    )
    expect(byId.signatures.cells.malicious.map((i) => i.label)).toEqual([
      'injection',
    ])
    expect(byId.signatures.cells.suspicious.map((i) => i.label)).toEqual([
      'packer',
    ])
    expect(byId.signatures.cells.key.map((i) => i.label)).toEqual(['info'])
    expect(byId.network.cells.malicious.map((i) => i.label)).toEqual(['c2'])
    expect(byId.mitre.cells.suspicious.map((i) => i.label)).toEqual(['T1497'])
    expect(byId.mitre.cells.key.map((i) => i.label)).toEqual(['T1059'])
  })
})
