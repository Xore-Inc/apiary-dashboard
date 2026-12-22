// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useQueryDraft } from './useQueryDraft'

const draftFor = (applied: string | undefined) =>
  renderHook(({ q }) => useQueryDraft(q), {
    initialProps: { q: applied },
  })

describe('useQueryDraft (#687, #701)', () => {
  it('follows a navigation that changes the applied query, and Back', () => {
    const { result, rerender } = draftFor('a')
    rerender({ q: 'b' })
    expect(result.current[0]).toBe('b')
    rerender({ q: 'a' })
    expect(result.current[0]).toBe('a')
    rerender({ q: undefined })
    expect(result.current[0]).toBe('')
  })

  it('keeps unsent input while the applied query stays', () => {
    const { result, rerender } = draftFor('a')
    act(() => result.current[1]('abc'))
    rerender({ q: 'a' })
    expect(result.current[0]).toBe('abc')
  })

  it('keeps the typed text when it becomes the applied query', () => {
    const { result, rerender } = draftFor(undefined)
    act(() => result.current[1]('ssh '))
    rerender({ q: 'ssh' })
    expect(result.current[0]).toBe('ssh ')
  })
})
