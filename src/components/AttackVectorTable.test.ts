// The per-sensor share and the drill-down of the attack-vector rows (dash#525).
import { describe, expect, it } from 'vitest'
import { share, vectorHref } from './AttackVectorTable'

describe('attack-vector rows', () => {
  it('reads 100% only for the whole, never a rounded one', () => {
    expect(share(5, 5)).toBe('100%')
    expect(share(86_690, 86_697)).toBe('>99.9%')
    expect(share(1, 2_000)).toBe('<0.1%')
    expect(share(32, 9_753)).toBe('0.3%')
    expect(share(1, 0)).toBe('—')
  })

  it('drills into the events of the sensors, the value and the range', () => {
    expect(vectorHref('port', '2222', ['cowrie', 'endlessh'], '7d')).toBe(
      '/events?sensor=cowrie,endlessh&port=2222&range=7d',
    )
    expect(vectorHref('proto', 'ssh', ['cowrie'], undefined)).toBe(
      '/events?sensor=cowrie&proto=ssh',
    )
  })
})
