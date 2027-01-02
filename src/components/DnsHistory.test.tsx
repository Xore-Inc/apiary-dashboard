// @vitest-environment jsdom
// The DNS records of a name (APIARY#4734): asked for only when opened, shown as
// the backend wrote them.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DnsHistory } from './DnsHistory'

const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'UTC' }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('#/data/resources', () => ({
  dnsHistoryQuery: (...args: unknown[]) => ({
    queryKey: ['getDnsHistory', ...args],
    queryFn: () => read(...args),
    retry: false,
  }),
}))

const row = (
  id: string,
  origin: string,
  origin_label: string,
  data: string,
  data_href: string,
) => ({
  id,
  name: 'one.example.org',
  type: data ? 'A' : '',
  data,
  data_href,
  origin,
  origin_label,
  first_seen: '20 Dec 2026, 10:00',
  last_seen: '22 Dec 2026, 10:00',
  records: 1,
  records_text: '1 record',
  run_href: '/payloads/abc/runs?run=run_1',
})

const shown = (defaultOpen?: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DnsHistory name="one.example.org" defaultOpen={defaultOpen} />
    </QueryClientProvider>,
  )

beforeEach(() => {
  session.isAdmin = true
  read.mockResolvedValue({
    basis: 'From the sandbox records of the runs you may open.',
    runs_read: 2,
    rows: [
      row(
        '1-0',
        'recorded',
        'Recorded answer',
        '192.0.2.7',
        '/sources/192.0.2.7',
      ),
      row('1-1', 'synthetic', 'Synthetic answer', '192.0.2.66', ''),
    ],
    pager: { page: 1, pages: 1, total: 2, size: 20 },
    empty_text: 'No run you may open recorded this name.',
  })
})
afterEach(() => {
  cleanup()
  read.mockReset()
})

it('reads only when opened, and links a recorded answer only', async () => {
  shown()
  expect(read).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('DNS records in the runs'))
  await waitFor(() => expect(screen.getByText('Recorded answer')).toBeTruthy())
  expect(screen.getByText('192.0.2.7').closest('a')).toBeTruthy()
  expect(screen.getByText('192.0.2.66').closest('a')).toBeNull()
})

it('is not there for a view-only account', () => {
  session.isAdmin = false
  shown()
  expect(screen.queryByText('DNS records in the runs')).toBeNull()
})

it('is open from the start where the records are all there is', async () => {
  shown(true)
  await waitFor(() => expect(screen.getByText('Recorded answer')).toBeTruthy())
  expect(screen.getAllByText('one.example.org')).toHaveLength(2)
})
