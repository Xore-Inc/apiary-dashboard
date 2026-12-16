// @vitest-environment jsdom
// The "N arrived live" count moves with the page's refresh, not with each
// live event: a busy sensor sends several a second, and a page re-rendered
// on each one held the main thread (#578).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

const stream: { onEvent?: (event: unknown) => void } = {}
vi.mock('#/data/liveStream', () => ({
  openLiveStream: (handlers: { onEvent: (event: unknown) => void }) => {
    stream.onEvent = handlers.onEvent
    return () => {
      stream.onEvent = undefined
    }
  },
}))
const refreshes = vi.fn()
vi.mock('#/lib/query', () => ({
  refreshPageData: (...args: unknown[]) => {
    refreshes(...args)
    return Promise.resolve()
  },
}))

const { isLivePaused, toggleLive, useLiveRefresh } = await import('./live')

afterEach(() => {
  cleanup()
  if (isLivePaused()) toggleLive()
  vi.useRealTimers()
  refreshes.mockReset()
})

function setup() {
  vi.useFakeTimers()
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

describe('useLiveRefresh', () => {
  it.each([1000, 4000])(
    'resumes once after a pause of %i ms (#705)',
    (pauseMs) => {
      const { client, wrapper } = setup()
      const { result } = renderHook(
        () => useLiveRefresh(3000, { staleOnly: true }),
        { wrapper },
      )
      act(() => {
        stream.onEvent?.({})
        toggleLive()
        vi.advanceTimersByTime(pauseMs)
      })
      expect(refreshes).not.toHaveBeenCalled()
      expect(result.current).toBe(0)
      act(() => toggleLive())
      expect(refreshes).toHaveBeenCalledTimes(1)
      expect(refreshes).toHaveBeenCalledWith(client, { staleOnly: true })
      expect(result.current).toBe(1)

      act(() => {
        stream.onEvent?.({})
        vi.advanceTimersByTime(2999)
      })
      expect(refreshes).toHaveBeenCalledTimes(1)
      expect(result.current).toBe(1)
      act(() => vi.advanceTimersByTime(1))
      expect(refreshes).toHaveBeenCalledTimes(2)
      expect(result.current).toBe(2)
    },
  )

  it('discards queued work and the resume listener on unmount', () => {
    const { wrapper } = setup()
    const { unmount } = renderHook(() => useLiveRefresh(3000), { wrapper })
    act(() => stream.onEvent?.({}))
    unmount()
    act(() => {
      toggleLive()
      toggleLive()
      vi.advanceTimersByTime(3000)
    })
    expect(refreshes).not.toHaveBeenCalled()
  })

  it('renders once per refresh, however many events arrive in between', () => {
    const { wrapper } = setup()
    let renders = 0
    const { result } = renderHook(
      () => {
        renders++
        return useLiveRefresh(3000)
      },
      { wrapper },
    )
    const before = renders
    act(() => {
      for (let i = 0; i < 20; i++) stream.onEvent?.({})
    })
    expect(renders).toBe(before)
    expect(result.current).toBe(0)
    act(() => vi.advanceTimersByTime(3000))
    expect(refreshes).toHaveBeenCalledTimes(1)
    expect(result.current).toBe(20)
    expect(renders).toBe(before + 1)
  })
})
