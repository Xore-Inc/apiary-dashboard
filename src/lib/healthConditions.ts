// What changed between two readings of what is operationally wrong (the
// conditions the backend derives from source health, the shell summary of
// #578): the edge detection behind the operational toasts.
export type Severity = 'warning' | 'danger' | 'success'
export type Condition = {
  key: string
  message: string
  severity: Severity
  to: string
}

/** What changed between two observations. A condition that changes
 * severity (behind → stalled) is news again; one that persists is not. A
 * count that only grows (dead letters) keeps its key and stays quiet. */
export function transitions(
  previous: ReadonlyMap<string, Condition>,
  current: Condition[],
): { raised: Condition[]; cleared: Condition[] } {
  const now = new Map(current.map((c) => [c.key, c]))
  return {
    raised: current.filter((c) => previous.get(c.key)?.severity !== c.severity),
    cleared: [...previous.values()].filter((c) => !now.has(c.key)),
  }
}
