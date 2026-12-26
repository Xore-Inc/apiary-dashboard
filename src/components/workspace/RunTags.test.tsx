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
import { RunTags } from './RunTags'

const calls = vi.hoisted(() => ({
  read: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getRunTags: calls.read,
  addRunTag: calls.add,
  removeRunTag: calls.remove,
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ invalidate: () => Promise.resolve() }),
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const answer = (canEdit: boolean, labels: string[]) => ({
  tags: labels.map((label, i) => ({
    id: `tag_${i}`,
    label,
    added_by: canEdit ? 'ana' : '',
    added_at: '2026-12-26T00:00:00Z',
  })),
  can_edit: canEdit,
  max_label: 40,
})

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RunTags runId="run_1" />
    </QueryClientProvider>,
  )

it('shows the tags and offers no change to who may not make one', async () => {
  calls.read.mockResolvedValue(answer(false, ['phishing']))
  show()
  expect(await screen.findByText('phishing')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

it('sends the trimmed label and shows what the backend refuses', async () => {
  calls.read.mockResolvedValue(answer(true, []))
  calls.add.mockRejectedValue(new Error('refused'))
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add tag' }))
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '  c2  ' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(calls.add).toHaveBeenCalledWith('run_1', 'c2'))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.getByRole('textbox')).toBeTruthy()
})
