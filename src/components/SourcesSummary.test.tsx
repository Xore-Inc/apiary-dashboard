// @vitest-environment jsdom
// The map and the country totals beside the list of sources (#715, #717).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SourcesGeography, SourcesListPage } from '#/data/types'
import { sourcesGeographyQuery } from '#/data/resources'
import { SourcesSummary } from './SourcesSummary'

const read = vi.hoisted(() => vi.fn<() => Promise<unknown>>())
const drawn = vi.hoisted(() => vi.fn<(props: object) => null>(() => null))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getSourcesGeography: read,
}))
vi.mock('./WorldMap', () => ({ WorldMap: drawn }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
  useRouterState: () => undefined,
}))

beforeEach(() => {
  read.mockReset()
  drawn.mockClear()
})
afterEach(cleanup)

const answer: SourcesGeography = {
  map: {
    state: 'current',
    events_range: '24h',
    points: [{ country: 'DE', lat: 49, lon: 11, events: 3 }],
    coverage: null,
    caption: 'Events of the last 24 hours.',
    coverage_text: '3 of 5 events have a known city.',
    empty_text: '',
  },
  countries: {
    state: 'current',
    total: 1,
    rows: [
      {
        country: 'DE',
        events: 3,
        events_display: '3',
        href: '/events?country=DE&range=a..b',
      },
    ],
    caption: 'Events of the last 10 days.',
    coverage_text: '1 of 4 events have no known country.',
    empty_text: '',
  },
}
const stats = (unique: number) =>
  ({ unique, sessions: 1, logins: 1 }) as SourcesListPage['stats']

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const tree = (unique: number) => (
    <QueryClientProvider client={client}>
      <SourcesSummary
        stats={stats(unique)}
        note=""
        geography={sourcesGeographyQuery('UTC')}
      />
    </QueryClientProvider>
  )
  const view = render(tree(1))
  return (unique: number) => view.rerender(tree(unique))
}

it('reads the map once and keeps its points while the list changes', async () => {
  read.mockResolvedValue(answer)
  const list = show()
  await screen.findByText('3 of 5 events have a known city.')
  const { points } = drawn.mock.lastCall![0] as { points: unknown }
  for (const unique of [2, 3, 4, 5]) list(unique)
  expect(read).toHaveBeenCalledTimes(1)
  for (const [props] of drawn.mock.calls)
    expect((props as { points: unknown }).points).toBe(points)
  expect(drawn.mock.lastCall![0]).toMatchObject({ range: '24h' })
})

it("shows each region's window and what it leaves out, without hovering", async () => {
  read.mockResolvedValue(answer)
  show()
  for (const text of [
    answer.map.caption,
    answer.countries.caption,
    answer.countries.coverage_text,
  ])
    expect(await screen.findByText(text)).toBeTruthy()
  expect(
    screen.getByRole('link', { name: /DE/ }).getAttribute('href'),
  ).toContain('range=a..b')
})

it('keeps one region when the other could not be read', async () => {
  read.mockResolvedValue({
    ...answer,
    map: {
      ...answer.map,
      state: 'unavailable',
      points: [],
      caption: 'The map could not be read.',
      coverage_text: '',
    },
  })
  show()
  expect(await screen.findByText('The map could not be read.')).toBeTruthy()
  expect(drawn).not.toHaveBeenCalled()
  expect(screen.getByText(answer.countries.caption)).toBeTruthy()
})

it('tells an empty map from one that is still loading or has failed', async () => {
  let done: (value: unknown) => void = () => undefined
  read.mockReturnValue(new Promise((resolve) => (done = resolve)))
  show()
  expect(drawn).not.toHaveBeenCalled()
  const empty = 'No event in this window came from a known city.'
  expect(screen.queryByText(empty)).toBeNull()
  done({ ...answer, map: { ...answer.map, points: [], empty_text: empty } })
  expect(await screen.findByText(empty)).toBeTruthy()
  cleanup()
  drawn.mockClear()
  read.mockReset()
  read.mockRejectedValue(new Error('502'))
  show()
  await waitFor(() =>
    expect(screen.getAllByText(/not available/i).length).toBeGreaterThan(1),
  )
  expect(drawn).not.toHaveBeenCalled()
})
