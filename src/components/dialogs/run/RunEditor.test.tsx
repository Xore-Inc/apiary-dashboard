// @vitest-environment jsdom
// The run editor as a page (#676): one submit, a refusal that keeps the setup,
// the answer in place, and the codes that are shown once.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { RunEditor } from './RunEditor'

const queue = vi.hoisted(() => vi.fn())
const guard = vi.hoisted(() => vi.fn())
vi.mock('./useRunDialog', () => ({
  useRunEditor: () => ({
    state: { tab: 'deep', url: '', file: null },
    mode: 'simple',
    dirty: true,
    busy: false,
    blockers: [],
    queue,
  }),
}))
vi.mock('./Bodies', () => ({
  SimpleBody: () => 'the setup',
  ProBody: () => null,
  BrowserOnlyBody: () => null,
}))
vi.mock('./TopBar', () => ({
  EditorActions: () => null,
  EditorTabs: () => null,
  RUN_PANEL_ID: 'panel',
}))
vi.mock('./PresetBar', () => ({ PresetBar: () => null }))
vi.mock('#/components/PageFrame', () => ({
  PageFrame: ({
    children,
    footer,
  }: {
    children: ReactNode
    footer: ReactNode
  }) => (
    <>
      {children}
      {footer}
    </>
  ),
  PageTrail: () => null,
}))
vi.mock('#/components/AppDialog', () => ({ ConfirmDialog: () => null }))
vi.mock('#/components/analyzers/WorkbenchRuns', () => ({
  queuedMessage: () => ({ title: 'Run queued', description: '' }),
}))
vi.mock('#/lib/useUnsavedGuard', () => ({
  useUnsavedGuard: (dirty: boolean) => {
    guard(dirty)
    return { status: 'idle' }
  },
}))

const answer = {
  run: {
    id: 'run_2',
    children: [{ analyzerWire: 'linux-sandbox' }],
  },
  reused: false,
  shares: [],
}
let n = 0
const show = (lost = false) =>
  render(
    <RunEditor
      search={{
        edit: 'sample',
        hash: String((n += 1)),
        back: '/payloads?page=2',
      }}
      init={{}}
      lost={lost}
    />,
  )
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

it('queues once and shows the answer in place of the setup', async () => {
  queue.mockResolvedValue(answer)
  show()
  press('Run analysis')
  expect(await screen.findByText('Run queued')).toBeTruthy()
  expect(queue).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('the setup')).toBeNull()
  expect(
    screen.getByRole('link', { name: 'Watch the run' }).getAttribute('href'),
  ).toBe('/live/run_2/linux-sandbox')
  expect(guard).toHaveBeenLastCalledWith(false)
})

it('keeps the setup when the run is refused', async () => {
  queue.mockRejectedValue(new Error('The route is not available.'))
  show()
  press('Run analysis')
  expect(await screen.findByText('The route is not available.')).toBeTruthy()
  expect(screen.getByText('the setup')).toBeTruthy()
  expect(guard).toHaveBeenLastCalledWith(true)
})

it('asks before leaving until the access codes are copied', async () => {
  queue.mockResolvedValue({
    ...answer,
    shares: [{ label: 'vendor', token: 't', code: 'ABCD234567' }],
  })
  show()
  press('Run analysis')
  expect(await screen.findByText('ABCD234567')).toBeTruthy()
  expect(guard).toHaveBeenLastCalledWith(true)
  press('I have copied the codes')
  expect(guard).toHaveBeenLastCalledWith(false)
})

it('says when the address or file has to be given again', () => {
  show(true)
  expect(screen.getByText('Choose what to analyze again')).toBeTruthy()
})

it('leads to the comparison once both runs are queued (APIARY#4674)', async () => {
  queue.mockResolvedValue({
    run: null,
    reused: false,
    shares: [],
    comparison: { id: 'cmp_1', name: 'A and B' },
  })
  show()
  press('Run analysis')
  expect(await screen.findByText('Both runs are queued')).toBeTruthy()
  expect(
    screen
      .getByRole('link', { name: 'Open the comparison' })
      .getAttribute('href'),
  ).toBe('/analysis/compare/cmp_1')
})
