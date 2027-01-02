// @vitest-environment jsdom
// APIARY#4683, apiary-dashboard#714: personal settings open from the
// operator's preferences and what the shell holds. The administration read
// is never asked, so its failure cannot keep them from opening.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFERENCES_WIRE, preferences } from '#/data/adapters/settings'
import { SettingsDialog } from './SettingsDialog'
import type { PaneId } from './SettingsDialog'

const reads = vi.hoisted(() => ({ preferences: vi.fn(), settings: vi.fn() }))
const save = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ admin: true }))

vi.mock('#/data/resources', async (actual) => ({
  ...(await actual<object>()),
  preferencesQuery: () => ({
    queryKey: ['preferences'],
    queryFn: reads.preferences,
  }),
  settingsQuery: () => ({ queryKey: ['settings'], queryFn: reads.settings }),
  alertDeliveryQuery: () => ({
    queryKey: ['alertDelivery'],
    queryFn: () => null,
  }),
}))
vi.mock('#/lib/session', () => ({
  useIsAdmin: () => session.admin,
  useSessionUser: () => ({
    name: 'Ada',
    email: '',
    roles: [session.admin ? 'admin' : 'viewer'],
  }),
  useShellConfig: () => ({
    links: { accountConsole: '' },
    behavior: { refreshIntervalOptions: [30, 60] },
  }),
}))
vi.mock('#/lib/mutation', () => ({
  useDataMutation: () => ({ mutateAsync: save, isPending: false }),
}))
vi.mock('@tanstack/react-router', async (actual) => ({
  ...(await actual<object>()),
  useNavigate: () => vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
})

const open = (pane: PaneId) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <SettingsDialog pane={pane} onPane={() => {}} onClose={() => {}} />
    </QueryClientProvider>,
  )

describe.each([true, false])('SettingsDialog, administrator: %s', (admin) => {
  it('keeps a saved interval outside the choices and saves nothing', async () => {
    session.admin = admin
    reads.settings.mockRejectedValue(new Error('administration is down'))
    reads.preferences.mockResolvedValue({
      ...preferences(DEFAULT_PREFERENCES_WIRE),
      refreshSeconds: 45,
    })
    open('time')
    expect((await screen.findAllByText('45 seconds')).length).toBeGreaterThan(0)
    expect(reads.settings).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })
})

it('saves a changed interval once', async () => {
  // The save waits for the typing to stop; the clock is moved there instead
  // of sitting the wait out.
  vi.useFakeTimers({ shouldAdvanceTime: true })
  session.admin = true
  save.mockResolvedValue(undefined)
  reads.preferences.mockResolvedValue({
    ...preferences(DEFAULT_PREFERENCES_WIRE),
    autoRefresh: true,
    refreshSeconds: 45,
  })
  open('time')
  fireEvent.click((await screen.findAllByText('45 seconds'))[0])
  fireEvent.click(await screen.findByRole('option', { name: '1 minute' }))
  await act(() => vi.advanceTimersByTimeAsync(2000))
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0]?.[0]).toMatchObject({ refreshSeconds: 60 })
  expect(reads.settings).not.toHaveBeenCalled()
})

it('says so when the preferences cannot be read', async () => {
  session.admin = true
  reads.preferences.mockRejectedValue(new Error('down'))
  open('appearance')
  expect(await screen.findByText('Settings could not be read')).toBeTruthy()
  expect(reads.settings).not.toHaveBeenCalled()
})
