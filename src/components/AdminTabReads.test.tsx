// @vitest-environment jsdom
// APIARY#4683: a tab of the administration page asks for its own parts, a tab
// that shows none asks for nothing, and no panel reads a part it did not name.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { settingsData } from '#/data/adapters/settings'
import type { SettingsData, SettingsPart } from '#/data/types'
import { AdminPanelView } from './SettingsDialog'
import { ADMIN_PANES, partsOf } from './settings/registry'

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
vi.mock('./settings/AlertDeliveryPanel', () => ({
  AlertDeliveryPanel: () => <p>alert delivery</p>,
}))

afterEach(cleanup)

const FIELDS: Record<SettingsPart, (keyof SettingsData)[]> = {
  config: ['config', 'configSet'],
  users: ['users'],
  history: ['history'],
  audit: ['audit', 'auditHealth'],
  services: ['services'],
  reporter: ['reporter'],
  storage: ['storage'],
  templates: ['reportTemplates'],
}
const whole = settingsData({
  user: { name: 'Ada', email: '', roles: ['admin'] },
  config: { revision: 1, payload: {} },
  templates: [],
  users: { users: [] },
  preferences: {},
  services: { available: true, services: [] },
  history: { entries: [] },
  audit: { events: [] },
  reporter: { available: false },
  storage: {
    cluster_status: 'green',
    index_count: 0,
    doc_count: 0,
    store_bytes: 0,
  },
} as unknown as Parameters<typeof settingsData>[0])

it.each(ADMIN_PANES.map((pane) => pane.id))(
  'the tab %s reads only the parts it names',
  (pane) => {
    const parts = partsOf(pane)
    const named = new Set<string>((parts ?? []).flatMap((part) => FIELDS[part]))
    const foreign: string[] = []
    const watched = new Proxy(whole, {
      get(target, key) {
        if (typeof key === 'string' && key in target && !named.has(key))
          foreign.push(key)
        return Reflect.get(target, key)
      },
    })
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <AdminPanelView pane={pane} initial={parts && watched} />
      </QueryClientProvider>,
    )
    expect(container.textContent).not.toBe('')
    expect(foreign).toEqual([])
  },
)

it('asks for nothing where a tab only links or has reads of its own', () => {
  for (const pane of [
    'canarytokens',
    'dead-letters',
    'alert-delivery',
  ] as const)
    expect(partsOf(pane)).toBeUndefined()
})
