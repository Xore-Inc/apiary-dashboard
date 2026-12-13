// @vitest-environment jsdom
// A region that mounts with its answer already there draws its skeleton
// first and the answer in the deferred render after it, so the mount is not
// one long task (dash#578).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'

vi.mock('@tanstack/react-router', () => ({ useHydrated: () => true }))

const { useDeferredData } = await import('./pending')

afterEach(cleanup)

describe('useDeferredData (dash#578)', () => {
  it('mounts as pending and then shows the answer it was given', async () => {
    const seen: Array<string | undefined> = []
    const { result } = renderHook(() => {
      const value = useDeferredData('answer')
      seen.push(value)
      return value
    })
    await waitFor(() => expect(result.current).toBe('answer'))
    expect(seen[0]).toBeUndefined()
  })

  it('reads a missing answer as pending', () => {
    const { result } = renderHook(() => useDeferredData(undefined))
    expect(result.current).toBeUndefined()
  })
})
