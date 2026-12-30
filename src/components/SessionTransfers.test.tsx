// @vitest-environment jsdom
// apiary-dashboard#663: every attempt keeps its row, a missing file does not
// look like a failed transfer, and an address is never a link.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  SessionTransferWire,
  SessionTransfersWire,
} from '#/data/contracts/explorer'
import { SessionTransfers, useSessionTransfersPage } from './SessionTransfers'

const read = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => vi.fn(),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sessionTransfersQuery: (...args: unknown[]) => ({
    queryKey: ['getSessionTransfers', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const ID = 'cccc00000001'
const URL_TEXT = 'http://192.0.2.1/x.sh'
const row = (over: Partial<SessionTransferWire>): SessionTransferWire => ({
  id: 'e1',
  at: '2026-12-20T10:00:01Z',
  session: ID,
  sensor: 'cowrie',
  direction: 'download',
  outcome: 'completed',
  error: null,
  url: URL_TEXT,
  name: null,
  destination: null,
  sha256: 'a'.repeat(64),
  capture: 'stored',
  seen_before: null,
  late: null,
  session_closed_at: '2026-12-20T10:00:23Z',
  ...over,
})
const page = (
  over: Partial<SessionTransfersWire>,
  totals: Partial<SessionTransfersWire['totals']> = {},
): SessionTransfersWire => ({
  session: ID,
  rows: [],
  next: null,
  truncated: false,
  ...over,
  totals: {
    attempts: over.rows?.length ?? 0,
    completed: 0,
    failed: 0,
    late: 0,
    with_content: 0,
    distinct_content: 0,
    replayed: 0,
    terminal_logs: 0,
    ...totals,
  },
})

beforeEach(() => read.mockReset())
afterEach(cleanup)

function View({ after }: { after?: string }) {
  return (
    <SessionTransfers
      id={ID}
      after={after}
      page={useSessionTransfersPage(ID, after)}
    />
  )
}
const show = (after?: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <View after={after} />
    </QueryClientProvider>,
  )
const rowsShown = async () =>
  within(await screen.findByRole('table', { name: 'Transfers' }))
    .getAllByRole('row')
    .slice(1)
const hrefs = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'))

it('keeps a failed attempt and its late retry apart', async () => {
  read.mockResolvedValue(
    page({
      rows: [
        row({
          id: 'e1',
          outcome: 'failed',
          error: 'timed out',
          sha256: null,
          capture: 'no_digest',
        }),
        row({ id: 'e2', late: true, seen_before: true }),
      ],
    }),
  )
  show()
  const [failed, retry] = await rowsShown()
  expect(failed.textContent).toContain('Reported as failed')
  expect(failed.textContent).toContain('timed out')
  expect(failed.textContent).toContain('No content')
  expect(failed.textContent).not.toContain('Reported late')
  // The address is text: the only link is the event.
  expect(failed.textContent).toContain(URL_TEXT)
  expect(hrefs(failed)).toEqual(['/events/e1'])

  expect(retry.textContent).toContain('Reported as completed')
  expect(retry.textContent).toContain('Reported late')
  expect(retry.textContent).toContain('The session had closed at')
  expect(retry.textContent).toContain('The sensor already had this file')
  expect(hrefs(retry)).toEqual(['/events/e2', `/payloads/${'a'.repeat(64)}`])
})

it('tells a missing file from a failed transfer, and links only stored content', async () => {
  read.mockResolvedValue(
    page({
      rows: [
        row({ id: 'e1', capture: 'absent' }),
        row({ id: 'e2', capture: 'truncated' }),
        row({ id: 'e3', sha256: null, capture: 'no_digest' }),
        row({
          id: 'e4',
          direction: 'upload',
          url: null,
          name: 'a.sh',
          destination: '/tmp/a.sh',
        }),
      ],
    }),
  )
  show()
  const [absent, cut, bare, upload] = await rowsShown()
  expect(absent.textContent).toContain('Reported as completed')
  expect(absent.textContent).toContain('File missing from the store')
  expect(hrefs(absent)).toEqual(['/events/e1'])
  expect(cut.textContent).toContain('File stored, cut short')
  expect(hrefs(cut)).toHaveLength(2)
  expect(bare.textContent).toContain('Reported without a checksum')
  expect(upload.textContent).toContain('Upload')
  expect(upload.textContent).toContain('Name: a.sh')
  expect(upload.textContent).toContain('Saved as: /tmp/a.sh')
})

it('shows the counts of the backend, not of the page, and pages on', async () => {
  read.mockResolvedValue(
    page(
      { rows: [row({})], next: 'c3' },
      {
        attempts: 123,
        completed: 100,
        failed: 23,
        late: 4,
        distinct_content: 21,
        replayed: 2,
        terminal_logs: 1,
      },
    ),
  )
  show('c2')
  expect(
    await screen.findByText(
      'Attempts: 123. Completed: 100, failed: 23, reported late: 4. Different files: 21.',
    ),
  ).toBeTruthy()
  expect(screen.getByText(/not counted: 2\./)).toBeTruthy()
  expect(screen.getByText(/terminal recordings.*: 1\./)).toBeTruthy()
  expect(read.mock.calls).toEqual([[ID, 'c2']])
  const here = `/sessions/${ID}/downloads`
  const link = (name: string) =>
    screen.getByRole('link', { name }).getAttribute('href')
  expect(link('Next page of transfers')).toBe(`${here}?after=c3`)
  expect(link('First page of transfers')).toBe(here)
})

it('names the session of a row when the page is of a shared id', async () => {
  read.mockResolvedValue(page({ rows: [row({ session: 'dddd00000002' })] }))
  show()
  const [other] = await rowsShown()
  expect(hrefs(other)).toContain('/sessions/dddd00000002')
})

it('tells loading, empty, cut short, unsupported and failed apart', async () => {
  read.mockResolvedValueOnce(page({ truncated: true }))
  const first = show()
  expect(first.container.querySelector('[aria-busy="true"]')).toBeTruthy()
  expect(await screen.findByText(/No download or upload/)).toBeTruthy()
  expect(screen.getByText('Not every report was read')).toBeTruthy()
  first.unmount()

  read.mockResolvedValueOnce(null)
  const second = show()
  expect(
    await screen.findByText(/has no transfer history for this session/),
  ).toBeTruthy()
  expect(screen.queryByText(/No download or upload/)).toBeNull()
  second.unmount()

  read.mockRejectedValueOnce(new Error('down')).mockResolvedValue(page({}))
  show()
  expect(await screen.findByText('The transfers did not load')).toBeTruthy()
  expect(screen.queryByText(/No download or upload/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/No download or upload/)).toBeTruthy()
})
