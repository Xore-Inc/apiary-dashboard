// @vitest-environment jsdom
// An entity value links to its page, except one no address can carry: a
// captured value with a NUL byte (the edge proxy answers 400 to %00).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { EntityLink } from './EntityLink'

// The reader's preferences come from the app's cache; here: none chosen yet.
vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/lib/prefs')>()),
  usePreferences: () => undefined,
}))

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => () => {} }))

afterEach(cleanup)

describe('EntityLink', () => {
  it('links a command to its indicator page', () => {
    render(<EntityLink kind="command" id="uname -a" />)
    expect(
      screen
        .getAllByRole('link')
        .some((a) =>
          a.getAttribute('href')?.includes(encodeURIComponent('uname -a')),
        ),
    ).toBe(true)
  })

  it('shows a value with a NUL byte without a link', () => {
    render(<EntityLink kind="command" id={'\u0000\u0000\u0002�'} />)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })

  it('shows a dash, not an empty link, for a source with no address', () => {
    render(<EntityLink kind="source" id="" />)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.getByText('—')).toBeTruthy()
  })
})
