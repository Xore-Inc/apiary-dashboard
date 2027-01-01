// @vitest-environment jsdom
// While another run loads, the drop-down stays and nothing of the last run
// does (#683): its actions would act on the wrong run.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PayloadRunsView } from './PayloadRunsView'

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
}))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => false }))
// The run's attempts are read beside it (#941, RunAttempts.test.tsx).
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getWorkbenchRun: () => Promise.resolve({ id: 'run_a', children: [] }),
}))

afterEach(cleanup)

const page = {
  selected: 'run_a',
  options: [
    { value: 'run_a', label: 'First run' },
    { value: 'run_b', label: 'Second run' },
  ],
  scope_text: 'Your runs.',
  notice: 'A notice about the first run.',
  run: {
    id: 'run_a',
    title: 'Run of the first',
    facts: [],
    children: [],
  },
}
const view = (run: string, isPlaceholderData: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PayloadRunsView
        hash={'a'.repeat(64)}
        run={run}
        runs={{ read: { isPlaceholderData, data: page }, page } as never}
      />
    </QueryClientProvider>,
  )

it('shows the run that was read', () => {
  view('run_a', false)
  expect(screen.getByText('Run of the first')).toBeTruthy()
})

it('shows the chosen run in the drop-down and nothing of the last one', () => {
  view('run_b', true)
  expect(screen.getByRole('combobox', { name: 'Run' }).textContent).toContain(
    'Second run',
  )
  expect(screen.queryByText('Run of the first')).toBeNull()
  expect(screen.queryByText(page.notice)).toBeNull()
})

it('leads back to the comparison a run is one half of (APIARY#4674)', () => {
  const half = {
    ...page,
    run: {
      ...page.run,
      comparison_href: '/analysis/compare/cmp_1',
      comparison_label: 'Longer of a comparison',
    },
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PayloadRunsView
        hash={'a'.repeat(64)}
        run="run_a"
        runs={
          {
            read: { isPlaceholderData: false, data: half },
            page: half,
          } as never
        }
      />
    </QueryClientProvider>,
  )
  expect(
    screen
      .getByRole('link', { name: 'Longer of a comparison' })
      .getAttribute('href'),
  ).toBe('/analysis/compare/cmp_1')
})
