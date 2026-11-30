import type { GpuJob } from '#/data/types'
import { entityHref } from './entities'

/** Where a finished GPU job's result is. A ghidra-triage job patches its triage
 * into the payload's Ghidra analysis (gpu-queue-drain.py `patch_result_triage`),
 * so the result is that payload's Ghidra tab. A vault-rag job keeps its answer on
 * the queue document and has no page of its own. A job that is not `completed`
 * produced no result to open. */
export function gpuJobResultHref(job: Pick<GpuJob, 'jobType' | 'ref' | 'status'>): string | undefined {
  if (job.status !== 'completed') return undefined
  if (job.jobType === 'ghidra-triage') return `${entityHref('payload', job.ref) ?? '/payloads'}/ghidra`
  return undefined
}
