// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { AlertDeliveryPanel } from './AlertDeliveryPanel'
import type * as Query from '#/lib/query'

const answer = {
  enabled: false,
  recipients: [],
  mine: false,
  service: {
    reachable: true,
    mail_configured: false,
    mail_sent: 0,
    mail_failed: 0,
    summary: 'No mailbox is set up yet, so no mail is sent.',
  },
  alerts: [
    {
      feed: 'sensor',
      code: 'F1',
      label: 'Unknown',
      tone: 'gray',
      why: 'Not every input could be read.',
      evidence_at: null,
    },
  ],
  silences: [],
}

vi.mock('#/lib/query', async (original) => ({
  ...(await original<typeof Query>()),
  usePageQuery: () => answer,
}))
vi.mock('#/lib/mutation', () => ({
  useDataMutation: () => ({ mutateAsync: vi.fn() }),
}))

it("shows the backend's words, and that no mailbox is set up", () => {
  render(<AlertDeliveryPanel />)
  expect(screen.getByText(answer.service.summary)).toBeTruthy()
  expect(screen.getByText('Unknown')).toBeTruthy()
  expect(screen.getByText('Not every input could be read.')).toBeTruthy()
  expect(screen.getByText(/Nobody\./)).toBeTruthy()
})
