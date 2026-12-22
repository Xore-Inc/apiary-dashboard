// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useLiveFeed } from './useLiveFeed'

class Source {
  static CLOSED = 2
  static opened: Source[] = []
  readyState = 0
  onerror?: () => void
  constructor(readonly url: string) {
    Source.opened.push(this)
  }
  addEventListener() {}
  close() {
    this.readyState = 2
  }
  refuse() {
    this.readyState = 2
    this.onerror?.()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  Source.opened = []
  vi.stubGlobal('EventSource', Source)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('tries again when asking why the feed was refused fails (#684)', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  const { result } = renderHook(() => useLiveFeed('run', 'cape', true))
  await act(async () => Source.opened[0].refuse())
  expect(result.current.health).toBe('retrying')
  await act(async () => void vi.advanceTimersByTime(12_000))
  expect(Source.opened).toHaveLength(2)
})

it('drops a refusal that arrives after the page is gone (#684)', async () => {
  let answer: (r: Response) => void = () => {}
  const ask = vi.fn(
    (_: string, __: RequestInit) =>
      new Promise<Response>((resolve) => (answer = resolve)),
  )
  vi.stubGlobal('fetch', ask)
  const { result, unmount } = renderHook(() => useLiveFeed('run', 'cape', true))
  await act(async () => Source.opened[0].refuse())
  unmount()
  expect(ask.mock.calls[0][1].signal?.aborted).toBe(true)
  await act(async () => answer(new Response('busy', { status: 503 })))
  await act(async () => void vi.advanceTimersByTime(60_000))
  expect(result.current.refusal).toBe('')
  expect(Source.opened).toHaveLength(1)
})
