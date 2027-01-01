// @vitest-environment jsdom
// dash#741: one read per table, on the first open, and never another's answer.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ContextRowWire } from '#/data/contracts/evidence'
import {
  IndicatorContext,
  IndicatorContextBatch,
  useHeldWhileReading,
} from './IndicatorContext'
import type { Indicator } from './IndicatorContext'

const read = vi.hoisted(() => vi.fn())
vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'UTC' }))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  indicatorContextQuery: (values: string[], tz: string) => ({
    queryKey: ['getIndicatorContext', values, tz],
    queryFn: () => read(values),
    retry: false,
  }),
}))

const part = (label: string, over: object = {}) => ({
  state: 'found' as const,
  label,
  count: 1,
  last_at: '',
  href: '',
  ...over,
})
const row = (input: string, over: object = {}): ContextRowWire => ({
  inputs: [input],
  kind: 'ip',
  value: input.slice(3),
  outcome: 'known',
  outcome_label: `Known here: ${input}`,
  sightings: part('3 events', { href: '/sources/192.0.2.1' }),
  alerts: part('No alert names it', { state: 'none' }),
  runs: part('Runs are found by their file', { state: 'not_applicable' }),
  opinions: {
    ...part('malicious, 2 sources'),
    sources: [
      { source: 'one', verdict: 'malicious', summary: '', looked_up_at: '' },
      { source: 'two', verdict: 'benign', summary: 'known', looked_up_at: '' },
    ],
    relevance: null,
  },
  ...over,
})
const answer = (values: string[]) => ({
  checked_at: '',
  runs_scope: 'own',
  rows: values.map((value) => row(value)),
})

beforeEach(() => {
  read.mockReset()
  read.mockImplementation((values: string[]) => Promise.resolve(answer(values)))
})
afterEach(cleanup)

const show = (indicators: Indicator[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IndicatorContextBatch indicators={indicators}>
        {indicators.map((indicator, n) => (
          <IndicatorContext key={n} {...indicator} />
        ))}
      </IndicatorContextBatch>
    </QueryClientProvider>,
  )
const buttons = (value: string) =>
  screen.getAllByRole('button', { name: `What is known here about ${value}` })

it('asks once for ten rows with three values, and only when one is opened', async () => {
  const ten = Array.from({ length: 10 }, (_, n) => ({
    kind: 'ip',
    value: `192.0.2.${n % 3}`,
  }))
  show(ten)
  fireEvent.mouseEnter(buttons('192.0.2.1')[0])
  expect(read).not.toHaveBeenCalled()
  fireEvent.click(buttons('192.0.2.1')[0])
  expect(await screen.findByText('Known here: ip:192.0.2.1')).toBeTruthy()
  expect(read.mock.calls).toEqual([
    [['ip:192.0.2.1', 'ip:192.0.2.0', 'ip:192.0.2.2']],
  ])
  // Both opinions stay, a part that does not apply is not there.
  expect(screen.getByText('one: malicious')).toBeTruthy()
  expect(screen.getByText('two: benign, known')).toBeTruthy()
  expect(screen.queryByText('Runs')).toBeNull()
  expect(
    screen.getByRole('link', { name: '3 events' }).getAttribute('href'),
  ).toBe('/sources/192.0.2.1')
  fireEvent.click(buttons('192.0.2.1')[0])
  fireEvent.click(buttons('192.0.2.2')[0])
  expect(await screen.findByText('Known here: ip:192.0.2.2')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(1)
})

it('asks again only when a row that came later is opened', async () => {
  const client = new QueryClient()
  const table = (values: string[]) => (
    <QueryClientProvider client={client}>
      <IndicatorContextBatch
        indicators={values.map((value) => ({ kind: 'ip', value }))}
      >
        {values.map((value) => (
          <IndicatorContext key={value} kind="ip" value={value} />
        ))}
      </IndicatorContextBatch>
    </QueryClientProvider>
  )
  const { rerender } = render(table(['192.0.2.1']))
  fireEvent.click(buttons('192.0.2.1')[0])
  await screen.findByText('Known here: ip:192.0.2.1')
  rerender(table(['192.0.2.9', '192.0.2.1']))
  expect(screen.getByText('Known here: ip:192.0.2.1')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(1)
  fireEvent.click(buttons('192.0.2.9')[0])
  expect(await screen.findByText('Known here: ip:192.0.2.9')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(2)
})

function LiveList({ live }: { live: string[] }) {
  const [held, onReading] = useHeldWhileReading(live)
  const rows = held ?? live
  return (
    <IndicatorContextBatch
      onReading={onReading}
      indicators={rows.map((value) => ({ kind: 'ip', value }))}
    >
      {rows.map((value) => (
        <IndicatorContext key={value} kind="ip" value={value} />
      ))}
    </IndicatorContextBatch>
  )
}

it('keeps the panel and its row while new rows arrive, and goes on after it', async () => {
  const client = new QueryClient()
  const list = (live: string[]) => (
    <QueryClientProvider client={client}>
      <LiveList live={live} />
    </QueryClientProvider>
  )
  const { rerender } = render(list(['192.0.2.1']))
  fireEvent.click(buttons('192.0.2.1')[0])
  await screen.findByText('Known here: ip:192.0.2.1')
  rerender(list(['192.0.2.2']))
  expect(screen.getByText('Known here: ip:192.0.2.1')).toBeTruthy()
  fireEvent.click(buttons('192.0.2.1')[0])
  expect(buttons('192.0.2.2')).toHaveLength(1)
  expect(
    screen.queryByRole('button', { name: /about 192\.0\.2\.1$/ }),
  ).toBeNull()
})

it('offers nothing for a value that has no context', () => {
  show([
    { kind: 'url', value: 'http://a.example/' },
    { kind: 'path', value: '/tmp/x' },
    { kind: 'ip', value: '' },
  ])
  expect(screen.queryByRole('button')).toBeNull()
})

it('says that it did not load, and tries again', async () => {
  read.mockRejectedValueOnce(new Error('down'))
  show([{ kind: 'ip', value: '192.0.2.1' }])
  fireEvent.click(buttons('192.0.2.1')[0])
  expect(await screen.findByText('The context did not load')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Known here: ip:192.0.2.1')).toBeTruthy()
})
