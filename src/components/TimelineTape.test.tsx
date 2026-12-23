// @vitest-environment jsdom
// The timeline in the new look: an event whose title is its recorded line
// stands on tape with its reading under it; a title in our own words does not.
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '#/themes/neutral/neutral-family'
import type { TimelineItem } from '#/data/types'
import { Timeline } from './EntityBlocks'

const chosen = vi.hoisted(() => ({ palette: 'verbatim' }))
vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/lib/prefs')>()),
  usePreferences: () => chosen,
}))

beforeEach(() => {
  chosen.palette = 'verbatim'
})
afterEach(cleanup)

// Invented lines and a documentation address: no captured data.
const items: TimelineItem[] = [
  {
    id: 'a',
    at: '2026-10-09T10:00:01Z',
    kind: 'event',
    title: 'login.failed: root / example',
    detail: '192.0.2.7 · cowrie · SSH 22',
    href: '/events/a',
    recorded: true,
    reading: {
      clauses: [
        {
          text: 'Tried this user name and password.',
          rule: 'login.refused',
          fields: ['honeypot.username', 'honeypot.password'],
          start: 14,
          end: 28,
        },
      ],
    },
  },
  {
    id: 'b',
    at: '2026-10-09T10:00:02Z',
    kind: 'event',
    title: 'cmd: uname -a',
    detail: '192.0.2.7 · cowrie · SSH 22',
    href: '/events/b',
    recorded: true,
    reading: {
      clauses: [
        {
          text: 'Asks which system this is.',
          rule: 'shell.uname',
          fields: ['honeypot.input'],
          start: 5,
          end: 13,
        },
      ],
    },
  },
  {
    id: 'c',
    at: '2026-10-09T10:00:03Z',
    kind: 'alert',
    title: 'ET SCAN Example signature',
    detail: '192.0.2.7 · suricata',
    href: '/events/c',
  },
]

const show = () =>
  render(
    <Theme theme={neutralTheme}>
      <Timeline items={items} />
    </Theme>,
  )

it('sets recorded titles on tape, linked, with their readings numbered through the hour', () => {
  const { container } = show()
  const tapes = [...container.querySelectorAll('code')]
  expect(tapes.map((t) => t.querySelector('a')?.getAttribute('href'))).toEqual([
    '/events/a',
    '/events/b',
  ])
  // Line, its number; sentence with the same number; then the next line.
  expect(
    [...container.querySelectorAll('mark')].map((m) => m.textContent),
  ).toEqual(['root / example', '1', '1', 'uname -a', '2', '2'])
  expect(container.textContent).toContain('Asks which system this is.')
  // The alert's title is ours: a link in the page's face, not on tape.
  expect(container.textContent).toContain('ET SCAN Example signature')
  expect(tapes.some((t) => t.textContent?.includes('ET SCAN'))).toBe(false)
})

it('changes nothing for a reader who has not chosen the new look', () => {
  chosen.palette = 'cloud'
  const { container } = show()
  expect(container.querySelector('code')).toBeNull()
  expect(container.querySelector('mark')).toBeNull()
  expect(container.textContent).toContain('login.failed: root / example')
  expect(container.textContent).not.toContain('Asks which system this is.')
})
