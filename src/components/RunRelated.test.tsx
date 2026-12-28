// @vitest-environment jsdom
// The related runs (#732): asked for only when opened, and each row says why.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RunRelated } from './RunRelated'

const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'UTC' }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('#/data/resources', () => ({
  relatedRunsQuery: (...args: unknown[]) => ({
    queryKey: ['getRelatedRuns', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const row = {
  id: 'b'.repeat(64),
  sha256: 'b'.repeat(64),
  name: 'other.bin',
  run_id: 'run_b',
  href: `/payloads/${'b'.repeat(64)}/runs?run=run_b`,
  started: '20 Dec 2026, 10:00',
  runs: 6,
  runs_text: '6 runs',
  reason: 'Same file, same domain',
  shared_text: '2 shared values',
  evidence: [
    {
      id: 0,
      kind: 'file',
      label: 'Same file',
      value: 'c'.repeat(64),
      here: 'the sample itself',
      there: 'dropped by the sample',
      run_id: 'run_b',
    },
  ],
  evidence_total: 1,
  evidence_note: '',
  differs: [
    {
      kind: 'domain',
      label: 'Domains',
      only_here: 1,
      only_there: 0,
      text: 'Domains: 1 only here, 0 only there',
    },
  ],
  not_recorded: ['Mutexes: this run did not record this.'],
  setup: {
    comparable: false,
    here: 'Linux',
    there: 'Windows',
    text: 'The runs used different guests or networks.',
  },
}
const answer = {
  notice: '',
  basis: 'A shared value is a lead.',
  compared: { samples: 3, runs: 9, text: 'Compared with 3 other samples.' },
  recorded: [{ kind: 'mutex', label: 'Mutexes', text: 'not recorded' }],
  not_counted: [],
  pager: { page: 1, pages: 1, total: 1, size: 20 },
  empty_text: 'No other sample shares exact evidence with this run.',
  rows: [row],
}

beforeEach(() => {
  session.isAdmin = true
  read.mockReset().mockResolvedValue(answer)
})
afterEach(cleanup)

const view = (runId = 'run_a') => (
  <QueryClientProvider client={new QueryClient()}>
    <RunRelated runId={runId} />
  </QueryClientProvider>
)
const open = () =>
  fireEvent.click(
    screen.getByRole('button', { name: /Related runs of other samples/ }),
  )

it('reads nothing until it is opened, then says why a sample is there', async () => {
  render(view())
  expect(read).not.toHaveBeenCalled()
  open()
  const link = await screen.findByRole('link', { name: 'other.bin' })
  expect(link.getAttribute('href')).toBe(row.href)
  expect(read).toHaveBeenCalledTimes(1)
  expect(read.mock.calls[0].slice(0, 2)).toEqual(['run_a', 1])
  expect(screen.getByText('Same file, same domain')).toBeTruthy()
  expect(screen.getByText('6 runs')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: /expand/i }))
  expect(await screen.findByText('dropped by the sample')).toBeTruthy()
  expect(screen.getByText('Domains: 1 only here, 0 only there')).toBeTruthy()
  expect(
    screen.getByText('Mutexes: this run did not record this.'),
  ).toBeTruthy()
  expect(
    screen.getByText('This run: Linux. The other run: Windows.'),
  ).toBeTruthy()
})

it('says that nothing is related, and why there is nothing to compare', async () => {
  read.mockResolvedValueOnce({ ...answer, rows: [] })
  const { unmount } = render(view())
  open()
  expect(await screen.findByText(answer.empty_text)).toBeTruthy()
  unmount()
  read.mockResolvedValueOnce({ ...answer, rows: [], notice: 'No record yet.' })
  render(view())
  open()
  expect(await screen.findByText('No record yet.')).toBeTruthy()
  expect(screen.queryByText(answer.empty_text)).toBeNull()
})

it('offers another try when the read fails', async () => {
  read.mockRejectedValueOnce(new Error('store down'))
  render(view())
  open()
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByText('other.bin')).toBeTruthy())
})

it('is not offered to a viewer', () => {
  session.isAdmin = false
  const { container } = render(view())
  expect(container.textContent).toBe('')
  expect(read).not.toHaveBeenCalled()
})
