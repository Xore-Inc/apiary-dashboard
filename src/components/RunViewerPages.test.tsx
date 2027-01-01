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

it('says how each page was reached and what it led to, as the backend wrote it', async () => {
  const page = (id: string, origin: object, led_to: object | null) => ({
    id,
    title: `Page ${id}`,
    facts: [],
    verdict: { label: 'No threats detected', tone: 'success' },
    detections_text: '',
    analysis_href: `/analysis/web/run/${id}`,
    origin: { via: [], via_omitted: 0, parent: null, ...origin },
    led_to,
  })
  load.mockResolvedValue({
    pages: [
      page(
        '2',
        {
          text: 'Opened from Start',
          via: [{ url: 'https://example.test/hop', status: 302 }],
          via_omitted: 3,
          parent: { listed: false, analysis_href: '/analysis/web/run/1' },
        },
        { text: 'Pages opened from here: 1. Frames: 0.' },
      ),
      page('3', { text: 'Origin not known.' }, null),
    ],
    pager: { pages: 1, range_text: '' },
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserPages
        runId="run"
        analyzerId="windows-sandbox"
        important={false}
      />
    </QueryClientProvider>,
  )
  expect(await screen.findByText('Opened from Start')).toBeTruthy()
  expect(screen.getByText('302 https://example.test/hop')).toBeTruthy()
  expect(screen.getByText('and 3 more redirects')).toBeTruthy()
  expect(screen.getByText('Pages opened from here: 1. Frames: 0.')).toBeTruthy()
  expect(screen.getByText('The filter hides that page.')).toBeTruthy()
  expect(
    screen
      .getByRole('link', { name: 'Open the page it came from' })
      .getAttribute('href'),
  ).toBe('/analysis/web/run/1')
  expect(screen.getByText('Origin not known.')).toBeTruthy()
})
