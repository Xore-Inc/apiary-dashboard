// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ghidraAnalysis } from '#/data/adapters/evidence'
import { callGraph, callGraphLit } from '#/lib/graphModels'
import { Code } from './GhidraResult'

vi.mock('#/lib/session', () => ({ useIsAdmin: () => false }))
vi.mock('./CallGraph', () => ({ CallGraph: () => null }))
afterEach(cleanup)
const analysis = (artifact = 'A') =>
  ghidraAnalysis({
    ghidra: {
      sha256: 'sample',
      artifact_id: artifact,
      run_id: 'r1',
      requested_at: '',
      started_at: '',
      completed_at: '',
      exit_status: 'ok',
      functions: [
        {
          name: 'repeat',
          address: '100',
          signature: 'first signature',
          callees: [{ name: 'repeat', addr: '200' }],
        },
        {
          name: 'repeat',
          address: '200',
          signature: 'second signature',
          callers: [{ name: 'repeat', addr: '100' }],
        },
        {
          name: 'entry',
          address: '',
          callees: [{ name: 'repeat' }, { name: 'missing', addr: '300' }],
        },
        { name: 'other', address: '', callees: [{ name: 'entry' }] },
      ],
    },
  })
it('routes rows and legacy choices independently and rejects stale locations', () => {
  const g = analysis()
  const [a, b, entry, other] = g.functions
  expect(entry.id).not.toBe(other.id)
  expect(other.callees[0].target).toBe(entry.id)
  const select = vi.fn()
  const page = (fn: string, model = g) => (
    <Code g={model} fn={fn} onSelect={select} />
  )
  const view = render(page('repeat'))
  expect(screen.getByText(/Multiple functions match/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /repeat · 200/ }))
  expect(select).toHaveBeenLastCalledWith(b.id)
  view.rerender(page(b.id))
  expect(screen.getByText('second signature')).toBeTruthy()
  expect(screen.queryByText('first signature')).toBeNull()
  view.rerender(page(a.id))
  expect(screen.getByText('first signature')).toBeTruthy()
  view.rerender(page(entry.callees[0].target))
  expect(screen.getByText(/Multiple functions match/)).toBeTruthy()
  view.rerender(page(entry.callees[1].target))
  expect(screen.getByText(/Function unavailable/)).toBeTruthy()
  view.rerender(page(a.id, analysis('B')))
  expect(screen.getByText(/Function unavailable/)).toBeTruthy()
})
it('draws only resolved edges, with distinct graph and keyboard identities', () => {
  const { functions } = analysis()
  const [a, b, entry] = functions
  const graph = callGraph(functions, b.id)
  expect(graph.links.filter((l) => l.pressed).map((l) => l.id)).toEqual([
    'fn:' + b.id,
  ])
  expect(
    graph.elements.some(
      (e) => e.data.source === 'fn:' + a.id && e.data.target === 'fn:' + b.id,
    ),
  ).toBe(true)
  expect(graph.elements.some((e) => e.data.source === 'fn:' + entry.id)).toBe(
    false,
  )
  expect(callGraphLit(functions, b.id, '')).toEqual(new Set([a.id, b.id]))
})
