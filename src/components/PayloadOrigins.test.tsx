// @vitest-environment jsdom
// apiary-dashboard#664: every observation is its own row, each direction is one
// request with its own page, and a viewer asks for nothing.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DerivationRowWire } from '#/data/contracts/evidence'
import {
  PayloadOrigins,
  PayloadProducedBy,
  usePayloadOriginsPage,
} from './PayloadOrigins'
import type { OriginsSearch } from './PayloadOrigins'

const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => vi.fn(),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  derivationsQuery: (...args: unknown[]) => ({
    queryKey: ['getDerivations', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const HASH = 'a'.repeat(64)
const row = (over: Partial<DerivationRowWire>): DerivationRowWire => ({
  sha256: 'b'.repeat(64),
  kind: 'cape',
  run: 'b'.repeat(64),
  run_id: '',
  at: '2026-12-20T10:00:00Z',
  analyzer_version: '2.5',
  evidence: 'doc1',
  operation: 'dropped',
  name: 'x.dll',
  path: 'C:\\Temp\\x.dll',
  size: 2048,
  pid: 1234,
  process: '',
  reported_by: 'host',
  ...over,
})
type Page = {
  sha256?: string | null
  rows?: DerivationRowWire[]
  next?: string | null
  truncated?: boolean
}
const answers: Record<string, Page> = {}

beforeEach(() => {
  session.isAdmin = true
  answers.parents = {}
  answers.children = {}
  read.mockReset().mockImplementation((_hash: string, direction: string) =>
    Promise.resolve({
      sha256: HASH,
      direction,
      rows: [],
      next: null,
      truncated: false,
      ...answers[direction],
    }),
  )
})
afterEach(cleanup)

function Page({ search }: { search: OriginsSearch }) {
  const page = usePayloadOriginsPage(HASH, search)
  return <PayloadOrigins hash={HASH} search={search} page={page} />
}
const show = (search: OriginsSearch = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page search={search} />
    </QueryClientProvider>,
  )
const bodyRows = (table: HTMLElement) =>
  within(table).getAllByRole('row').slice(1)
const hrefs = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'))

it('shows both runs that produced one file, each with its evidence', async () => {
  answers.parents = {
    rows: [
      row({}),
      row({
        sha256: 'c'.repeat(64),
        kind: 'sandbox',
        run: 'browser-1',
        run_id: 'run_c',
        evidence: 'doc2',
        operation: 'downloaded',
        path: '',
        name: 'setup.exe',
        pid: null,
        size: null,
      }),
      row({
        sha256: null,
        kind: 'sandbox',
        run: 'browser-2',
        evidence: 'doc3',
      }),
    ],
  }
  show()
  const table = await screen.findByRole('table', { name: 'Produced by' })
  const [first, second, third] = bodyRows(table)
  expect(hrefs(first)).toEqual([
    `/payloads/${'b'.repeat(64)}`,
    `/reports/cape/${'b'.repeat(64)}`,
  ])
  expect(first.textContent).toContain('Process 1234')
  expect(hrefs(second)).toEqual([
    `/payloads/${'c'.repeat(64)}`,
    '/reports/sandbox/browser-1',
    `/payloads/${'c'.repeat(64)}/runs?run=run_c`,
  ])
  expect(second.textContent).toContain('No process recorded')
  expect(second.textContent).toContain('Not recorded')
  // A run that opened an address has no sample to link to.
  expect(hrefs(third)).toEqual(['/reports/sandbox/browser-2'])
})

it('keeps one name with two contents apart, and marks a self-copy', async () => {
  answers.children = {
    rows: [
      row({ sha256: 'd'.repeat(64) }),
      row({ sha256: 'e'.repeat(64) }),
      row({ sha256: HASH, same_as_parent: true }),
    ],
  }
  show()
  const table = await screen.findByRole('table', { name: 'Produced files' })
  expect(bodyRows(table)).toHaveLength(3)
  expect(within(table).getAllByText('C:\\Temp\\x.dll')).toHaveLength(3)
  expect(screen.getAllByText('Same content as this sample')).toHaveLength(1)
  // One hop: what those files produced is not asked for.
  expect(read).toHaveBeenCalledTimes(2)
})

it('asks once per direction and pages each on its own', async () => {
  answers.children = { rows: [row({})], next: 'c3' }
  show({ parents: 'p2', children: 'c2' })
  const next = await screen.findByRole('link', {
    name: /^Next page of files produced/,
  })
  expect(read.mock.calls).toEqual([
    [HASH, 'parents', 'p2'],
    [HASH, 'children', 'c2'],
  ])
  const base = `/payloads/${HASH}/origins`
  expect(next.getAttribute('href')).toBe(`${base}?parents=p2&children=c3`)
  expect(
    screen
      .getByRole('link', { name: /^First page of files produced/ })
      .getAttribute('href'),
  ).toBe(`${base}?parents=p2`)
  expect(screen.queryByRole('link', { name: /^Next page of runs/ })).toBeNull()
})

it('tells loading, empty, cut short, unmatchable and failed apart', async () => {
  answers.parents = { truncated: true }
  answers.children = { sha256: null }
  const { container, unmount } = show()
  expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(2)
  expect(screen.queryByText(/No recorded run/)).toBeNull()
  expect(await screen.findByText(/No recorded run produced/)).toBeTruthy()
  expect(screen.getByText('Not every run was read')).toBeTruthy()
  expect(screen.getByText(/known only by its MD5/)).toBeTruthy()
  expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(0)
  unmount()

  answers.children = {}
  read.mockRejectedValueOnce(new Error('store down'))
  show()
  expect(await screen.findByText('“Produced by” did not load')).toBeTruthy()
  // The other direction is not taken down with it.
  expect(await screen.findByText(/No run of this sample/)).toBeTruthy()
  expect(screen.queryByText(/No recorded run produced/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/No recorded run produced/)).toBeTruthy()
})

it('says what is not covered', () => {
  show()
  expect(screen.getByText(/Older runs recorded no checksums/)).toBeTruthy()
  expect(
    screen.getByText(/received from the web is not counted as a produced file/),
  ).toBeTruthy()
})

it('asks for nothing and shows no count to a viewer', () => {
  session.isAdmin = false
  show()
  expect(screen.getByText('For administrators')).toBeTruthy()
  expect(screen.queryByText('Produced by')).toBeNull()
  expect(read).not.toHaveBeenCalled()
})

it('marks a checksum the guest reported, and says what that means', async () => {
  answers.children = {
    rows: [
      row({ sha256: 'd'.repeat(64), evidence: 'host' }),
      row({
        sha256: 'e'.repeat(64),
        evidence: 'guest',
        operation: 'written',
        pid: null,
        process: 'C:\\Temp\\dropper.exe',
        reported_by: 'guest',
      }),
    ],
  }
  show()
  const table = await screen.findByRole('table', { name: 'Produced files' })
  const [host, guest] = bodyRows(table)
  expect(host.textContent).not.toContain('Reported by the guest')
  expect(guest.textContent).toContain('Reported by the guest')
  expect(guest.textContent).toContain('Written during the run')
  expect(guest.textContent).toContain('C:\\Temp\\dropper.exe')
  expect(screen.getByText(/the sample could have falsified it/)).toBeTruthy()
})

it('shows the producing runs on the page of a file that was never captured', async () => {
  answers.parents = { rows: [row({ reported_by: 'guest', pid: null })] }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PayloadProducedBy hash={HASH} />
    </QueryClientProvider>,
  )
  const table = await screen.findByRole('table', { name: 'Produced by' })
  const [only] = bodyRows(table)
  expect(only.textContent).toContain('C:\\Temp\\x.dll')
  expect(only.textContent).toContain('Reported by the guest')
  expect(only.textContent).toContain('2.0 KB')
  expect(screen.getByText('Never captured')).toBeTruthy()
  // One read, and only the direction that says where it came from.
  expect(read.mock.calls.map((call) => call[1])).toEqual(['parents'])
})
