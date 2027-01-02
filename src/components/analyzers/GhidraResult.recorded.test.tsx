// @vitest-environment jsdom
// The Ghidra page's FLOSS panel against the backend's recorded answers (#932):
// every string the record holds with the lists' real totals, why there are
// none, and "not available" where a backend does not send them.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ghidraAnalysis } from '#/data/adapters/evidence'
import type { GhidraRunDetailWire } from '#/data/contracts/evidence'
import failed from '../../../contracts/backend/recorded/current/ghidra-run.floss-failed.json'
import found from '../../../contracts/backend/recorded/current/ghidra-run.strings.json'
import { GhidraResult } from './GhidraResult'

vi.mock('#/lib/session', () => ({
  useIsAdmin: () => false,
  useSession: () => ({ username: 'operator' }),
  useShellConfig: () => ({ presentation: { aiDisclaimer: 'check it' } }),
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
}))
afterEach(cleanup)

const panel = (wire: GhidraRunDetailWire) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GhidraResult g={ghidraAnalysis(wire)} section="overview" />
    </QueryClientProvider>,
  )
  expect(screen.getByText('Obfuscated strings (FLOSS)')).toBeTruthy()
  return document.body.textContent
}

it('shows every string with its real total and what was kept', () => {
  const text = panel(found)
  // Two of five decoded strings were kept, both the same: both are shown.
  expect(screen.getAllByText('decoded-at-run-time')).toHaveLength(2)
  expect(screen.getByText('built-on-the-stack')).toBeTruthy()
  expect(text).toContain('Decoded (5)')
  expect(text).toContain('2 of 5 kept by the analyzer')
  expect(text).toContain('Stack (1)')
  expect(text).toContain('Tight (0)')
})

it('says why there are none instead of showing none', () => {
  const text = panel(failed)
  expect(text).toContain('FLOSS failed on this sample')
  expect(text).not.toContain('(0)')
})

it('says they are not available from a backend that does not send them', () => {
  const { floss_region: _, ...older } = found
  const text = panel(older)
  expect(text).toContain('Not available')
  expect(text).not.toContain('(0)')
})
