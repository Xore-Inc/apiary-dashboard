import { describe, expect, it, vi } from 'vitest'
import { RECHECK_INTERVAL_MS } from './sessionRecheck'
import { WATCH_INTERVAL_MS, sameAccess, watchSession } from './sessionWatch'

/** Timers a test drives by hand. */
function manualTimers() {
  let fn: (() => void) | undefined
  let cleared = false
  return {
    set: (f: () => void) => ((fn = f), 1),
    clear: () => void (cleared = true),
    tick: () => fn?.(),
    get cleared() {
      return cleared
    },
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('watchSession (dash#650)', () => {
  it('asks on a quarter of the re-check interval', () => {
    expect(WATCH_INTERVAL_MS * 4).toBe(RECHECK_INTERVAL_MS)
  })

  it('keeps the answer while the session holds, ends it once it does not', async () => {
    const timers = manualTimers()
    const answers = [true, true, false]
    const allowed = vi.fn(async () => answers.shift() ?? true)
    const end = vi.fn()
    watchSession(allowed, end, 1000, timers)
    for (let i = 0; i < 3; i++) {
      timers.tick()
      await settle()
    }
    expect(allowed).toHaveBeenCalledTimes(3)
    expect(end).toHaveBeenCalledTimes(1)
    expect(timers.cleared).toBe(true)
    timers.tick()
    await settle()
    expect(allowed).toHaveBeenCalledTimes(3)
  })

  it('treats a failed ask as signed out', async () => {
    const timers = manualTimers()
    const end = vi.fn()
    watchSession(
      async () => {
        throw new Error('store down')
      },
      end,
      1000,
      timers,
    )
    timers.tick()
    await settle()
    expect(end).toHaveBeenCalledTimes(1)
  })

  it('never stacks asks behind a slow store', async () => {
    const timers = manualTimers()
    let answer: (ok: boolean) => void = () => {}
    const allowed = vi.fn(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
    )
    watchSession(allowed, vi.fn(), 1000, timers)
    timers.tick()
    timers.tick()
    timers.tick()
    expect(allowed).toHaveBeenCalledTimes(1)
    answer(true)
    await settle()
    timers.tick()
    expect(allowed).toHaveBeenCalledTimes(2)
  })

  it('does not end an answer that already stopped on its own', async () => {
    const timers = manualTimers()
    let answer: (ok: boolean) => void = () => {}
    const end = vi.fn()
    const stop = watchSession(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
      end,
      1000,
      timers,
    )
    timers.tick()
    stop()
    answer(false)
    await settle()
    expect(end).not.toHaveBeenCalled()
  })
})

describe('sameAccess', () => {
  it('holds for the same roles in any order', () => {
    expect(
      sameAccess({ roles: ['admin', 'x'] }, { roles: ['x', 'admin'] }),
    ).toBe(true)
  })
  it('fails for a demotion, a promotion or a signed-out user', () => {
    expect(sameAccess({ roles: ['admin'] }, { roles: ['viewer'] })).toBe(false)
    expect(sameAccess({ roles: ['viewer'] }, { roles: ['admin'] })).toBe(false)
    expect(sameAccess({ roles: ['admin'] }, null)).toBe(false)
  })
})
