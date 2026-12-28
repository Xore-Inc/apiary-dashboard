// @vitest-environment jsdom
// APIARY#4666: two events of one time are opened apart, a replaced recording
// is said, and a slow save is sent once.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RunNotes, targetOf } from './RunNotes'
import { ReplayCursor, parseRecorded } from '#/lib/replay'

const calls = vi.hoisted(() => ({ read: vi.fn(), add: vi.fn() }))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getRunNotes: calls.read,
  addRunNote: calls.add,
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ invalidate: () => Promise.resolve() }),
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const feed = [
  { k: 'hello', first_event: 100, last_event: 101 },
  { k: 'proc', t: 101, pid: 1, inst: 'a', name: 'first.exe' },
  { k: 'proc', t: 101, pid: 2, inst: 'b', name: 'second.exe' },
]
const rec = parseRecorded(feed.map((e) => JSON.stringify(e)).join('\n'))

const note = (index: number, available = true) => ({
  id: `n${index}`,
  anchor: { kind: 'event' as const, index },
  precision: 'event' as const,
  at_ms: 1000,
  text: `about ${index}`,
  available,
  revision: 'r1',
  version: 1,
  created_by: 'ana',
  created_at: '2026-12-27T00:00:00Z',
  history: [],
})

const show = (onOpen = vi.fn()) => {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RunNotes
        runId="run_1"
        analyzer="windows-sandbox"
        rec={rec}
        revision="r1"
        position={101}
        shown={2}
        onOpen={onOpen}
      />
    </QueryClientProvider>,
  )
  return onOpen
}

it('opens a note on the first of two events of one time with only that one shown', () => {
  const target = targetOf(note(0), rec)
  expect(target).toEqual({ epoch: 101, count: 1 })
  const state = new ReplayCursor(rec).first(target.count!)
  expect(Object.keys(state.procs)).toHaveLength(1)
  expect(Object.keys(new ReplayCursor(rec).at(101).procs)).toHaveLength(2)
})

it('offers no jump for a note whose recording was replaced', async () => {
  calls.read.mockResolvedValue({
    notes: [note(0, false), note(1)],
    revision: 'r1',
    max_chars: 1000,
  })
  const onOpen = show()
  await screen.findByText('about 0')
  expect(screen.getByText(/Unavailable/)).toBeTruthy()
  const jumps = screen.getAllByRole('button', { name: /go to analyst note/ })
  expect(jumps).toHaveLength(1)
  fireEvent.click(jumps[0])
  expect(onOpen).toHaveBeenCalledWith({ epoch: 101, count: 2 })
})

it('saves a note on the newest event shown, once', async () => {
  calls.read.mockResolvedValue({ notes: [], revision: 'r1', max_chars: 1000 })
  calls.add.mockReturnValue(new Promise(() => {}))
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add note here' }))
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: ' look here ' },
  })
  const save = screen.getByRole('button', { name: 'Save note' })
  fireEvent.click(save)
  await waitFor(() => expect(calls.add).toHaveBeenCalled())
  // The answer is slow; a second press sends nothing.
  fireEvent.click(save)
  expect(calls.add).toHaveBeenCalledTimes(1)
  expect(calls.add).toHaveBeenCalledWith('run_1', 'windows-sandbox', {
    anchor: { kind: 'event', index: 1 },
    revision: 'r1',
    text: 'look here',
  })
})
