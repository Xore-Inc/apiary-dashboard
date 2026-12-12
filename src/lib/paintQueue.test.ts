// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

type Observed = (
  entries: Array<{ target: Element; isIntersecting: boolean }>,
) => void

let report: Observed = () => {}
class FakeObserver {
  constructor(callback: Observed) {
    report = callback
  }
  observe() {}
  unobserve() {}
}

const box = () => document.body.appendChild(document.createElement('div'))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
  document.body.innerHTML = ''
})

describe('paintQueue', () => {
  it('paints one chart per task, the ones on screen first, and the rest when idle', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('IntersectionObserver', FakeObserver)
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => setTimeout(cb, 50))
    const { schedulePaint } = await import('./paintQueue')
    const order: string[] = []
    const below = box()
    const above = box()
    schedulePaint(below, () => void order.push('below'))
    schedulePaint(above, () => void order.push('above'))
    report([{ target: above, isIntersecting: true }])
    await vi.advanceTimersByTimeAsync(0)
    expect(order).toEqual(['above'])
    await vi.advanceTimersByTimeAsync(100)
    expect(order).toEqual(['above', 'below'])
  })

  it('paints a chart asked twice before its turn once, with the latest paint', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('IntersectionObserver', FakeObserver)
    const { schedulePaint } = await import('./paintQueue')
    const order: string[] = []
    const chart = box()
    schedulePaint(chart, () => void order.push('first'))
    schedulePaint(chart, () => void order.push('second'))
    report([{ target: chart, isIntersecting: true }])
    await vi.advanceTimersByTimeAsync(10)
    expect(order).toEqual(['second'])
  })

  it('does not paint a chart that was cancelled (unmounted)', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('IntersectionObserver', FakeObserver)
    const { schedulePaint } = await import('./paintQueue')
    const paint = vi.fn()
    const chart = box()
    const cancel = schedulePaint(chart, paint)
    cancel()
    report([{ target: chart, isIntersecting: true }])
    await vi.advanceTimersByTimeAsync(2000)
    expect(paint).not.toHaveBeenCalled()
  })
})
