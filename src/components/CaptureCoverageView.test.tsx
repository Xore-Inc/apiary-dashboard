// @vitest-environment jsdom
// Capture coverage (#730): the fleet's own total, a measured zero apart from a
// sensor nobody observed, and the period the numbers belong to.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CaptureCoverageView } from './CaptureCoverageView'

const read = vi.hoisted(() => vi.fn())
const navigate = vi.hoisted(() => vi.fn())
vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'UTC' }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => navigate,
}))
vi.mock('#/components/charts', () => ({
  RankBars: ({ rows }: { rows: Array<{ label: string; count: number }> }) => (
    <p>bars {rows.map((row) => `${row.label}=${row.count}`).join(' ')}</p>
  ),
}))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  captureCoverageQuery: (...args: unknown[]) => ({
    queryKey: ['getCaptureCoverage', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const file = 'a'.repeat(64)
const sensor = (name: string, more: object) => ({
  sensor: name,
  state: 'counted',
  state_text: 'Brought in complete files',
  complete: 0,
  exclusive: 0,
  shared: 0,
  reports: 0,
  last_file_at: null,
  last_file_text: '',
  left_out: [],
  inventory_href: null,
  observed: {
    hours: 24,
    of_hours: 24,
    whole_window: true,
    text: 'Observed in every hour',
  },
  overlaps: [],
  exclusive_files: [],
  ...more,
})
/** A sees two files, B and C see one of them too: the fleet has two. */
const answer = (days: number) => ({
  window: { days, hours: days * 24, text: `The ${days} days up to now` },
  complete_answer: true,
  note: '',
  explanation: 'A file counts once.',
  fleet: {
    complete: 2,
    exclusive: 1,
    shared: 1,
    reported: 3,
    left_out: [{ reason: 'cut_off', label: 'Cut off', files: 1 }],
  },
  exclusive_by_sensor: [{ id: 'a', label: 'a', count: 1 }],
  sensors: [
    sensor('a', {
      complete: 2,
      exclusive: 1,
      shared: 1,
      inventory_href: '/payloads?source=a&range=all',
      overlaps: [
        { sensor: 'b', files: 1 },
        { sensor: 'c', files: 1 },
      ],
      exclusive_files: [
        {
          sha256: file,
          kind: 'ELF',
          last_seen_at: '',
          last_seen_text: '27 Dec, 10:00',
        },
      ],
    }),
    sensor('b', { complete: 1, shared: 1 }),
    sensor('c', { complete: 1, shared: 1 }),
    sensor('quiet', { state: 'none', state_text: 'Reported no file' }),
    sensor('gone', { state: 'not_observed', state_text: 'No record' }),
  ],
  not_covered: [{ sensor: 'other', label: 'Not read' }],
  unattributed_reports: 0,
  unattributed_text: '',
})

beforeEach(() => {
  navigate.mockReset()
  read.mockReset().mockImplementation(async (days: number) => answer(days))
})
afterEach(cleanup)

const client = () => new QueryClient()
const view = (days: 1 | 7 | 30, queries = client()) => (
  <QueryClientProvider client={queries}>
    <CaptureCoverageView days={days} />
  </QueryClientProvider>
)
const cells = async (name: string) => {
  const table = await screen.findByRole('table', {
    name: 'Complete files by sensor',
  })
  const row = within(table)
    .getAllByRole('row')
    .find((one) => within(one).queryByRole('link', { name }))!
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent)
}

it('shows the fleet total the backend counted, not the sum of the rows', async () => {
  render(view(7))
  expect(await screen.findByText('The 7 days up to now')).toBeTruthy()
  const tile = screen.getByText('Complete files', { selector: 'span,p,div' })
  expect(tile).toBeTruthy()
  expect(document.body.textContent).toContain('Complete files2')
  expect(document.body.textContent).not.toContain('Complete files4')
  expect(screen.getByText('bars a=1')).toBeTruthy()
})

it('tells a measured zero from a sensor nobody observed', async () => {
  render(view(7))
  expect((await cells('quiet')).filter((text) => text === '0')).toHaveLength(3)
  const gone = await cells('gone')
  expect(gone.filter((text) => text === '–')).toHaveLength(3)
  expect(gone.some((text) => text.includes('No record'))).toBe(true)
})

it('opens a sensor: with whom it shares, and its own files', async () => {
  render(view(7))
  await cells('a')
  fireEvent.click(screen.getAllByRole('button', { name: /expand/i })[0])
  expect(await screen.findByText('Files in common with')).toBeTruthy()
  expect(
    screen
      .getByRole('link', { name: /payload inventory/ })
      .getAttribute('href'),
  ).toBe('/payloads?source=a&range=all')
  const own = screen.getByRole('table', {
    name: 'Newest files only a captured',
  })
  expect(within(own).getByRole('link').getAttribute('href')).toContain(file)
})

it('keeps the numbers and their period until the new ones are here', async () => {
  const queries = client()
  const { rerender } = render(view(7, queries))
  await screen.findByText('The 7 days up to now')
  let done: (value: object) => void = () => {}
  read.mockImplementationOnce(() => new Promise((resolve) => (done = resolve)))
  rerender(view(30, queries))
  expect(screen.getByText('The 7 days up to now')).toBeTruthy()
  await waitFor(() =>
    expect(
      document
        .querySelector('[data-capture-coverage]')
        ?.getAttribute('aria-busy'),
    ).toBe('true'),
  )
  done(answer(30))
  expect(await screen.findByText('The 30 days up to now')).toBeTruthy()
})

it('puts the period in the address', async () => {
  render(view(7))
  fireEvent.click(await screen.findByRole('radio', { name: '30 days' }))
  expect(navigate).toHaveBeenCalledWith({
    to: '/source-health',
    search: { view: 'captures', days: 30 },
    replace: true,
  })
})

it('gives no numbers when the read fails, and offers another try', async () => {
  read.mockRejectedValueOnce(new Error('store down'))
  render(view(7))
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('The 7 days up to now')).toBeTruthy()
})
