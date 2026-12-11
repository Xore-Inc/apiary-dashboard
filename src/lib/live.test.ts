// The edge-triggered toasts over the conditions the backend reports (the
// shell summary, #578), written out as literals: a healthy fleet, an
// incident, its escalation and its recovery.
import { describe, expect, it } from 'vitest'
import { transitions } from './healthConditions'
import type { Condition } from './healthConditions'

const cowrieSilent: Condition = {
  key: 'sensor:cowrie',
  message: 'cowrie stopped reporting',
  severity: 'warning',
  to: '/source-health',
}
const ingestBehind: Condition = {
  key: 'ingest',
  message: 'Ingestion is falling behind',
  severity: 'warning',
  to: '/source-health',
}
const ingestStalled: Condition = {
  key: 'ingest',
  message: 'Ingestion has stalled: no new events are being indexed',
  severity: 'danger',
  to: '/source-health',
}
const mapOf = (conditions: Condition[]) =>
  new Map(conditions.map((c) => [c.key, c]))

describe('operational conditions', () => {
  it('a healthy baseline raises nothing; an incident raises, recovery clears', () => {
    expect(transitions(mapOf([]), [])).toEqual({ raised: [], cleared: [] })

    const during = [cowrieSilent, ingestBehind]
    expect(transitions(mapOf([]), during).raised.map((c) => c.key)).toEqual([
      'sensor:cowrie',
      'ingest',
    ])

    // Behind → stalled is news again; still-stalled is not.
    const stalled = [cowrieSilent, ingestStalled]
    expect(
      transitions(mapOf(during), stalled).raised.map((c) => c.key),
    ).toEqual(['ingest'])
    expect(transitions(mapOf(stalled), stalled).raised).toEqual([])

    expect(
      transitions(mapOf(stalled), [])
        .cleared.map((c) => c.key)
        .sort(),
    ).toEqual(['ingest', 'sensor:cowrie'])
  })
})
