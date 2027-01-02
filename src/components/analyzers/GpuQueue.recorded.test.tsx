// @vitest-environment jsdom
// The GPU queue from the backend's recorded answers, handed on as they come:
// empty, running and finished (#810).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GpuQueuePage } from '#/data/types'
import empty from '../../../contracts/backend/recorded/current/gpu-queue-page.empty.json'
import finished from '../../../contracts/backend/recorded/current/gpu-queue-page.finished.json'
import running from '../../../contracts/backend/recorded/current/gpu-queue-page.running.json'
import { GpuQueue } from './ResultsParts'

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

const show = (page: GpuQueuePage) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GpuQueue
        read={{ page, busy: false, error: undefined }}
        search={{}}
        onChange={() => {}}
      />
    </QueryClientProvider>,
  )

it('says what the backend says of an empty queue', () => {
  show(empty)
  expect(screen.getByText(empty.empty_text)).toBeTruthy()
})

it.each([
  ['running', running],
  ['finished', finished],
])('shows each job of the %s queue in the backend words', (_, page) => {
  show(page)
  expect(screen.getByText(page.range_text)).toBeTruthy()
  for (const job of page.rows) {
    expect(screen.getAllByText(job.type_label).length).toBeGreaterThan(0)
    expect(screen.getAllByText(job.ran_display).length).toBeGreaterThan(0)
    if (job.abortable)
      expect(screen.getByRole('button', { name: job.abort_label })).toBeTruthy()
  }
})
