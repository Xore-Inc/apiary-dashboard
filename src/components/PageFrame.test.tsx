// @vitest-environment jsdom
// A page's title is often a captured value. In the new look it is never cut:
// a title cut after some lines keeps its rest in a tooltip, which a phone
// cannot open.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Heading } from '@astryxdesign/core/Text'
import { PageFrame } from './PageFrame'

// The reader's preferences come from the app's cache; here: none chosen yet,
// unless a test chooses the new look.
const chosen = vi.hoisted(() => ({ palette: undefined as string | undefined }))
vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePreferences: () => (chosen.palette ? chosen : undefined),
}))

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
  chosen.palette = undefined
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
  it('stays on one line in the palettes of today', () => {
    const free = unlimited()
    render(<PageFrame title={long}>body</PageFrame>)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title.textContent).toBe(long)
    expect(title.classList.contains('wrap-anywhere')).toBe(false)
    expect(classes(title)).not.toEqual(free)
  })

  it('is whole in the new look: no line limit, and it wraps also inside a word', () => {
    const free = unlimited()
    chosen.palette = 'verbatim'
    render(<PageFrame title={long}>body</PageFrame>)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title.textContent).toBe(long)
    expect(title.classList.contains('wrap-anywhere')).toBe(true)
    expect(classes(title)).toEqual(free)
  })

  it('sets a long title one step smaller on a phone and keeps it the first heading', () => {
    onAPhone()
    chosen.palette = 'verbatim'
    render(<PageFrame title={<b>{long}</b>}>body</PageFrame>)
    const title = screen.getByRole('heading', { level: 1 })
    expect(title.tagName).toBe('H2')
    expect(title.textContent).toBe(long)
    expect(title.classList.contains('wrap-anywhere')).toBe(true)
  })

  it('keeps a short title at its size on a phone', () => {
    onAPhone()
    chosen.palette = 'verbatim'
    render(<PageFrame title="0d76e885b9f6">body</PageFrame>)
    expect(screen.getByRole('heading', { level: 1 }).tagName).toBe('H1')
  })

  it('leaves a long title as it is on a phone in the palettes of today', () => {
    onAPhone()
    render(<PageFrame title={long}>body</PageFrame>)
    expect(screen.getByRole('heading', { level: 1 }).tagName).toBe('H1')
  })
})
