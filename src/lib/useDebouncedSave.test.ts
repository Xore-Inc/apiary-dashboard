// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDebouncedSave } from './useDebouncedSave'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function setup() {
  const answers: Array<{ ok: () => void; fail: () => void }> = []
  const save = vi.fn(
    (_: string) =>
      new Promise<void>((resolve, reject) =>
        answers.push({ ok: resolve, fail: () => reject(new Error('502')) }),
      ),
  )
  const onFailed = vi.fn()
  const hook = renderHook(() => useDebouncedSave(save, onFailed))
  return { answers, save, onFailed, ...hook }
}

describe('useDebouncedSave (#693)', () => {
  it.each([0, 399])(
    'sends the last change once when the page closes after %i ms',
    (ms) => {
      const { result, save, unmount } = setup()
      act(() => result.current.push('a'))
      act(() => result.current.push('b'))
      act(() => void vi.advanceTimersByTime(ms))
      unmount()
      act(() => void vi.advanceTimersByTime(1000))
      expect(save.mock.calls).toEqual([['b']])
    },
  )

  it('does not send again on close what the pause already sent', () => {
    const { result, save, unmount } = setup()
    act(() => result.current.push('a'))
    act(() => void vi.advanceTimersByTime(401))
    unmount()
    expect(save.mock.calls).toEqual([['a']])
  })

  it('never calls a newer change saved because an older one was', async () => {
    const { result, answers, onFailed } = setup()
    act(() => result.current.push('a'))
    act(() => void vi.advanceTimersByTime(400))
    act(() => result.current.push('b'))
    act(() => void vi.advanceTimersByTime(400))
    await act(async () => answers[1].fail())
    expect(result.current.state).toBe('failed')
    await act(async () => answers[0].ok())
    expect(result.current.state).toBe('failed')
    expect(onFailed).toHaveBeenCalledTimes(1)
  })
})
