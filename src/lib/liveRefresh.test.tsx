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
  refreshPageData: () => {
    refreshes()
    return Promise.resolve()
  },
}))

const { useLiveRefresh } = await import('./live')

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  refreshes.mockReset()
})

describe('useLiveRefresh (#578)', () => {
  it('renders once per refresh, however many events arrive in between', () => {
    vi.useFakeTimers()
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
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
