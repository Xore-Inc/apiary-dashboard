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
    act(() => result.current[2]('ssh'))
    rerender({ q: 'ssh' })
    expect(result.current[0]).toBe('ssh ')
  })

  it('keeps what was typed while its own earlier query was loading (#780)', () => {
    const { result, rerender } = draftFor(undefined)
    act(() => result.current[1]('185.'))
    act(() => result.current[2]('185.'))
    act(() => result.current[1]('185.2'))
    rerender({ q: '185.' })
    expect(result.current[0]).toBe('185.2')
    // Only that one commit is the box's own: Back still replaces the text.
    rerender({ q: undefined })
    expect(result.current[0]).toBe('')
    rerender({ q: '185.' })
    expect(result.current[0]).toBe('185.')
  })

  it('follows a link clicked while its own query was loading', () => {
    const { result, rerender } = draftFor(undefined)
    act(() => result.current[1]('185.'))
    act(() => result.current[2]('185.'))
    rerender({ q: 'NL' })
    expect(result.current[0]).toBe('NL')
  })
})
