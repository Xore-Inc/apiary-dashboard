// @vitest-environment jsdom
// The way back from a record (APIARY#5328), drawn from an example answer:
// a part with nothing says so, one that could not be read says why, and more
// than the store counts is not shown as an exact number.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render as renderPlain,
  screen,
} from '@testing-library/react'
import type { ReactElement } from 'react'
import type * as Router from '@tanstack/react-router'
import type { FindingEvent, Trail } from '#/data/contracts/findings'
import type * as Resources from '#/data/resources'
import findings from '#/data/__fixtures__/wire-findings.json'
import { TrailView } from './TrailRegion'

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof Router>()),
  useNavigate: () => () => {},
}))

const rowsPage = vi.fn()
vi.mock('#/data/resources', async (original) => ({
  ...(await original<typeof Resources>()),
  trailRowsQuery: (...args: unknown[]) => ({
    queryKey: ['rows', ...args],
    queryFn: () => rowsPage(...args),
  }),
}))

afterEach(() => {
  cleanup()
  rowsPage.mockReset()
})

const render = (view: ReactElement) =>
  renderPlain(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {view}
    </QueryClientProvider>,
  )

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

  it('reaches every finding of a part, page by page', async () => {
    const row = (name: string) => ({
      id: name,
      title: name,
      severity: '',
      at: '2026-12-24T10:00:00Z',
      href: `/alerts/${name}`,
      through: '',
    })
    const alerts = { count: 3, more: false, rows: [row('newest')] }
    rowsPage.mockImplementation((...args: unknown[]) =>
      Promise.resolve(
        args[3]
          ? { ...alerts, rows: [row('oldest')], next: null }
          : { ...alerts, rows: [row('newest'), row('middle')], next: 'c1' },
      ),
    )
    render(
      <TrailView
        trail={{ ...trail, found_by: { alerts } }}
        kind="source"
        id="192.0.2.7"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }))
    expect(await screen.findByText('middle')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }))
    expect(await screen.findByText('oldest')).toBeTruthy()
    expect(rowsPage.mock.calls).toEqual([
      ['source', '192.0.2.7', 'alerts', undefined],
      ['source', '192.0.2.7', 'alerts', 'c1'],
    ])
    expect(screen.getAllByText('newest')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull()
  })

  it('shows a sensor only the findings that name it', () => {
    render(<TrailView trail={trail} kind="sensor" id="cowrie" />)
    expect(screen.getByText('Findings that name this')).toBeTruthy()
    expect(screen.queryByText('Events')).toBeNull()
    expect(
      screen.queryByText('The events of this session name no public address.'),
    ).toBeNull()
  })

  it('puts the lines the backend picked before the whole list', () => {
    const picked = {
      id: 'picked',
      time: '2026-12-24T10:00:00Z',
      sensor: 'cowrie',
      stored: false,
      note: '',
      mark: 'Names an indicator the analysis lists',
    } as FindingEvent
    const events = {
      ...trail.events,
      rows: [picked],
      marked: [picked],
      marked_why: 'The model does not say which lines it rests on.',
    }
    render(<TrailView trail={{ ...trail, events }} kind="session" />)
    expect(
      screen.getAllByText('Names an indicator the analysis lists').length,
    ).toBeGreaterThan(0)
    expect(
      screen.getByText('The model does not say which lines it rests on.'),
    ).toBeTruthy()
  })
})
