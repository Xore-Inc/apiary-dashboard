// @vitest-environment jsdom
// apiary-dashboard#725: the bundle that is downloaded is the one that was
// shown, and nothing else ever takes its place.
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
import type { RunHandoffWire } from '#/data/contracts/evidence'
import { RunDownloads } from './RunDownloads'

const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  runHandoffQuery: (...args: unknown[]) => ({
    queryKey: ['getRunHandoff', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const PLAN_A = 'a'.repeat(64)
const PLAN_B = 'b'.repeat(64)
const ZIP = '/api/run-zip/sandbox/linux-1'
const plan = (id: string, hashes = 3): RunHandoffWire => ({
  schema: 'apiary.run-handoff/1',
  profile: 'internal-handoff',
  revision: 1,
  plan: id,
  run: { kind: 'sandbox', id: 'linux-1' },
  files: [
    {
      path: 'report/report.txt',
      bytes: 2048,
      sha256: 'c'.repeat(64),
      what: 'The report as text',
    },
  ],
  categories: [
    {
      category: 'indicator-hashes',
      state: 'included',
      count: hashes,
      reason: 'listed',
    },
    {
      category: 'indicator-domains',
      state: 'review',
      count: 1,
      reason: 'may-be-an-internal-name',
    },
    {
      category: 'captures',
      state: 'omitted',
      count: null,
      reason: 'never-in-this-profile',
    },
    { category: 'later-kind', state: 'later', count: 2, reason: 'later-why' },
  ],
  integrity: 'It does not make the file confidential.',
})

const answer = vi.fn<(url: string) => Response>()
const saved: string[] = []
const zip = () =>
  new Response('PK', { headers: { 'content-type': 'application/zip' } })

beforeEach(() => {
  session.isAdmin = true
  saved.length = 0
  read.mockReset()
  read.mockResolvedValue(plan(PLAN_A))
  answer.mockReset()
  answer.mockImplementation(zip)
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(answer(url))),
  )
  URL.createObjectURL = () => 'blob:test'
  URL.revokeObjectURL = () => undefined
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download)
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RunDownloads kind="sandbox" id="linux-1" zipHref={ZIP} />
    </QueryClientProvider>,
  )
const button = () =>
  screen.findByRole('button', { name: /^Download the small bundle/ })
const asked = () => answer.mock.calls.map(([url]) => url)
const url = (id: string) => `/api/run-handoff/sandbox/linux-1?plan=${id}`

it('shows the scope first and fetches no file by itself', async () => {
  show()
  const table = await screen.findByRole('table', {
    name: 'What is included and left out',
  })
  const [hashes, domains, captures, later] = within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)
  expect(hashes).toMatch(/Hashes.*Included.*3/)
  expect(domains).toMatch(/Left out, to be reviewed.*1.*internal name/)
  expect(captures).toMatch(/Captures.*Left out.*Not counted/)
  // Something the page has no words for is shown, not dropped.
  expect(later).toMatch(/later-kind.*later.*2.*later-why/)
  expect(
    within(screen.getByRole('table', { name: 'Files' })).getByText('2 KB'),
  ).toBeTruthy()
  expect(screen.getByText(/does not make the file confidential/)).toBeTruthy()
  // The small bundle stands before the full archive, which is named as such.
  expect(
    screen
      .getByText('Small bundle: report only')
      .compareDocumentPosition(
        screen.getByText('Full archive: all data of the run'),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(
    screen
      .getByRole('link', { name: 'Download all data (zip)' })
      .getAttribute('href'),
  ).toBe(ZIP)
  expect(asked()).toEqual([])
})

it('downloads the plan that is shown', async () => {
  show()
  fireEvent.click(await button())
  expect(await screen.findByText(/^Downloaded with the contents/)).toBeTruthy()
  expect(asked()).toEqual([url(PLAN_A)])
  expect(saved).toEqual(['sandbox-linux-1-handoff.zip'])
})

it('asks again when the plan changed, and only then downloads the new one', async () => {
  read.mockResolvedValueOnce(plan(PLAN_A)).mockResolvedValue(plan(PLAN_B, 9))
  answer.mockImplementationOnce(() => new Response('changed', { status: 409 }))
  show()
  fireEvent.click(await button())
  expect(await screen.findByText('The contents changed')).toBeTruthy()
  expect(saved).toEqual([])
  expect(screen.getByRole('cell', { name: '9' })).toBeTruthy()
  // Not yet confirmed: the button does nothing.
  fireEvent.click(await button())
  expect(asked()).toEqual([url(PLAN_A)])

  fireEvent.click(screen.getByRole('button', { name: 'Use the new contents' }))
  fireEvent.click(await button())
  await waitFor(() => expect(saved).toHaveLength(1))
  expect(asked()).toEqual([url(PLAN_A), url(PLAN_B)])
})

it.each([
  [403, 'Admin role required.'],
  [404, 'no longer has this run'],
  [502, 'could not be built'],
])(
  'saves nothing on a %i and never asks for the archive',
  async (status, why) => {
    answer.mockImplementation(() => new Response('no', { status }))
    show()
    fireEvent.click(await button())
    expect(
      await screen.findByText('The small bundle was not downloaded'),
    ).toBeTruthy()
    expect(screen.getByText(new RegExp(why))).toBeTruthy()
    expect(saved).toEqual([])
    expect(asked()).toEqual([url(PLAN_A)])
  },
)

it('saves nothing that is not a zip, such as a sign-in page', async () => {
  answer.mockImplementation(
    () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
  )
  show()
  fireEvent.click(await button())
  expect(await screen.findByText(/could not be built/)).toBeTruthy()
  expect(saved).toEqual([])
})

it('offers only the full archive where the backend has no small bundle', async () => {
  read.mockResolvedValue(null)
  show()
  expect(await screen.findByText(/offers no small bundle/)).toBeTruthy()
  expect(
    screen.queryByRole('button', { name: /^Download the small bundle/ }),
  ).toBeNull()
  expect(
    screen.getByRole('link', { name: 'Download all data (zip)' }),
  ).toBeTruthy()
})

it('offers no download without a preview', async () => {
  read.mockRejectedValue(new Error('down'))
  show()
  expect(await screen.findByText('The preview did not load')).toBeTruthy()
  expect(
    screen.queryByRole('button', { name: /^Download the small bundle/ }),
  ).toBeNull()
})

it('asks for nothing and offers nothing to a viewer', () => {
  session.isAdmin = false
  show()
  expect(screen.getByText('For administrators')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  expect(read).not.toHaveBeenCalled()
})
