// Every status word the backend writes, through the one shared mapper. The
// words are the producers' own: gpu_queue.py / gpu-queue-drain.py (GPU queue),
// workbench_domain.rs and workbench_orchestrator.rs (workbench runs and
// children), ghidra-worker.py (RevDeck), cape-worker.py (CAPE). A word a
// producer adds must be added here, or it shows as unknown, by design.
import { describe, expect, it } from 'vitest'
import {
  capeState,
  isTerminalRunState,
  revDeckState,
  runState,
} from './runState'

describe('runState: GPU queue words (gpu_queue.py update_status)', () => {
  it.each(['queued', 'running', 'completed', 'failed', 'aborted'])(
    'keeps %s',
    (word) => {
      expect(runState(word)).toBe(word)
    },
  )
  it('does not read the finished word of an older page as anything else', () => {
    expect(runState('completed')).not.toBe('queued')
  })
})

describe('runState: workbench words (workbench_domain.rs, orchestrator)', () => {
  it.each([
    'queued',
    'claimed',
    'running',
    'completed',
    'partial',
    'failed',
    'timed_out',
    'cancelled',
    'skipped',
  ])('keeps %s', (word) => {
    expect(runState(word)).toBe(word)
  })
})

describe('runState: unknown words', () => {
  it.each([
    'done',
    'succeeded',
    'pending',
    'error',
    'max_turns',
    'recovered',
    'some-future-state',
  ])('shows %s as unknown, never as queued', (word) => {
    expect(runState(word)).toBe(`unknown (${word})`)
  })
  it('names an empty word rather than showing a blank state', () => {
    expect(runState('')).toBe('unknown (empty)')
    expect(runState(null)).toBe('unknown (empty)')
    expect(runState(undefined)).toBe('unknown (empty)')
  })
})

describe('revDeckState: ghidra-worker.py _revdeck_chat status', () => {
  it('reads complete as completed and max_turns as partial', () => {
    expect(revDeckState('complete')).toBe('completed')
    expect(revDeckState('max_turns')).toBe('partial')
  })
  it('shows any other word as unknown', () => {
    expect(revDeckState('error')).toBe('unknown (error)')
  })
})

describe('capeState: CAPE task status (cape_status)', () => {
  it('reads reported and completed as completed', () => {
    expect(capeState('reported')).toBe('completed')
    expect(capeState('completed')).toBe('completed')
  })
  it('reads every failed_* status as failed', () => {
    for (const word of [
      'failed_analysis',
      'failed_processing',
      'failed_reporting',
    ])
      expect(capeState(word)).toBe('failed')
  })
  it('shows an unlisted status as unknown, and a missing one as unknown (empty)', () => {
    expect(capeState('recovered')).toBe('unknown (recovered)')
    expect(capeState(null)).toBe('unknown (empty)')
  })
})

describe('isTerminalRunState', () => {
  it('is true for the finished states and false while work is pending or unknown', () => {
    for (const word of [
      'completed',
      'partial',
      'failed',
      'aborted',
      'timed_out',
      'cancelled',
      'skipped',
    ])
      expect(isTerminalRunState(runState(word))).toBe(true)
    for (const word of ['queued', 'claimed', 'running'])
      expect(isTerminalRunState(runState(word))).toBe(false)
    expect(isTerminalRunState(runState('mystery'))).toBe(false)
  })
})
