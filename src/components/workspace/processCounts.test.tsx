// @vitest-environment jsdom
// APIARY#4399: the per-instance counts at every position of a replay, with a
// pid used twice, and a zero kept apart from a kind the run does not record.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProcessDetails } from './WorkspaceOverlays'
import { counted } from './WorkspaceSide'
import { ReplayCursor, parseRecorded, stateAt } from '#/lib/replay'

vi.mock('#/data/queries', async (original) => ({
  ...(await original<object>()),
  getAttackTechniques: () => Promise.resolve([]),
}))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ invalidate: () => Promise.resolve() }),
}))
afterEach(cleanup)

const line = (e: Record<string, unknown>) => JSON.stringify(e)
const file = (t: number, inst: string, inst_n: number, path: string) => ({
  k: 'file',
  t,
  pid: 7,
  boot: 1,
  inst,
  inst_n,
  path,
})
const rec = parseRecorded(
  [
    {
      k: 'hello',
      per_process_note: 'Not recorded per process: modules.',
      sources: { files: { live: true } },
    },
    { k: 'proc', t: 1, pid: 7, boot: 1, inst: 'first', name: 'a.exe' },
    file(2, 'first', 1, 'one'),
    // The host's count may jump: what it says is shown, nothing is added up.
    file(3, 'first', 4, 'four'),
    { k: 'proc_exit', t: 4, pid: 7, boot: 1, inst: 'first' },
    { k: 'proc', t: 5, pid: 7, boot: 1, inst: 'second', name: 'b.exe' },
    file(6, 'second', 1, 'other'),
  ]
    .map(line)
    .join('\n'),
)

const counts = (s: ReturnType<typeof stateAt>) =>
  Object.fromEntries(s.perProcess)

describe('counts while the replay moves', () => {
  it('are those of a fresh replay at every position, also after seeking back', () => {
    const cursor = new ReplayCursor(rec)
    for (const at of [6, 1, 2, 3, 4, 5, 6, 2, 6, 1, 6]) {
      expect(counts(cursor.at(at)), `position ${at}`).toEqual(
        counts(stateAt(rec, at)),
      )
    }
    expect(counts(cursor.at(1))).toEqual({})
    expect(counts(cursor.at(2))).toEqual({ first: { files: 1 } })
    // The new holder of the pid starts with nothing of the old one.
    expect(counts(cursor.at(5))).toEqual({ first: { files: 4 } })
    expect(counts(cursor.at(6))).toEqual({
      first: { files: 4 },
      second: { files: 1 },
    })
  })

  it('show 0 for a recorded kind and nothing for one that is not recorded', () => {
    const live = { live: true, reason: '', note: '' }
    const off = { ...live, live: false }
    expect(
      counted(
        { files: 1 },
        { files: live, registry: live, guest_network: off },
      ),
    ).toBe('1 file · 0 registry changes')
    expect(counted(undefined, { files: live, registry: off })).toBe('0 files')
  })

  it('the details of a process hold only its own files', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProcessDetails
          proc={stateAt(rec, 6).procs[7] ?? null}
          s={stateAt(rec, 6)}
          onClose={() => {}}
        />
      </QueryClientProvider>,
    )
    // The second holder of pid 7: its one file, not the first one's four.
    const label = await screen.findByText('Files written')
    expect(label.parentElement?.textContent).toMatch(/Files written1$/)
  })
})
