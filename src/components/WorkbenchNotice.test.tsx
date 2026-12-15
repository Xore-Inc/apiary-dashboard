// @vitest-environment jsdom
import { cleanup, render, screen, act } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkbenchNotice } from './WorkbenchNotice'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
const scan = {
  checked: false,
  stuckChildren: 3,
  stuckRuns: 1,
  oldestStuckMinutes: 1,
  inspected: 500,
  coverage: 'partial' as const,
  observedAt: '2026-12-15T10:00:00Z',
}
it('shows known positives, inconclusive zero, failure and recovery', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(scan.observedAt))
  const view = render(<WorkbenchNotice scan={scan} />)
  expect(
    screen.getByText(
      /500 runs inspected.*Observed.*At least 3 overdue steps across 1 run.*1 minute/,
    ),
  ).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'Analysis results' }).getAttribute('href'),
  ).toBe('/payload-workbench/results')
  view.rerender(<WorkbenchNotice scan={{ ...scan, stuckChildren: 0 }} />)
  expect(screen.getByText(/inconclusive/)).toBeTruthy()
  act(() => vi.advanceTimersByTime(300001))
  expect(screen.getByText(/out of date/)).toBeTruthy()
  view.rerender(<WorkbenchNotice scan={{ ...scan, coverage: 'unavailable' }} />)
  expect(screen.queryByText(/overdue steps/)).toBeNull()
  const fresh = {
    ...scan,
    checked: true,
    coverage: 'complete' as const,
    observedAt: new Date().toISOString(),
    stuckChildren: 0,
  }
  view.rerender(<WorkbenchNotice scan={fresh} failed />)
  expect(screen.getByText(/out of date/)).toBeTruthy()
  view.rerender(<WorkbenchNotice scan={fresh} />)
  expect(view.container.textContent).toBe('')
})
it('reads legacy checks', () => {
  const view = render(
    <WorkbenchNotice
      scan={{ ...scan, coverage: undefined, observedAt: undefined }}
    />,
  )
  expect(screen.getByText(/could not be checked/)).toBeTruthy()
  view.rerender(
    <WorkbenchNotice
      scan={{ ...scan, coverage: undefined, checked: true, stuckChildren: 1 }}
    />,
  )
  expect(screen.getByText(/1 overdue step across/)).toBeTruthy()
})
