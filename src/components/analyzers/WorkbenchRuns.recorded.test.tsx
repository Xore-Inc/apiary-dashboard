// @vitest-environment jsdom
// Two sandbox analyzers of one run, from the backend's recorded answer: each
// row keeps its own state, error and action when the list comes back in
// another order (#967).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workbenchRuns } from '#/data/adapters/evidence'
import list from '../../../contracts/backend/recorded/current/workbench-run-list.two-sandboxes.json'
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
  useSession: () => ({ username: 'operator' }),
}))
afterEach(cleanup)

const GHOSTS = 'Windows sandbox (WAN-permitted, GHOSTS)'
const row = (name: string) =>
  screen.getByText(name).closest('li') as HTMLElement

it('keeps each sandbox row its own when the order turns', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  setChild.mockRejectedValue(new Error('the run could not be changed'))
  const client = new QueryClient()
  const [run] = workbenchRuns(list)
  const page = (children: typeof run.children) => (
    <QueryClientProvider client={client}>
      <WorkbenchRuns runs={[{ ...run, children }]} />
    </QueryClientProvider>
  )
  const view = render(page(run.children))
  fireEvent.click(within(row(GHOSTS)).getByRole('button', { name: /Retry/ }))
  await waitFor(() =>
    expect(within(row(GHOSTS)).getByText('Not changed')).toBeTruthy(),
  )

  view.rerender(page([...run.children].reverse()))

  expect(within(row(GHOSTS)).getByText('Not changed')).toBeTruthy()
  expect(within(row('Windows sandbox')).queryByText('Not changed')).toBeNull()
  expect(
    within(row('Windows sandbox')).queryByRole('button', { name: /Retry/ }),
  ).toBeNull()
  setChild.mockResolvedValue(null)
  fireEvent.click(
    within(row('Windows sandbox')).getByRole('button', { name: /Cancel/ }),
  )
  await waitFor(() =>
    expect(setChild.mock.lastCall![0]).toEqual([
      'run_recorded',
      'windows-sandbox',
      'cancel',
    ]),
  )
  expect(errors.mock.calls.join('\n')).not.toContain('same key')
  errors.mockRestore()
})
