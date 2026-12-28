// @vitest-environment jsdom
// APIARY#4694: the audit pane says when records are not being written and how
// far back the kept ones go.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { auditHealth } from '#/data/adapters/settings'
import { AdminPanelView } from './SettingsDialog'
import type { SettingsData } from '#/data/types'

vi.mock('#/lib/session', () => ({
  useIsAdmin: () => true,
  useSessionUser: () => ({ name: 'Ada', email: '', roles: ['admin'] }),
  useShellConfig: () => ({
    links: { accountConsole: '' },
    behavior: { refreshIntervalOptions: [30] },
  }),
}))
vi.mock('#/lib/mutation', () => ({
  useDataMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@tanstack/react-router', async (actual) => ({
  ...(await actual<object>()),
  useNavigate: () => vi.fn(),
}))
vi.mock('#/lib/useUnsavedGuard', () => ({
  useUnsavedGuard: () => ({ status: 'idle' }),
}))

afterEach(cleanup)

const show = (health: Parameters<typeof auditHealth>[0]['health']) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminPanelView
        pane="audit"
        initial={
          {
            audit: [],
            auditHealth: auditHealth({ events: [], health }),
            preferences: {},
          } as unknown as SettingsData
        }
      />
    </QueryClientProvider>,
  )

describe('the audit pane', () => {
  it('says that records are not being written', () => {
    show({
      degraded: true,
      failed: 3,
      last_failed_at: '2026-12-27T10:00:00Z',
      oldest_record_at: '2026-12-01T10:00:00Z',
    })
    expect(screen.getByText('Audit records are not being written')).toBeTruthy()
    expect(screen.getByText(/3 lost since the service started/)).toBeTruthy()
    expect(screen.getByText(/The kept records go back to/)).toBeTruthy()
  })

  it('says so before anything was lost', () => {
    show({
      degraded: true,
      failed: 0,
      last_failed_at: null,
      oldest_record_at: null,
    })
    expect(
      screen.getByText('The audit file takes no writes right now.'),
    ).toBeTruthy()
  })

  it('stays quiet while they are, and with a backend that says nothing', () => {
    show({
      degraded: false,
      failed: 0,
      last_failed_at: null,
      oldest_record_at: null,
    })
    expect(screen.queryByText(/not be.*written/)).toBeNull()
    cleanup()
    show(undefined)
    expect(screen.queryByText(/kept records/)).toBeNull()
  })
})
