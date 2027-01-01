// @vitest-environment jsdom
// APIARY#4723: what a run does not prove is said beside what it does.
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { capeRun } from '#/data/adapters/evidence'
import type { CapeRunWire } from '#/data/contracts/evidence'
import type { RunEvidence } from '#/data/types'
import { RunCoverage } from './RunCoverage'

afterEach(cleanup)

const rows: RunEvidence[] = [
  {
    id: 'target',
    label: 'The submitted file was seen starting',
    state: 'partial',
    state_label: 'Partly',
    detail: 'rundll32.exe was started to open it.',
    source: 'behavior.processes',
    at: '',
  },
  {
    id: 'telemetry',
    label: 'Processes in the guest were recorded',
    state: 'unavailable',
    state_label: 'Not known',
    detail: 'No process was recorded.',
    source: '',
    at: '',
  },
]

it('shows every answer in the backend’s order and words', () => {
  render(<RunCoverage rows={rows} />)
  const table = screen.getByRole('table', { name: 'What this run proves' })
  const text = within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)
  expect(text).toEqual([
    'The submitted file was seen startingPartlyrundll32.exe was started to open it.Read from behavior.processes',
    'Processes in the guest were recordedNot knownNo process was recorded.',
  ])
})

it('shows nothing for an answer without them', () => {
  const { container } = render(<RunCoverage />)
  expect(container.textContent).toBe('')
})

it('keeps the answers of a CAPE run', () => {
  const wire = {
    sha256: 'a'.repeat(64),
    completed_at: '2026-12-30T10:00:00Z',
    exit_status: 'ok',
    cape_status: 'reported',
    task_id: 1,
    signatures: [],
    coverage: rows,
  } as unknown as CapeRunWire
  expect(capeRun(wire).coverage).toEqual(rows)
})
