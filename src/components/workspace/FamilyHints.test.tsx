// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FamilyHints } from './FamilyHints'

const calls = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getRunFamilyHints: calls.read,
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('shows each name with its source, and says what was not read', async () => {
  calls.read.mockResolvedValue({
    hints: [
      {
        kind: 'rule',
        name: 'Mirai_Generic',
        source: 'YARA',
        certainty: 'rule match',
        basis: 'a rule matched the file',
      },
    ],
    note: '',
    unread: ['CAPE'],
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FamilyHints runId="run_1" />
    </QueryClientProvider>,
  )
  expect(await screen.findByText('Mirai_Generic')).toBeTruthy()
  expect(
    screen.getByText('YARA rule, rule match: a rule matched the file'),
  ).toBeTruthy()
  expect(screen.getByText('CAPE could not be read.')).toBeTruthy()
})
