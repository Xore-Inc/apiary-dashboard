// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserPages } from './RunViewerPages'
import { runVerdict } from './workspace/WorkspaceTopBar'
import { emptyWorkspace } from '#/lib/liveWorkspace'

vi.mock('#/components/DisplayRegions', () => ({ DisplayFacts: () => null }))
const load = vi.hoisted(() => vi.fn())
vi.mock('#/data/resources', () => ({
  runViewerPagesQuery: (...args: unknown[]) => ({
    queryKey: ['pages', ...args],
    queryFn: () => load(...args),
  }),
}))

afterEach(cleanup)

it('shows unresolved assessments with their detections and filtered count', async () => {
  const page = {
    id: '1',
    title: 'Unassessed page',
    facts: [],
    verdict: { label: 'Assessment unavailable', tone: 'neutral' },
    detections_text: '1 detection',
    analysis_href: '/analysis/web/run/1',
  }
  load
    .mockResolvedValueOnce({ pages: [], empty: 'All pages' })
    .mockResolvedValueOnce({
      pages: [page],
      pager: { pages: 1, range_text: '1–1 of 1 pages' },
    })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserPages runId="run" analyzerId="browser-check" important={false} />
    </QueryClientProvider>,
  )
  await screen.findByText('All pages')
  fireEvent.click(screen.getByLabelText('Only unresolved assessments'))
  expect(await screen.findByText('Assessment unavailable')).toBeTruthy()
  expect(screen.getByText('1 detection')).toBeTruthy()
  expect(screen.getByText('1–1 of 1 pages')).toBeTruthy()
  expect(load).toHaveBeenLastCalledWith(
    'run',
    'browser-check',
    '',
    false,
    1,
    true,
  )
})

it('keeps unresolved pages neutral without hiding higher run risk', () => {
  const state = emptyWorkspace()
  expect(runVerdict(state, 'risk 0/100 (none)', true, 'unresolved').color).toBe(
    'gray',
  )
  expect(
    runVerdict(state, 'risk 90/100 (high)', true, 'unresolved').color,
  ).toBe('red')
})
