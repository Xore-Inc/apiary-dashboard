// The GPU queue's wire, through the adapter, for every status the drainer
// writes. A finished job must come out finished, never as queued.
import { describe, expect, it } from 'vitest'
import type { GpuJobWire } from '../contracts/evidence'
import { gpuQueue } from './evidence'

const job = (
  status: string,
  overrides: Partial<GpuJobWire> = {},
): GpuJobWire => ({
  job_id: `gj-${status}`,
  job_type: 'ghidra-triage',
  ref: '7'.repeat(64),
  model: 'qwen3:14b',
  estimated_vram_mib: 14_500,
  status,
  requested_at: '2026-11-29T22:10:00Z',
  started_at: '2026-11-29T22:56:00Z',
  finished_at: '2026-11-29T22:56:40Z',
  abort_requested: false,
  error: '',
  attempts: 1,
  result: null,
  ...overrides,
})

describe('gpuQueue status mapping', () => {
  it.each(['queued', 'running', 'completed', 'failed', 'aborted'])(
    'keeps the drainer word %s',
    (word) => {
      expect(gpuQueue([job(word)])[0].status).toBe(word)
    },
  )

  it('shows a finished job as completed, not queued (the reported bug)', () => {
    const [row] = gpuQueue([job('completed')])
    expect(row.status).toBe('completed')
    expect(row.finishedAt).toBe('2026-11-29T22:56:40Z')
  })

  it('shows a word the drainer does not write as unknown with the word, never as queued', () => {
    expect(gpuQueue([job('done')])[0].status).toBe('unknown (done)')
  })

  it('keeps a failed job its reason', () => {
    expect(
      gpuQueue([
        job('failed', { error: 'model produced no usable answer' }),
      ])[0],
    ).toMatchObject({
      status: 'failed',
      error: 'model produced no usable answer',
    })
  })
})
