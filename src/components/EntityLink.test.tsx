// @vitest-environment jsdom
// An entity value links to its page, except one no address can carry: a
// captured value with a NUL byte (the edge proxy answers 400 to %00).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { CommandValue } from './CommandValue'
import { EntityLink } from './EntityLink'

// The reader's preferences come from the app's cache; here: none chosen yet,
// unless a test chooses the new look.
const chosen = vi.hoisted(() => ({ palette: undefined as string | undefined }))
vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePreferences: () => (chosen.palette ? chosen : undefined),
}))

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => () => {} }))

afterEach(() => {
  chosen.palette = undefined
  cleanup()
})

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

  it('sets a command and its decoded form on tape, whole, in the new look', () => {
    chosen.palette = 'verbatim'
    // An invented command: the hex spells "TEST".
    const raw = "echo -e '\\x54\\x45\\x53\\x54'"
    const { container } = render(<EntityLink kind="command" id={raw} />)
    const tapes = [...container.querySelectorAll('code')].map(
      (code) => code.textContent,
    )
    // What they sent, then what it decodes to: both whole, nothing clamped.
    expect(tapes).toEqual([raw, "echo -e 'TEST'"])
    // The link is not underlined through their words: the tape has a rule
    // under it instead.
    const link = container.querySelector('a')
    expect(link?.className).toContain('border-b')
  })

  it('keeps a command to three rows of tape where the same line stands whole on the page already', () => {
    chosen.palette = 'verbatim'
    const raw = "echo -e '\\x54\\x45\\x53\\x54'"
    const { container } = render(
      <EntityLink kind="command" id={raw}>
        <CommandValue raw={raw} tapeLines={3} />
      </EntityLink>,
    )
    const tapes = [...container.querySelectorAll('code')]
    // Still their words, all of them in the page (the rest is a hover away).
    expect(tapes.map((code) => code.textContent)).toEqual([
      raw,
      "echo -e 'TEST'",
    ])
    for (const tape of tapes)
      expect(
        tape.querySelector<HTMLElement>('[style]')?.style.webkitLineClamp,
      ).toBe('3')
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
