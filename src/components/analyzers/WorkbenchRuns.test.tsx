// @vitest-environment jsdom
// A sandbox analyzer has one name in the dashboard and another per route in
// the backend, which knows only its own.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { WorkbenchRun } from '#/data/types'
import { WorkbenchRuns } from './WorkbenchRuns'

const setChild = vi.hoisted(() => vi.fn<(vars: unknown) => Promise<unknown>>())
vi.mock('#/data/writes', async (original) => ({
  ...(await original<object>()),
  setRunChildWrite: () => ({
    write: setChild,
    invalidates: [],
    reloadRoutes: false,
  }),
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
}))
vi.mock('#/lib/session', () => ({
  useIsAdmin: () => true,
  useSession: () => ({ username: 'xore' }),
}))

afterEach(cleanup)

const run = {
  id: 'run_1',
  hash: 'a'.repeat(64),
  payloadKind: 'PE',
  owner: 'xore',
  state: 'failed',
  createdAt: '2026-12-27T10:00:00Z',
  comparison: { id: 'cmp_1', label: 'Longer' },
  children: [
    {
      analyzerId: 'sandbox',
      analyzerWire: 'windows-sandbox',
      label: 'Windows sandbox',
      state: 'failed',
      retryable: true,
      cancelable: false,
      options: {},
      attempts: 1,
      updatedAt: '2026-12-27T10:00:00Z',
    },
  ],
} as unknown as WorkbenchRun

it("retries an analyzer by the backend's name and leads to the comparison", async () => {
  setChild.mockResolvedValue(null)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WorkbenchRuns runs={[run]} />
    </QueryClientProvider>,
  )
  expect(
    screen
      .getByRole('link', { name: 'Longer of a comparison' })
      .getAttribute('href'),
  ).toBe('/analysis/compare/cmp_1')
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }))
  await waitFor(() =>
    expect(setChild.mock.calls[0][0]).toEqual([
      'run_1',
      'windows-sandbox',
      'retry',
    ]),
  )
})
