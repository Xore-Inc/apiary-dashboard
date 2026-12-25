// @vitest-environment jsdom
// The way back from a record (APIARY#5328), drawn from an example answer:
// a part with nothing says so, one that could not be read says why, and more
// than the store counts is not shown as an exact number.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type * as Router from '@tanstack/react-router'
import type { Trail } from '#/data/contracts/findings'
import findings from '#/data/__fixtures__/wire-findings.json'
import { TrailView } from './TrailRegion'

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof Router>()),
  useNavigate: () => () => {},
}))

afterEach(cleanup)

const trail = findings.trail as Trail

const hrefs = () =>
  screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '')

describe('TrailView', () => {
  it('links where a session comes from and what names it', () => {
    render(<TrailView trail={trail} kind="session" />)
    expect(hrefs()).toContain('/sensors/cowrie')
    expect(hrefs()).toContain('/llm-analysis/aaaa1111')
    expect(
      screen.getByText('The events of this session name no public address.'),
    ).toBeTruthy()
  })

  it('says that no alert names it, and why a part was not read', () => {
    render(<TrailView trail={trail} kind="session" />)
    expect(screen.getByText('No alert names this session.')).toBeTruthy()
    expect(screen.getByText('This could not be read just now.')).toBeTruthy()
    expect(
      screen.getByText('Analyses of the language model (more than 10,000)'),
    ).toBeTruthy()
    expect(screen.getByText('The newest 1 are listed.')).toBeTruthy()
    // A part this kind of record does not have is not mentioned.
    expect(screen.queryByText(/Identities/)).toBeNull()
  })

  it('does not link a page to itself for all its events', () => {
    const events = { ...trail.events, count: 3, count_of: 'events' }
    render(
      <TrailView
        trail={{ ...trail, events: { ...events, href: trail.href } }}
        kind="session"
      />,
    )
    expect(screen.queryByText('All events')).toBeNull()
  })

  it('says through what a finding names the record', () => {
    const alerts = {
      count: 1,
      more: false,
      rows: [
        {
          id: 'a-1',
          title: 'An alert of the session',
          severity: 'high',
          at: '2026-12-24T10:00:00Z',
          href: '/alerts/a-1',
          through: 'through its session',
        },
      ],
    }
    render(
      <TrailView trail={{ ...trail, found_by: { alerts } }} kind="event" />,
    )
    expect(screen.getByText('through its session')).toBeTruthy()
  })

  it('makes several sessions of one id a list, once on a session page', () => {
    // Sessions only the network sensors saw have no sensor or address.
    const listed = (id: string) => ({
      id,
      href: `/sessions/${id}`,
      sensor: '',
      ip: '',
      first: '2026-12-24T09:00:00Z',
      last: '2026-12-24T09:05:00Z',
      events: 2,
    })
    const several: Trail = {
      ...trail,
      sessions: [listed('one'), listed('two')],
    }
    render(<TrailView trail={several} kind="session" />)
    expect(hrefs()).not.toContain('/sessions/one')
    cleanup()
    render(<TrailView trail={several} kind="event" />)
    expect(hrefs()).toContain('/sessions/one')
    expect(screen.getByText(/Sessions with this id/)).toBeTruthy()
  })

  it('leaves the events off on the page of the event itself', () => {
    const withEvent: Trail = {
      ...trail,
      events: {
        count: 1,
        count_of: 'event',
        more: false,
        href: '',
        rows: [
          {
            id: 'ev-1',
            index: 'i',
            time: '2026-12-24T09:59:58Z',
            sensor: 'cowrie',
            stored: true,
            href: '/events/ev-1',
            note: '',
          },
        ],
      },
    }
    render(<TrailView trail={withEvent} kind="event" withEvents={false} />)
    expect(screen.queryByText('Events')).toBeNull()
  })
})
