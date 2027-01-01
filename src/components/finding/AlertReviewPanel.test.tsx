// @vitest-environment jsdom
// APIARY#4709: a resolved alert says that no message is sent for it, in the
// backend's words, to a viewer as to an administrator.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AlertReviewPanel } from './AlertReviewPanel'

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ invalidate: vi.fn() }),
  useNavigate: () => vi.fn(),
}))
afterEach(cleanup)

const QUIET = 'No message is sent for it until there is new evidence.'
const show = (quiet?: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlertReviewPanel
        alertKey="k"
        review={{
          state: quiet ? 'resolved' : 'unassigned',
          state_label: quiet ? 'Resolved' : 'Unassigned',
          occurrence: 1,
          since_label: null,
          quiet,
        }}
      />
    </QueryClientProvider>,
  )

it('says of a resolved alert that it is quiet, and of no other', () => {
  show(QUIET)
  expect(screen.getByText(QUIET)).toBeTruthy()
  cleanup()
  show()
  expect(screen.queryByText(QUIET)).toBeNull()
})
