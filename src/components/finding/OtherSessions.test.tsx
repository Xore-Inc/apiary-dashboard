// @vitest-environment jsdom
// The sessions an id stands for (APIARY#5328), drawn from an invented answer:
// each leads to its own page, and the page says what it leaves out.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type * as Router from '@tanstack/react-router'
import type { OtherSessionList } from '#/data/contracts/findings'
import { OtherSessions } from './OtherSessions'

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof Router>()),
  useNavigate: () => () => {},
}))

afterEach(cleanup)

const list: OtherSessionList = {
  label: 'Sessions with this id',
  count: 30,
  more: true,
  rows: [
    {
      id: 'aaaa00000001',
      href: '/sessions/aaaa00000001',
      sensor: 'cowrie',
      ip: '203.0.113.7',
      first: '2026-12-24T09:00:00Z',
      last: '2026-12-24T09:05:00Z',
      events: 4,
    },
  ],
  other_events: 0,
}

describe('OtherSessions', () => {
  it('links each session, its sensor and source, and says it is cut', () => {
    render(<OtherSessions list={list} />)
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/sessions/aaaa00000001')
    expect(hrefs).toContain('/sensors/cowrie')
    expect(hrefs).toContain('/sources/203.0.113.7')
    expect(screen.getByText('The newest 1 are listed.')).toBeTruthy()
  })

  it('says what is left out, and nothing where there is nothing', () => {
    const none = { ...list, count: 0, more: false, rows: [] }
    render(<OtherSessions list={{ ...none, other_events: 1200 }} />)
    expect(screen.getByText(/are left out of this page/)).toBeTruthy()
    cleanup()
    const { container } = render(<OtherSessions list={none} />)
    expect(container.textContent).toBe('')
  })
})
