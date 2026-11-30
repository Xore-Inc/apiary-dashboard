import { describe, expect, it } from 'vitest'
import { gpuJobResultHref } from './runLinks'

const sha = 'a'.repeat(64)

describe('gpuJobResultHref', () => {
  it('links a finished ghidra-triage job to its payload Ghidra tab', () => {
    expect(gpuJobResultHref({ jobType: 'ghidra-triage', ref: sha, status: 'completed' })).toBe(`/payloads/${sha}/ghidra`)
  })
  it('has no result for a job that did not finish cleanly', () => {
    for (const status of ['queued', 'running', 'failed', 'aborted'] as const) expect(gpuJobResultHref({ jobType: 'ghidra-triage', ref: sha, status })).toBeUndefined()
  })
  it('has no page for a vault-rag job, whose answer is on the queue document', () => {
    expect(gpuJobResultHref({ jobType: 'vault-rag', ref: 'vault-rag', status: 'completed' })).toBeUndefined()
  })
})
