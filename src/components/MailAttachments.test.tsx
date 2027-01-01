// @vitest-environment jsdom
// APIARY#4716: no attachment to compare is never shown as a share of 0 %.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MailAttachmentsWire } from '#/data/contracts/evidence'
import { MailAttachments } from './MailAttachments'

const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  mailAttachmentsQuery: () => ({
    queryKey: ['getMailAttachments'],
    queryFn: () => read(),
    retry: false,
  }),
}))

const counted = (over: object = {}): MailAttachmentsWire => ({
  mails: 127,
  read: 127,
  unreadable: 0,
  with_attachments: 0,
  attachments: 0,
  left_out: 0,
  distinct: 0,
  states: [],
  compared: 0,
  stored: 0,
  stored_percent: null,
  from: '2026-12-01T10:00:00Z',
  to: '2026-12-31T10:00:00Z',
  ...over,
})

beforeEach(() => {
  session.isAdmin = true
  read.mockReset()
})
afterEach(cleanup)

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MailAttachments />
    </QueryClientProvider>,
  )

it('says that there is nothing to compare instead of a share', async () => {
  read.mockResolvedValue(counted())
  show()
  expect(await screen.findByText(/^No share is given/)).toBeTruthy()
  expect(screen.getByText(/Mails read: 127\./)).toBeTruthy()
  expect(screen.queryByText(/%/)).toBeNull()
  expect(screen.queryByRole('table')).toBeNull()
})

it('shows the backend’s states in its order, and what was not read', async () => {
  read.mockResolvedValue(
    counted({
      read: 100,
      unreadable: 2,
      attachments: 5,
      distinct: 4,
      states: [
        { state: 'stored', label: 'Held in the payload inventory', count: 3 },
        { state: 'absent', label: 'Not in the payload inventory', count: 2 },
      ],
      compared: 5,
      stored: 3,
      stored_percent: 60,
    }),
  )
  show()
  const rows = within(await screen.findByRole('table')).getAllByRole('row')
  expect(rows.slice(1).map((row) => row.textContent)).toEqual([
    'Held in the payload inventory3',
    'Not in the payload inventory2',
  ])
  expect(screen.getByText(/60 % of the 5 attachments/)).toBeTruthy()
  expect(screen.getByText(/100 of 127 stored mails/)).toBeTruthy()
  expect(screen.getByText('Some mails could not be read')).toBeTruthy()
})

it('asks for nothing and shows nothing to a viewer', () => {
  session.isAdmin = false
  const { container } = show()
  expect(container.textContent).toBe('')
  expect(read).not.toHaveBeenCalled()
})

it('names empty mails as empty, not as unreadable', async () => {
  read.mockResolvedValue(counted({ empty_mails: 6 }))
  show()
  expect(
    await screen.findByText('Empty mails, of which nothing was received: 6.'),
  ).toBeTruthy()
  expect(screen.queryByText('Some mails could not be read')).toBeNull()
})
