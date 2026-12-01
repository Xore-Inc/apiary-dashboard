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
