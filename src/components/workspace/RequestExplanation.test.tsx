// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RequestExplanation } from './RequestExplanation'

const calls = vi.hoisted(() => ({ read: vi.fn(), ask: vi.fn() }))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getRequestExplanation: calls.read,
  requestExplanation: calls.ask,
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ invalidate: () => Promise.resolve() }),
}))
vi.mock('#/lib/session', () => ({
  useShellConfig: () => ({ presentation: { aiDisclaimer: '' } }),
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RequestExplanation
        runId="run_1"
        analyzer="windows-sandbox"
        request="f#1"
      />
    </QueryClientProvider>,
  )

it('asks only on a click, naming the request and nothing else', async () => {
  calls.read.mockResolvedValue({ job: null, used: 0, limit: 25 })
  calls.ask.mockResolvedValue({ job: null, used: 1, limit: 25 })
  show()
  const button = await screen.findByRole('button', {
    name: 'Explain with the local model',
  })
  expect(calls.ask).not.toHaveBeenCalled()
  fireEvent.click(button)
  await waitFor(() =>
    expect(calls.ask).toHaveBeenCalledWith('run_1', 'windows-sandbox', 'f#1'),
  )
  // The job is read again, or the waiting state would never start.
  await waitFor(() => expect(calls.read).toHaveBeenCalledTimes(2))
})

it('shows a finished explanation as model-written, without a second ask', async () => {
  calls.read.mockResolvedValue({
    job: {
      status: 'completed',
      model: 'm',
      requested_at: '2026-12-26T00:00:00Z',
      finished_at: '2026-12-26T00:01:00Z',
      error: null,
      result: { explanation: 'It posts a login.' },
    },
    used: 1,
    limit: 25,
  })
  show()
  expect(await screen.findByText('It posts a login.')).toBeTruthy()
  expect(screen.getByText('AI-generated')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})
