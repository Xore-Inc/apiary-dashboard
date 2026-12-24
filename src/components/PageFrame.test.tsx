// @vitest-environment jsdom
// A page's title is often a captured value. It is never cut:
// a title cut after some lines keeps its rest in a tooltip, which a phone
// cannot open.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Heading } from '@astryxdesign/core/Text'
import { PageFrame } from './PageFrame'

vi.mock('@tanstack/react-router', () => ({
  useLocation: (options?: { select?: (at: { pathname: string }) => unknown }) =>
    options?.select
      ? options.select({ pathname: '/events/abc' })
      : { pathname: '/events/abc' },
  Link: ({ children }: { children: unknown }) => children,
}))

// A phone: every (max-width) query matches.
const onAPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }))

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})

const long = `cmd: ${'>/var/run/.x&&cd /var/run;'.repeat(5)}`

// What limits a heading to some lines is in its classes. A heading without a
// limit is the measure.
const classes = (el: HTMLElement) =>
  [...el.classList].filter((name) => name !== 'wrap-anywhere').sort()
const unlimited = () => {
  const { container, unmount } = render(<Heading level={1}>{long}</Heading>)
  const found = classes(container.querySelector('h1')!)
  unmount()
  return found
}

describe('PageFrame title', () => {
  it('is whole: no line limit, and it wraps also inside a word', () => {
    const free = unlimited()
    render(<PageFrame title={long}>body</PageFrame>)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title.textContent).toBe(long)
    expect(title.classList.contains('wrap-anywhere')).toBe(true)
    expect(classes(title)).toEqual(free)
  })

  it('sets a long title one step smaller on a phone and keeps it the first heading', () => {
    onAPhone()
    render(<PageFrame title={<b>{long}</b>}>body</PageFrame>)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title.tagName).toBe('H2')
    expect(title.textContent).toBe(long)
    expect(title.classList.contains('wrap-anywhere')).toBe(true)
  })

  it('keeps a short title at its size on a phone', () => {
    onAPhone()
    render(<PageFrame title="0d76e885b9f6">body</PageFrame>)
    expect(screen.getByRole('heading', { level: 1 }).tagName).toBe('H1')
  })
})
