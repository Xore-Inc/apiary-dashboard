import { describe, expect, it } from 'vitest'
import { sandboxRun } from '#/data/adapters/evidence'
import type { SandboxRunWire } from '#/data/contracts/evidence'
import { sandboxReportModel } from './runReportModel'

const wire = {
  job: 'sbx-1',
  sha256: 'f'.repeat(64),
  requested_at: '2026-10-01T09:00:00Z',
  started_at: '2026-10-01T09:00:05Z',
  completed_at: '2026-10-01T09:04:31Z',
  exit_status: 'ok',
  run_status: 'completed',
  duration_seconds: 266,
  risk_score: 0,
  risk_level: 'low',
  platform: 'linux-x86_64',
  changed_files: [],
  sockets_before: [],
  sockets_after: [],
  top_syscalls: [],
  iocs: [],
  techniques: [],
  stdout: '',
  stderr: '',
} satisfies SandboxRunWire

describe('sandboxReportModel verdict', () => {
  it('reads a completed run with a low score as no threats detected', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: wire }))
    expect(model.verdict).toBe('benign')
    expect(model.verdictLabel).toBe('No threats detected')
    expect(model.score).toBe('0 / 100')
  })

  it('never says no threats detected for a run that did not complete', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: { ...wire, run_status: 'failed' } }))
    expect(model.verdict).toBe('unknown')
    expect(model.verdictLabel).toBe('Run did not complete')
    expect(model.score).toBe('no score')
    expect(model.findings[0]).toContain('run status failed')
    expect(model.notes[0]).toContain('no verdict')
  })

  it('treats an unknown run status as not complete', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: { ...wire, run_status: 'timeout' } }))
    expect(model.verdict).toBe('unknown')
    expect(model.findings[0]).toContain('run status timeout')
  })
})

describe('the report names the run\'s real route, image and OS (dash#548)', () => {
  const windows = (image?: string) => sandboxReportModel(sandboxRun({ sandbox: { ...wire, platform: 'Windows', file_type: 'PE32+ executable (GUI) x86-64, for MS Windows', ...(image ? { guest_image: image } : {}) } }))
  const stems = (m: ReturnType<typeof windows>) => JSON.stringify([m.title, m.osArch, m.sandbox, m.notes, m.matrix, m.iocs.map((i) => i.source), m.techniques.map((t) => t.source), m.network.notes])

  it.each([
    ['win11', 'Windows sandbox run report (Windows 11)', 'Windows 11 · x64'],
    ['win10', 'Windows sandbox run report (Windows 10)', 'Windows 10 · x64'],
    ['server2025', 'Windows sandbox run report (Windows Server 2025)', 'Windows Server 2025 · x64'],
  ])('a %s run is a Windows sandbox run', (image, title, osArch) => {
    const model = windows(image)
    expect(model.title).toBe(title)
    expect(model.osArch).toBe(osArch)
    expect(model.kind).toBe('windows')
    expect(model.sandbox).toBe('Windows sandbox')
    expect(stems(model)).not.toContain('Linux')
  })

  it('a Windows run without a recorded image still says Windows', () => {
    const model = windows()
    expect(model.title).toBe('Windows sandbox run report')
    expect(model.osArch).toBe('Windows · x64')
    expect(stems(model)).not.toContain('Linux')
  })

  it('names an image it does not know instead of calling it Linux', () => {
    expect(windows('win12').title).toBe('Windows sandbox run report (Windows (win12))')
  })

  it('a Windows run counts files and registry changes, not syscalls', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: { ...wire, platform: 'Windows', guest_image: 'win11', files_written: [{ path: 'C:\\a' }], registry_changes: ['HKCU\\x', 'HKCU\\y'] } }))
    expect(model.stats.map((s) => s.label)).toEqual(['Processes added', 'Files written', 'Registry changes', 'Packets', 'Remote IPs'])
    expect(model.stats.find((s) => s.label === 'Registry changes')?.value).toBe(2)
    expect(model.notes.join(' ')).toContain('Registry: 2 value(s)')
  })

  it('a Linux run is a Linux sandbox run with its kernel', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: { ...wire, file_type: 'ELF 64-bit LSB executable, x86-64', artifacts: { kernel: 'Linux box 6.8.0-147-generic #1' } } }))
    expect(model.title).toBe('Linux sandbox run report')
    expect(model.kind).toBe('linux')
    expect(model.sandbox).toBe('Linux sandbox')
    expect(model.osArch).toBe('Linux · 6.8.0-147-generic · x64')
    expect(model.notes.join(' ')).toContain('No registry: the Linux sandbox')
    expect(JSON.stringify(model.matrix)).toContain('The Linux sandbox produces no signature set')
  })
})
