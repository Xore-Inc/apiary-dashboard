// @vitest-environment jsdom
// apiary-dashboard#673: two members with one name stay two choices, nothing is
// chosen to begin with, and what is sent is what was confirmed.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ArchiveSelectionWire } from '#/data/contracts/evidence'
import { ArchiveMembers } from './ArchiveMembers'

const send = vi.fn()
vi.mock('#/lib/mutation', () => ({
  useDataMutation: () => ({ mutateAsync: send, isPending: false }),
}))

afterEach(() => {
  cleanup()
  send.mockClear()
})

const member = (id: string, number: number) => ({
  id,
  number,
  name: 'a.exe',
  name_clipped: false,
  size: 5,
  compressed: 5,
  sha256: id.repeat(64),
  kind: 'PE executable',
  analyzers: [{ id: 'deterministic', name: 'Static', detonates: false }],
  selectable: true,
  reason: null,
})

const selection: ArchiveSelectionWire = {
  id: 's1',
  parent_sha256: 'f'.repeat(64),
  revision: 'r1',
  state: 'awaiting',
  state_label: 'Waiting for a choice',
  created_at: '2026-12-27T00:00:00Z',
  expires_at: '2026-12-28T00:00:00Z',
  decided_at: '',
  chosen: [],
  max_selected: 5,
  total: 2,
  omitted: 0,
  changed: false,
  unavailable: null,
  members: [member('a', 1), member('b', 2)],
}

const box = (name: string) =>
  screen.getByRole<HTMLInputElement>('checkbox', { name })
const queue = () => screen.queryByRole('button', { name: /^Queue/ })

describe('ArchiveMembers', () => {
  it('queues only the occurrence chosen, with its analyzers', () => {
    render(<ArchiveMembers selection={selection} />)
    expect(queue()).toBeNull()
    fireEvent.click(box('Choose member 2'))
    expect(box('Choose member 1').checked).toBe(false)
    // No analyzer is chosen for it yet: nothing can be queued.
    fireEvent.click(queue()!)
    expect(send).not.toHaveBeenCalled()
    fireEvent.click(box('Static'))
    fireEvent.click(queue()!)
    expect(send).toHaveBeenCalledWith([
      's1',
      {
        revision: 'r1',
        members: [{ member: 'b', analyzers: ['deterministic'] }],
      },
    ])
  })

  it('offers no choice once the listing changed', () => {
    render(<ArchiveMembers selection={{ ...selection, changed: true }} />)
    fireEvent.click(box('Choose member 1'))
    expect(queue()).toBeNull()
  })
})
