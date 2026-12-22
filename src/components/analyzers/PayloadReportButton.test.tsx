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
import { PayloadReportButton } from './PayloadReportButton'

const calls = vi.hoisted(() => ({
  generate: vi.fn(),
  reports: vi.fn(() => Promise.resolve({ generated: [] })),
  navigate: vi.fn(() => Promise.resolve()),
}))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  generatePayloadReport: calls.generate,
  getReports: calls.reports,
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => calls.navigate,
  useRouter: () => ({ invalidate: () => Promise.resolve() }),
}))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => true }))
vi.mock('#/lib/earlyClick', () => ({ useReady: () => true }))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const show = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PayloadReportButton hash={'a'.repeat(64)} />
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Payload report' }))
}

it('opens the report it made on its own page, once the list knows it', async () => {
  calls.generate.mockResolvedValue({ id: 'rpt-payload-1' })
  show()
  await waitFor(() =>
    expect(calls.navigate).toHaveBeenCalledWith({
      to: '/reports/generated/$id',
      params: { id: 'rpt-payload-1' },
    }),
  )
  expect(calls.reports).toHaveBeenCalled()
  expect(calls.generate).toHaveBeenCalledTimes(1)
})

it('says on the page why there is no report', async () => {
  calls.generate.mockRejectedValue(new Error('no analysis yet'))
  show()
  expect(await screen.findByText('The report was not generated')).toBeTruthy()
  expect(calls.navigate).not.toHaveBeenCalled()
})
