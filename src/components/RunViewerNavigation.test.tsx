// @vitest-environment jsdom
// apiary-dashboard#735: the steps between a run's pages, as the backend sends
// them: nested under what they came from, the unproven ones apart, and in
// order of time. Nothing here works out a relation.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RunViewerNavigation } from './RunViewerNavigation'

const load = vi.hoisted(() => vi.fn())
vi.mock('#/data/resources', () => ({
  runViewerNavigationQuery: (...args: unknown[]) => ({
    queryKey: ['navigation', ...args],
    queryFn: () => load(...args),
  }),
}))
afterEach(cleanup)

const step = (key: string, title: string, more: object = {}) => ({
  key,
  from: null,
  kind: 'page',
  kind_label: 'Page',
  title,
  url: `https://example.test/${key}`,
  at_text: '+1 s',
  how: `how ${key}`,
  analysis_href: null,
  request_href: null,
  ...more,
})
const child = step('n2', 'Second', {
  from: 'n1',
  analysis_href: '/analysis/web/run/2',
  request_href: '/analysis/web/run/2?tab=http&request=4',
})
const answer = {
  state: 'recorded',
  text: '',
  count_text: '3 steps',
  omitted_text: '2 more steps were beyond what the run keeps.',
  tree: [step('n1', 'Start', { children: [{ ...child, children: [] }] })],
  unlinked: [step('n3', 'Loose', { children: [] })],
  rows: [],
}

function show(order: 'tree' | 'time', selected?: string) {
  const onSelect = vi.fn()
  const onFollow = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RunViewerNavigation
        runId="run"
        analyzerId="windows-sandbox"
        order={order}
        selected={selected}
        onSelect={onSelect}
        onFollow={onFollow}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  )
  return Object.assign(onSelect, { onFollow })
}

it('nests each step under what it came from and keeps the unproven apart', async () => {
  load.mockResolvedValue(answer)
  const onSelect = show('tree')
  expect(await screen.findByText('Page · Second')).toBeTruthy()
  expect(screen.getByText('Not linked to what came before')).toBeTruthy()
  expect(screen.getByText(/3 steps/)).toBeTruthy()
  expect(screen.getByText(answer.omitted_text)).toBeTruthy()
  expect(load).toHaveBeenCalledWith('run', 'windows-sandbox', 'tree')
  fireEvent.click(screen.getByText('Page · Second'))
  expect(onSelect).toHaveBeenCalledWith('n2')
})

it('shows the picked step with its request and what it came from', async () => {
  load.mockResolvedValue(answer)
  const onSelect = show('tree', 'n2')
  const request = await screen.findByRole('link', {
    name: 'Open the request that loaded it',
  })
  expect(request.getAttribute('href')).toBe(child.request_href)
  fireEvent.click(
    screen.getByRole('button', { name: 'Show what it came from' }),
  )
  expect(onSelect.onFollow).toHaveBeenCalledWith('n1')
})

it('says that a step of an old link is not there, and that a run kept none', async () => {
  load.mockResolvedValue(answer)
  show('tree', 'n99')
  expect(
    await screen.findByText("This step is not in the run's record."),
  ).toBeTruthy()
  cleanup()
  load.mockResolvedValue({
    ...answer,
    state: 'not-kept',
    text: 'This run did not record how its pages lead to each other.',
    tree: [],
    unlinked: [],
  })
  show('tree')
  expect(
    await screen.findByText(
      'This run did not record how its pages lead to each other.',
    ),
  ).toBeTruthy()
})

it('lists the steps in order of time', async () => {
  load.mockResolvedValue({
    ...answer,
    tree: [],
    unlinked: [],
    rows: [step('n1', 'Start'), child],
  })
  const onSelect = show('time')
  expect(await screen.findByRole('table')).toBeTruthy()
  expect(load).toHaveBeenCalledWith('run', 'windows-sandbox', 'time')
  fireEvent.click(screen.getByRole('button', { name: 'Details of step n2' }))
  expect(onSelect).toHaveBeenCalledWith('n2')
})
