// @vitest-environment jsdom
// The watchlist's Updates tab (#728): only what is chosen is marked as read,
// a viewer changes nothing, and a filter is shown in words before it is saved.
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
import { RunUpdates } from './RunUpdates'

const calls = vi.hoisted(() => ({
  list: vi.fn(),
  updates: vi.fn(),
  preview: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  mark: vi.fn(),
  navigate: vi.fn(),
  admin: true,
}))
vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'UTC' }))
vi.mock('#/lib/session', async (original) => ({
  ...(await original<object>()),
  useIsAdmin: () => calls.admin,
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => calls.navigate,
  useRouter: () => ({ invalidate: vi.fn() }),
}))
vi.mock('#/components/PageFrame', () => ({
  PageFrame: (props: {
    actions: React.ReactNode
    children: React.ReactNode
  }) => (
    <main>
      {props.actions}
      {props.children}
    </main>
  ),
}))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getRunSubscriptions: calls.list,
  getRunUpdates: calls.updates,
  getRunSubscriptionPreview: calls.preview,
  saveRunSubscription: calls.save,
  deleteRunSubscription: calls.remove,
  markRunUpdatesRead: calls.mark,
}))

const filter = {
  scope: 'own',
  payload_sha256: '',
  payload_kind: '',
  analyzer_id: '',
  outcome: 'failed',
  tag: '',
}
const followed = {
  subscriptions: [
    {
      id: 'sub_1',
      name: 'Failures',
      revision: 1,
      filter,
      filter_text: 'your runs that end as failed',
      paused: false,
      state: 'active',
      state_label: 'Active',
      state_text: 'A run is delivered when it finishes.',
      since_text: 'Runs that finish after 27 Dec, 10:00 UTC',
      unread: 2,
      total: 3,
      unread_text: '2',
    },
  ],
  unread: 2,
  unread_text: '2',
  empty_text: 'You follow no runs yet.',
  options: {
    scopes: [{ value: 'own', label: 'My runs' }],
    analyzers: [{ value: 'cape', label: 'CAPE sandbox' }],
    outcomes: [{ value: 'failed', label: 'Failed' }],
    max: 20,
    kept_text: 'Updates are kept for 90 days.',
  },
}
const update = (id: string, target: string, unread: boolean) => ({
  id,
  subscription_id: 'sub_1',
  subscription: 'Failures',
  why: 'your runs that end as failed',
  older_filter: false,
  run_id: `run_${id}`,
  href: `/payloads/${target}/runs?run=run_${id}`,
  target,
  analyzers: 'CAPE sandbox',
  outcome: 'failed',
  outcome_text: 'Failed',
  matched: '27 Dec, 12:00:00 UTC',
  unread,
})
const inbox = {
  // Two of the same moment, and one read before.
  rows: [
    update('u1', 'aaa', true),
    update('u2', 'bbb', true),
    update('u3', 'ccc', false),
  ],
  pager: { page: 1, pages: 1, total: 3, size: 25 },
  note: '',
  empty_text: 'Nothing yet.',
}

beforeEach(() => {
  for (const call of Object.values(calls))
    if (typeof call === 'function') call.mockReset()
  calls.admin = true
  calls.list.mockResolvedValue(followed)
  calls.updates.mockResolvedValue(inbox)
  calls.mark.mockResolvedValue({ marked: 1 })
  calls.save.mockResolvedValue({ id: 'sub_1', revision: 2 })
  calls.remove.mockResolvedValue({ deleted: 'sub_1' })
  calls.preview.mockResolvedValue({
    filter,
    filter_text: 'your runs with CAPE sandbox',
    starts_text: 'Starts when you save it.',
    cadence_text: 'A run is delivered when it finishes.',
    today: 4,
    today_text: '4 finished runs fit this today.',
  })
})
afterEach(cleanup)

const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RunUpdates search={{ view: 'updates' }} />
    </QueryClientProvider>,
  )
const sent = (call: ReturnType<typeof vi.fn>) => call.mock.calls[0].slice(0, 1)

it('marks the chosen update as read, and none by opening the list', async () => {
  view()
  const table = await screen.findByRole('table', { name: 'Updates' })
  expect(within(table).getAllByText('Unread')).toHaveLength(2)
  expect(calls.mark).not.toHaveBeenCalled()
  const button = screen.getByRole('button', { name: 'Mark selected as read' })
  fireEvent.click(
    within(table).getByRole('checkbox', { name: /Select the run of bbb/ }),
  )
  fireEvent.click(button)
  await waitFor(() => expect(calls.mark).toHaveBeenCalledTimes(1))
  expect(sent(calls.mark)).toEqual([['u2']])
})

it('gives a viewer the list and nothing to change', async () => {
  calls.admin = false
  view()
  const table = await screen.findByRole('table', { name: 'Updates' })
  expect(within(table).queryByRole('checkbox')).toBeNull()
  for (const name of [/Follow/, /Pause/, /Remove/, /Mark selected/])
    expect(screen.queryByRole('button', { name })).toBeNull()
})

it('says what a filter follows before it is saved', async () => {
  view()
  await screen.findByRole('table', { name: 'What you follow' })
  fireEvent.click(screen.getByRole('button', { name: 'Follow finished runs' }))
  fireEvent.change(await screen.findByRole('textbox', { name: /^Name/ }), {
    target: { value: 'CAPE' },
  })
  fireEvent.change(screen.getByRole('textbox', { name: /^Tag/ }), {
    target: { value: 'botnet' },
  })
  expect(calls.preview).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(
    await screen.findByText('4 finished runs fit this today.'),
  ).toBeTruthy()
  expect(calls.save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Follow' }))
  await waitFor(() => expect(calls.save).toHaveBeenCalledTimes(1))
  expect(sent(calls.save)).toEqual([
    {
      id: undefined,
      name: 'CAPE',
      filter: { ...filter, outcome: '', tag: 'botnet' },
      paused: false,
    },
  ])
})

it('pauses with the filter unchanged, and asks before it removes', async () => {
  view()
  fireEvent.click(await screen.findByRole('button', { name: 'Pause Failures' }))
  await waitFor(() => expect(calls.save).toHaveBeenCalledTimes(1))
  expect(sent(calls.save)).toEqual([
    { id: 'sub_1', name: 'Failures', filter, paused: true },
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Remove Failures' }))
  expect(calls.remove).not.toHaveBeenCalled()
  fireEvent.click(await screen.findByRole('button', { name: 'Stop following' }))
  await waitFor(() => expect(sent(calls.remove)).toEqual(['sub_1']))
})

it('shows no list and no zero when the read fails', async () => {
  calls.updates.mockRejectedValue(new Error('store down'))
  view()
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
})
