// @vitest-environment jsdom
// apiary-dashboard#729: waiting, working and the first result stay apart, each
// with its count and how many had no time.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  PerformanceRowWire,
  PerformanceSpansWire,
  PerformanceSplit,
  PerformanceWire,
} from '#/data/contracts/evidence'
import { validatePerformance } from '#/lib/resultsSearch'
import { PerformanceView, usePerformancePage } from './PerformanceView'

const read = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  analysisPerformanceQuery: (...args: unknown[]) => ({
    queryKey: ['getAnalysisPerformance', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const spans = (over: Partial<PerformanceSpansWire>): PerformanceSpansWire => ({
  count: 0,
  p50_seconds: null,
  p95_seconds: null,
  p50_text: null,
  p95_text: null,
  approximate: 0,
  missing: 0,
  excluded: 0,
  ...over,
})
const row = (over: Partial<PerformanceRowWire>): PerformanceRowWire => ({
  analyzer_id: 'linux-sandbox',
  display_name: 'Linux sandbox',
  split: '',
  attempts: 3,
  retries: 1,
  open: 0,
  outcomes: { completed: 2, cancelled: 1 },
  waiting: spans({ count: 3, p50_text: '12 s', p95_text: '9 min 0 s' }),
  working: spans({
    count: 2,
    p50_text: '40 s',
    p95_text: '55 s',
    missing: 1,
    approximate: 2,
  }),
  total: spans({ count: 2, p50_text: '52 s', p95_text: '10 min 0 s' }),
  ...over,
})
const answer = (over: Partial<PerformanceWire>): PerformanceWire => ({
  runs: 2,
  attempts: 3,
  without_record: 0,
  rows: [row({})],
  first_result: spans({ count: 1, p50_text: '34 s', p95_text: '34 s' }),
  ...over,
})

beforeEach(() => {
  read.mockReset()
  read.mockResolvedValue(answer({}))
})
afterEach(cleanup)

const split = vi.fn()
function View({ by }: { by?: PerformanceSplit }) {
  return (
    <PerformanceView
      range="7d"
      by={by}
      onSplit={split}
      page={usePerformancePage('7d', by)}
    />
  )
}
const show = (by?: PerformanceSplit) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <View by={by} />
    </QueryClientProvider>,
  )
const NAME = 'Waiting and working, by analyzer'
const cells = async () =>
  within(await screen.findByRole('table', { name: NAME }))
    .getAllByRole('row')
    .slice(1)
    .map((one) =>
      within(one)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    )

it('keeps the three times apart, each with its own counts', async () => {
  show()
  const [[, waiting, working, total, , attempts]] = await cells()
  expect(waiting).toContain('Half within 12 s')
  expect(waiting).toContain('95% within 9 min 0 s')
  expect(waiting).toContain('Measured attempts: 3. Without a time: 0.')
  expect(waiting).not.toContain('Approximate')
  expect(working).toContain('Half within 40 s')
  expect(working).toContain('Measured attempts: 2. Without a time: 1.')
  expect(working).toContain('Approximate, first seen by a check: 2.')
  expect(total).toContain('95% within 10 min 0 s')
  expect(attempts).toContain('Retries: 1. Not finished: 0.')
  expect(attempts).toContain('cancelled: 1')
  expect(screen.getByText('Half within 34 s')).toBeTruthy()
  expect(screen.getByText('Measured runs: 1. Without a time: 0.')).toBeTruthy()
  expect(read.mock.calls).toEqual([['7d', undefined]])
})

it('shows no figure where nothing was measured, and what was left out', async () => {
  read.mockResolvedValue(
    answer({
      without_record: 421,
      rows: [row({ working: spans({ missing: 2, excluded: 1 }) })],
      first_result: spans({ missing: 2 }),
    }),
  )
  show()
  const [[, , working]] = await cells()
  expect(working).toContain('No time measured')
  expect(working).toContain('Without a time: 2.')
  expect(working).toContain('the end is before the start: 1.')
  expect(working).not.toMatch(/within|null/)
  expect(screen.getByText(/before times were recorded.*: 421\./)).toBeTruthy()
  expect(screen.getByText('Measured runs: 0. Without a time: 2.')).toBeTruthy()
})

it('splits by the chosen value and keeps both rows of one analyzer', async () => {
  read.mockResolvedValue(
    answer({ rows: [row({ split: 'elf' }), row({ split: '' })] }),
  )
  show('kind')
  const rows = await cells()
  expect(rows[0][0]).toContain('Kind of sample: elf')
  expect(rows[1][0]).toContain('Kind of sample: not recorded')
  expect(read.mock.calls).toEqual([['7d', 'kind']])
  fireEvent.click(screen.getByRole('radio', { name: 'Analyzer only' }))
  expect(split).toHaveBeenLastCalledWith(undefined)
  fireEvent.click(screen.getByRole('radio', { name: 'Saved selection' }))
  expect(split).toHaveBeenLastCalledWith('recipe')
})

it('tells loading, empty and failed apart', async () => {
  read.mockResolvedValueOnce(answer({ rows: [], runs: 0, attempts: 0 }))
  const first = show()
  expect(first.container.querySelector('[aria-busy="true"]')).toBeTruthy()
  expect(await screen.findByText(/^No attempt with recorded/)).toBeTruthy()
  first.unmount()
  read.mockRejectedValueOnce(new Error('down'))
  show()
  expect(await screen.findByText('The times did not load')).toBeTruthy()
  expect(screen.queryByText(/^No attempt with recorded/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await cells()).toHaveLength(1)
})

it('splits by the size of the sample, and keeps that in the address', async () => {
  read.mockResolvedValue(answer({ rows: [row({ split: 'under 64 KB' })] }))
  show('size')
  const rows = await cells()
  expect(rows[0][0]).toContain('Size of sample: under 64 KB')
  cleanup()
  show()
  await cells()
  fireEvent.click(screen.getByRole('radio', { name: 'Size of sample' }))
  expect(split).toHaveBeenLastCalledWith('size')
  expect(validatePerformance({ by: 'size' })).toEqual({ by: 'size' })
  expect(validatePerformance({ by: 'nonsense' })).toEqual({ by: undefined })
})

it('gives the time until the report was there, and says what is not measured', async () => {
  read.mockResolvedValue(
    answer({
      rows: [
        row({
          report: spans({ count: 2, p50_text: '1 min 2 s', approximate: 2 }),
        }),
      ],
    }),
  )
  show()
  const [[, , , , report]] = await cells()
  expect(screen.getByText('Until the report was there')).toBeTruthy()
  expect(report).toContain('Half within 1 min 2 s')
  expect(report).toContain('Approximate, first seen by a check: 2.')
  expect(screen.getByText(/No analyzer reports .* first evidence/)).toBeTruthy()
})
