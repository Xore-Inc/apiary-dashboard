import { Banner } from '@astryxdesign/core/Banner'
import { Link } from '@astryxdesign/core/Link'
import { useEffect, useState } from 'react'
import type { SourceHealth } from '#/data/types'
import { formatAbsoluteDateTime, formatNumber } from '#/lib/format'

// Expire even when live refresh is paused. No extra health requests.
const MAX_AGE = 5 * 60_000
type Scan = SourceHealth['workbench']

export function WorkbenchNotice({
  scan,
  failed = false,
}: {
  scan: Scan
  failed?: boolean
}) {
  const {
    observedAt,
    inspected,
    stuckChildren,
    stuckRuns,
    oldestStuckMinutes,
  } = scan
  const coverage = scan.coverage ?? (scan.checked ? 'complete' : 'unavailable')
  const [expired, setExpired] = useState<string>()
  useEffect(() => {
    if (!observedAt) return
    const delay = Date.parse(observedAt) + MAX_AGE - Date.now()
    const timer = setTimeout(() => setExpired(observedAt), Math.max(0, delay))
    return () => clearTimeout(timer)
  }, [observedAt])
  const stale =
    failed || coverage === 'stale' || (observedAt && expired === observedAt)
  const unavailable = coverage === 'unavailable'
  const partial = coverage === 'partial'
  if (!stale && coverage === 'complete' && !stuckChildren) return null
  const title = unavailable
    ? 'Analysis runs could not be checked'
    : stale
      ? 'Analysis check is out of date'
      : partial
        ? 'Analysis check is incomplete'
        : 'Overdue analysis steps'
  const evidence = stuckChildren
    ? `${partial ? 'At least ' : ''}${formatNumber(stuckChildren)} overdue ${stuckChildren === 1 ? 'step' : 'steps'} across ${formatNumber(stuckRuns)} ${stuckRuns === 1 ? 'run' : 'runs'}. Longest delay was ${formatNumber(oldestStuckMinutes)} ${oldestStuckMinutes === 1 ? 'minute' : 'minutes'}.`
    : 'No overdue steps observed. Current status is inconclusive.'
  const description = unavailable
    ? 'No current analysis check is available.'
    : [
        partial && stale ? 'Partial scan.' : '',
        inspected !== undefined
          ? `${formatNumber(inspected)} ${inspected === 1 ? 'run' : 'runs'} inspected.`
          : '',
        observedAt ? `Observed ${formatAbsoluteDateTime(observedAt)}.` : '',
        evidence,
      ]
        .join(' ')
        .trim()
  return (
    <Banner
      status={!stale && !unavailable && stuckChildren ? 'error' : 'warning'}
      title={title}
      description={description}
      endContent={
        <Link href="/payload-workbench/results">Analysis results</Link>
      }
    />
  )
}
