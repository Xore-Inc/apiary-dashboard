// The small bundle's download (apiary-dashboard#725). It is read here instead
// of followed as a link, so that a refused plan is an answer on the page and
// not a page of its own, and nothing but the bundle is ever saved.
import type { RunReportKind } from '#/data/types'

const FAILED: Record<number, string> = {
  401: 'Your session expired. Sign in again.',
  403: 'Admin role required.',
  404: 'The backend no longer has this run, or no small bundle for it.',
}

/** `changed`: the plan is no longer the run's, and nothing was sent. */
export async function downloadHandoff(
  kind: RunReportKind,
  id: string,
  plan: string,
): Promise<'saved' | 'changed'> {
  const response = await fetch(
    `/api/run-handoff/${encodeURIComponent(kind)}/${encodeURIComponent(id)}?plan=${encodeURIComponent(plan)}`,
    { cache: 'no-store', redirect: 'error' },
  )
  if (response.status === 409) return 'changed'
  if (
    !response.ok ||
    response.headers.get('content-type') !== 'application/zip'
  )
    throw new Error(FAILED[response.status] ?? 'The bundle could not be built.')
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = `${kind}-${id}-handoff.zip`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'saved'
}
