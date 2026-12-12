// @vitest-environment jsdom
// A page of rows mounts a screenful first and the rest a step per idle
// period, and a refresh re-renders no row whose data is unchanged (#578).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useMountedRows } from './RecordList'
import { useRowActivation } from './useRowActivation'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useMountedRows (#578)', () => {
  it('mounts a screenful, then a step per idle period up to the page', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useMountedRows(40, '/events'))
    expect(result.current).toBe(15)
    act(() => vi.advanceTimersByTime(60))
    expect(result.current).toBe(30)
    act(() => vi.advanceTimersByTime(60))
    expect(result.current).toBe(40)
    act(() => vi.advanceTimersByTime(600))
    expect(result.current).toBe(40)
  })

  it('keeps the mounted rows across a refresh of the same list, and starts again for another', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(
      ({ count, list }) => useMountedRows(count, list),
      { initialProps: { count: 20, list: '/events' } },
    )
    act(() => vi.advanceTimersByTime(60))
    expect(result.current).toBe(20)
    rerender({ count: 20, list: '/events' })
    expect(result.current).toBe(20)
    rerender({ count: 20, list: '/events?page=2' })
    expect(result.current).toBe(15)
  })

  it('mounts a short page whole', () => {
    const { result } = renderHook(() => useMountedRows(4, '/ips'))
    expect(result.current).toBe(4)
  })
})

describe('useRowActivation (#578)', () => {
  it('is one plugin across renders, so memoised rows stay put, and calls the latest handler', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { result, rerender } = renderHook(
      ({ onActivate }) => useRowActivation<{ id: string }>({ onActivate }),
      { initialProps: { onActivate: first } },
    )
    const plugin = result.current
    rerender({ onActivate: second })
    expect(result.current).toBe(plugin)
    const row = plugin.transformBodyRow!(
      { htmlProps: {} } as never,
      { id: 'a' },
      0,
    )
    const cell = document.createElement('td')
    const tr = document.createElement('tr')
    tr.append(cell)
    row.htmlProps.onClick!({
      target: cell,
      currentTarget: tr,
      metaKey: false,
      ctrlKey: false,
    } as never)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith({ id: 'a' }, { newTab: false })
  })
})
