import { describe, expect, it } from 'vitest'
import { admissionGate } from './admission'
import type { Holder } from './admission'

const session = (sid: string, limit = 2): Holder => ({
  key: `session:${sid}`,
  limit,
  reason: 'stream-per-session',
})
const address = (ip: string, limit = 3): Holder => ({
  key: `ip:${ip}`,
  limit,
  reason: 'stream-per-ip',
})

describe('admission gate with per-client caps', () => {
  it('sheds one session past its own cap, and leaves other sessions admitted', () => {
    const gate = admissionGate(100)
    const a = [gate.admit([session('a')]), gate.admit([session('a')])]
    expect(a.every((r) => typeof r === 'function')).toBe(true)
    const shed = gate.admit([session('a')])
    expect(shed).toBeInstanceOf(Response)
    expect((shed as Response).status).toBe(503)
    expect((shed as Response).headers.get('retry-after')).toBe('1')
    expect(gate.admit([session('b')])).toBeTypeOf('function')
  })

  it('sheds one address past its cap across sessions', () => {
    const gate = admissionGate(100)
    for (const sid of ['a', 'b', 'c'])
      expect(gate.admit([session(sid), address('198.51.100.7')])).toBeTypeOf(
        'function',
      )
    expect(gate.admit([session('d'), address('198.51.100.7')])).toBeInstanceOf(
      Response,
    )
    expect(gate.admit([session('d'), address('198.51.100.8')])).toBeTypeOf(
      'function',
    )
  })

  it('frees a session slot when its stream releases, once and only once', () => {
    const gate = admissionGate(100)
    const first = gate.admit([session('a')]) as () => void
    gate.admit([session('a')])
    expect(gate.admit([session('a')])).toBeInstanceOf(Response)
    first()
    first()
    expect(gate.held('session:a')).toBe(1)
    expect(gate.admit([session('a')])).toBeTypeOf('function')
  })

  it('still applies the global slot count', () => {
    const gate = admissionGate(2)
    gate.admit()
    gate.admit()
    expect(gate.admit()).toBeInstanceOf(Response)
  })

  it('does not hold a key after every stream on it has released', () => {
    const gate = admissionGate(10)
    const releases = [
      gate.admit([session('z')]),
      gate.admit([session('z')]),
    ] as Array<() => void>
    for (const release of releases) release()
    expect(gate.held('session:z')).toBe(0)
  })
})
