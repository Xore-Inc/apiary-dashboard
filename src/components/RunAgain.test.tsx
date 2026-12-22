// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RunAgain } from './RunAgain'

const again = vi.hoisted(() => vi.fn())
const navigate = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))
vi.mock('#/data/writes', () => ({ runAgainWrite: () => ({}) }))
vi.mock('#/lib/mutation', () => ({
  useDataMutation: () => ({ mutateAsync: again, isPending: false }),
}))
vi.mock('#/components/AppDialog', () => ({
  AppDialog: ({ children }: { children: React.ReactNode }) => children,
  AppDialogHeader: ({ title }: { title: string }) => title,
}))

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

const show = (blocked = '') =>
  render(
    <RunAgain
      runId="run_1"
      analyzerId="linux-sandbox"
      label="Run again"
      blocked={blocked}
    />,
  )
const press = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Run again' }))
const opened = {
  to: '/live/$runId/$analyzerId',
  params: { runId: 'run_2', analyzerId: 'linux-sandbox' },
}

it('names the run only and opens the new one', async () => {
  again.mockResolvedValue({ run: { id: 'run_2' }, reused: false, shares: [] })
  show()
  press()
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(opened))
  expect(again).toHaveBeenCalledWith(['run_1'])
})

it("shows the backend's refusal and stays", async () => {
  again.mockRejectedValue(new Error('the guest image is not available'))
  show()
  press()
  expect(
    await screen.findByText(/the guest image is not available/),
  ).toBeTruthy()
  expect(navigate).not.toHaveBeenCalled()
})

it('shows new access codes before it opens the new run', async () => {
  again.mockResolvedValue({
    run: { id: 'run_2' },
    reused: false,
    shares: [{ label: 'vendor', token: 't', code: 'ABCD234567' }],
  })
  show()
  press()
  expect(await screen.findByText('ABCD234567')).toBeTruthy()
  expect(navigate).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Open the new run' }))
  expect(navigate).toHaveBeenCalledWith(opened)
})

it('is off with the reason while the run is going', () => {
  show('The run is still going.')
  press()
  expect(again).not.toHaveBeenCalled()
})
