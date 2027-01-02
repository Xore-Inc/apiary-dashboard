// @vitest-environment jsdom
// APIARY#4699: the shared page shows the report's listed fields and nothing
// else that comes with it, and nothing of it once the link is refused.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sharedRunViewOf } from '#/data/adapters/runOptions'
import { openSharedRun } from '#/data/queries'
import { Route } from '#/routes/shared.$token'
import type { SharedRunViewWire } from '#/data/contracts/evidence'

vi.mock('#/data/queries', () => ({ openSharedRun: vi.fn() }))
afterEach(cleanup)

const MARK = 'RESTRICTED-MARK'
const FACT = '12 functions; 30 imports; 1 crypto hit(s)'
// What the backend answers, with fields it does not send today.
const wire = {
  run: {
    id: 'run_1',
    payload_sha256: 'a'.repeat(64),
    state: 'completed',
    created_at: '2026-12-27T10:00:00Z',
    updated_at: '2026-12-27T11:00:00Z',
    tags: ['triage'],
    tag_log: [{ label: MARK, added_by: MARK }],
    owner: MARK,
    // apiary-dashboard#941: a clean-up is not part of a shared report.
    attempt_log: [{ cleanup: { state: MARK, reason: MARK }, reason: MARK }],
    children: [
      {
        analyzer_id: 'ghidra',
        display_name: 'Ghidra',
        state: 'completed',
        summary: FACT,
        reason: MARK,
        result_url: `/payloads/${MARK}`,
        result: { nested: MARK },
      },
    ],
  },
  share: { id: 'share_1', expires_at: '2027-01-03T10:00:00Z', label: MARK },
} as unknown as SharedRunViewWire

const show = () => {
  vi.spyOn(Route, 'useParams').mockReturnValue({ token: 'a.b' })
  const Page = Route.options.component!
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  )
}

/** Visible text and the names assistive technology reads. */
const everything = (root: HTMLElement) =>
  [
    root.textContent,
    ...[...root.querySelectorAll('*')].flatMap((el) =>
      [...el.attributes].map((a) => a.value),
    ),
  ].join('\n')

describe('the shared report page', () => {
  it('shows the approved line and nothing else that came with it', async () => {
    vi.mocked(openSharedRun).mockResolvedValue({
      ok: true,
      view: sharedRunViewOf(wire),
    })
    const { container } = show()
    expect(await screen.findByText(FACT)).toBeTruthy()
    expect(everything(container)).not.toContain(MARK)
  })

  it('shows the tags of the run, without a way to change them', async () => {
    vi.mocked(openSharedRun).mockResolvedValue({
      ok: true,
      view: sharedRunViewOf(wire),
    })
    show()
    expect(await screen.findByText('triage')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows none of it when the link is refused', async () => {
    vi.mocked(openSharedRun).mockResolvedValue({
      ok: false,
      reason: 'unavailable',
      message: 'This link no longer opens a report.',
    })
    const { container } = show()
    expect(await screen.findByText('Report unavailable')).toBeTruthy()
    expect(everything(container)).not.toContain(FACT)
    expect(everything(container)).not.toContain('run_1')
  })
})
