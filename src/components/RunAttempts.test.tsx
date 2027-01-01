// @vitest-environment jsdom
// apiary-dashboard#941: a clean-up that failed stands above the run and never
// reads as a failed analysis; every attempt is listed, the newest on top.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RunAttemptWire } from '#/data/contracts/evidence'
import { PayloadRunsView } from './PayloadRunsView'

const read = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
  useHydrated: () => true,
}))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => false }))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  workbenchRunQuery: (id: string) => ({
    queryKey: ['getWorkbenchRun', id],
    queryFn: () => read(id),
    retry: false,
  }),
}))

beforeEach(() => {
  read.mockReset()
})
afterEach(cleanup)

const attempt = (over: Partial<RunAttemptWire>): RunAttemptWire => ({
  analyzer_id: 'linux-sandbox',
  number: 1,
  queued_at: '2026-12-27T14:00:00Z',
  started_at: '2026-12-27T14:01:00Z',
  started_source: 'host',
  finished_at: '2026-12-27T14:05:00Z',
  finished_source: 'host',
  state: 'completed',
  admission: {
    policy: 'admission-1',
    observed_at: '2026-12-27T13:59:00Z',
    observation: 'fresh',
    isolation: 'passed',
    decision: 'admitted',
  },
  cleanup: { state: 'passed', checked_at: '2026-12-27T14:06:00Z' },
  ...over,
})
const child = (analyzer_id: string, label: string) => ({
  analyzer_id,
  label,
  state: 'completed',
  summary: '',
  detail: '',
  result_href: '',
  result_label: '',
  workspace_href: '',
  workspace_label: '',
  sandbox: false,
})
const page = (id: string) => ({
  selected: id,
  options: [{ value: id, label: id }],
  scope_text: '',
  notice: '',
  run: {
    id,
    title: `Title of ${id}`,
    facts: [],
    children: [child('linux-sandbox', 'Linux sandbox'), child('cape', 'CAPE')],
  },
})
const client = () => new QueryClient()
const view = (id: string, isPlaceholderData = false, queries = client()) => (
  <QueryClientProvider client={queries}>
    <PayloadRunsView
      hash={'a'.repeat(64)}
      run={id}
      runs={
        { read: { isPlaceholderData, data: page(id) }, page: page(id) } as never
      }
    />
  </QueryClientProvider>
)
const table = () => screen.findByRole('table', { name: 'Attempts' })
const rowsShown = async () =>
  within(await table())
    .getAllByRole('row')
    .slice(1)

const FAILED = 'The guest was not confirmed clean after the run'
const UNMEASURED = 'Whether the guest was cleaned up was not measured'

it('warns above the run of an earlier attempt, beside a completed analysis', async () => {
  read.mockResolvedValue({
    attempts: [
      attempt({
        state: 'timed_out',
        reason: 'no result in time',
        cleanup: { state: 'failed', reason: 'not confirmed: disk reset' },
      }),
      attempt({
        analyzer_id: 'cape',
        cleanup: {
          state: 'unmeasured',
          reason: 'this route does not report its clean-up',
        },
      }),
      attempt({ number: 2 }),
    ],
  })
  render(view('run_a'))
  const notice = await screen.findByText(FAILED)
  const line = screen.getByText(
    'Linux sandbox, attempt 1: not confirmed: disk reset',
  )
  expect(screen.getByText(UNMEASURED)).toBeTruthy()
  expect(
    screen.getByText(
      'CAPE, attempt 1: this route does not report its clean-up',
    ),
  ).toBeTruthy()
  // Before the run's own panel, so on its first screen.
  const title = screen.getByText('Title of run_a')
  for (const element of [notice, line])
    expect(
      element.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

  const [second, cape, first] = await rowsShown()
  expect(second.textContent).toContain('Attempt 2')
  expect(second.textContent).toContain('completed')
  expect(second.textContent).toContain('Clean-up confirmed')
  expect(cape.textContent).toContain('CAPE')
  expect(cape.textContent).toContain('completed')
  expect(cape.textContent).toContain('Clean-up not measured')
  expect(first.textContent).toContain('Attempt 1')
  expect(first.textContent).toContain('timed_out')
  expect(first.textContent).toContain('no result in time')
  expect(first.textContent).toContain('Clean-up not confirmed')
})

it('shows times and the check before the start as they were recorded', async () => {
  read.mockResolvedValue({
    attempts: [
      attempt({
        started_source: 'observed',
        finished_at: undefined,
        finished_source: undefined,
        state: undefined,
        admission: {
          policy: 'admission-1',
          observation: 'stale',
          isolation: 'unmeasured',
          decision: 'admitted',
        },
        cleanup: { state: '' },
      }),
    ],
  })
  render(view('run_a'))
  const text = (await table()).textContent
  for (const part of [
    'Not finished',
    'First seen then',
    'Admitted',
    'Isolation check before the start: not measured',
    'The last check was too old to count',
    'Not recorded',
  ])
    expect(text).toContain(part)
  expect(screen.queryByText(FAILED)).toBeNull()
  expect(screen.queryByText(UNMEASURED)).toBeNull()
})

it('raises no alarm while a receipt is pending or none is needed', async () => {
  read.mockResolvedValue({
    attempts: [
      attempt({ cleanup: { state: 'pending', reason: 'waiting' } }),
      attempt({ analyzer_id: 'cape', cleanup: { state: 'not_applicable' } }),
    ],
  })
  render(view('run_a'))
  const text = (await table()).textContent
  expect(text).toContain('Clean-up check pending')
  expect(text).toContain('No clean-up needed')
  expect(screen.queryByText(FAILED)).toBeNull()
  expect(screen.queryByText(UNMEASURED)).toBeNull()
})

it('makes nothing up for a run from before the records', async () => {
  read.mockResolvedValue({})
  render(view('run_a'))
  expect(await screen.findByText(/No record of the single/)).toBeTruthy()
  expect(screen.queryByText(FAILED)).toBeNull()
})

it('says that the outcome is not known when the attempts do not load', async () => {
  read.mockRejectedValueOnce(new Error('down')).mockResolvedValue({})
  render(view('run_a'))
  expect(await screen.findByText('The attempts did not load')).toBeTruthy()
  expect(screen.getByText(/is not known here/)).toBeTruthy()
  expect(screen.getByText('Title of run_a')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/No record of the single/)).toBeTruthy()
})

it('never shows one run’s warning over another run', async () => {
  read.mockImplementation((id: string) =>
    id === 'run_a'
      ? Promise.resolve({
          attempts: [attempt({ cleanup: { state: 'failed', reason: 'x' } })],
        })
      : new Promise(() => {}),
  )
  const queries = client()
  const { rerender } = render(view('run_a', false, queries))
  expect(await screen.findByText(FAILED)).toBeTruthy()
  // Another run is chosen: first its page loads, then its attempts.
  rerender(view('run_a', true, queries))
  expect(screen.queryByText(FAILED)).toBeNull()
  rerender(view('run_b', false, queries))
  expect(screen.queryByText(FAILED)).toBeNull()
  expect(read.mock.calls).toEqual([['run_a'], ['run_b']])
})
