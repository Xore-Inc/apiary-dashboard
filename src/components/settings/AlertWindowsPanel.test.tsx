// @vitest-environment jsdom
// apiary-dashboard#731: a window is planned only for the scope that was
// previewed, what was held stays visible, and a failure is never "no windows".
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '#/data/errors'
import type { AlertWindowWire } from '#/data/contracts/operations'
import { AlertWindowsPanel } from './AlertWindowsPanel'

const list = vi.hoisted(() => vi.fn())
const preview = vi.hoisted(() => vi.fn())
const create = vi.hoisted(() => vi.fn())
const cancel = vi.hoisted(() => vi.fn())
vi.mock('#/lib/browserZone', () => ({ browserTimeZone: () => 'Europe/Berlin' }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useNavigate: () => vi.fn(),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (original) => {
  const read = (key: string, fn: (...args: unknown[]) => unknown) =>
    Object.assign(
      (...args: unknown[]) => ({
        queryKey: [key, ...args],
        queryFn: () => fn(...args),
        retry: false,
      }),
      { key: [key] },
    )
  return {
    ...(await original<object>()),
    alertWindowsQuery: read('windows', list),
    alertWindowPreviewQuery: read('preview', preview),
    sensorCatalogQuery: read('sensors', () => [
      { sensor: 'cowrie', events: 1 },
    ]),
  }
})
vi.mock('#/data/writes', async (original) => ({
  ...(await original<object>()),
  createAlertWindowWrite: () => 'create',
  cancelAlertWindowWrite: () => 'cancel',
}))
vi.mock('#/lib/mutation', () => ({
  useDataMutation: (which: string) => ({
    isPending: false,
    mutateAsync: which === 'create' ? create : cancel,
  }),
}))
// The calendar is the library's; here a time is typed.
vi.mock('@astryxdesign/core/DateTimeInput', () => ({
  DateTimeInput: (props: {
    label: string
    value?: string
    onChange: (value: string) => void
  }) => (
    <input
      aria-label={props.label}
      value={props.value ?? ''}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}))

const KINDS = [
  { name: 'SensorStale', label: 'Sensor silent' },
  { name: 'IngestLag', label: 'Events arrive late' },
]
const planned = (over: Partial<AlertWindowWire>): AlertWindowWire => ({
  id: 'window-1',
  starts_at: '2026-12-20T09:00:00Z',
  ends_at: '2026-12-20T11:00:00Z',
  timezone: 'Europe/Berlin',
  reason: 'Switch replaced',
  kinds: ['SensorStale'],
  sensors: ['cowrie'],
  critical_goes_out: true,
  owner: 'alice',
  created_at: '2026-12-19T09:00:00Z',
  cancelled_at: null,
  cancelled_by: '',
  released_at: null,
  still_open: 0,
  summary_state: '',
  summary_text: '',
  state: 'active',
  held: 3,
  ...over,
})
const alert = {
  key: 'stale:cowrie',
  kind: 'SensorStale',
  label: 'Sensor silent',
  title: 'cowrie is silent',
  severity: 'high',
  last_seen: '2026-12-29T10:00:00Z',
}

const dirty = vi.fn()
beforeEach(() => {
  for (const mock of [list, preview, create, cancel, dirty]) mock.mockReset()
  list.mockResolvedValue({ windows: [], kinds: KINDS })
  preview.mockResolvedValue({
    since: '2026-12-23T00:00:00Z',
    count: 1,
    complete: true,
    alerts: [alert],
  })
  create.mockResolvedValue(planned({ state: undefined }))
  cancel.mockResolvedValue(undefined)
})
afterEach(cleanup)

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlertWindowsPanel onDirty={dirty} />
    </QueryClientProvider>,
  )
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: false }), {
    target: { value },
  })
const plan = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Plan the window' })
const blocked = () =>
  plan().disabled || plan().getAttribute('aria-disabled') === 'true'

async function fill() {
  show()
  fireEvent.click(
    await screen.findByRole('checkbox', { name: 'Sensor silent' }),
  )
  type('Starts', '2026-12-31T10:00:00')
  type('Ends', '2026-12-31T12:00')
  type('Reason', ' Switch replaced ')
}

it('plans exactly the scope that was previewed', async () => {
  await fill()
  expect(blocked()).toBe(true)
  expect(screen.getByText('Preview this choice first.')).toBeTruthy()
  press('Preview')
  expect(await screen.findByText('cowrie is silent')).toBeTruthy()
  expect(blocked()).toBe(false)

  // Another scope: the old preview is gone, and planning with it.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Events arrive late' }))
  expect(screen.queryByText('cowrie is silent')).toBeNull()
  expect(blocked()).toBe(true)
  press('Preview')
  await waitFor(() => expect(blocked()).toBe(false))
  const scope = {
    kinds: ['SensorStale', 'IngestLag'],
    sensors: [],
    critical_goes_out: true,
  }
  expect(preview.mock.calls.at(-1)).toEqual([scope])

  fireEvent.click(plan())
  expect(await screen.findByText('The window is planned')).toBeTruthy()
  // The instants the backend made of the local times.
  expect(screen.getByText(/2026-12-20T09:00:00Z/)).toBeTruthy()
  expect(create.mock.calls[0][0][1]).toEqual({
    ...scope,
    starts: '2026-12-31T10:00',
    ends: '2026-12-31T12:00',
    timezone: 'Europe/Berlin',
    reason: 'Switch replaced',
  })
  expect(dirty.mock.calls).toEqual([[false], [true], [false]])
})

it('keeps the form and says why a time was refused, and retries as the same window', async () => {
  create.mockRejectedValue(
    new ApiError('invalid', 'createAlertWindow', {
      detail: 'that time happens twice in this zone, the clocks go back',
    }),
  )
  await fill()
  press('Preview')
  await screen.findByText('cowrie is silent')
  fireEvent.click(plan())
  expect(await screen.findByText(/happens twice in this zone/)).toBeTruthy()
  expect(
    screen.getByLabelText<HTMLInputElement>('Reason', { exact: false }).value,
  ).toBe(' Switch replaced ')
  fireEvent.click(plan())
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  const ids = () => create.mock.calls.map(([[id]]) => id as string)
  expect(ids()[1]).toBe(ids()[0])
  type('Reason', 'Another one')
  fireEvent.click(plan())
  await waitFor(() => expect(create).toHaveBeenCalledTimes(3))
  expect(ids()[2]).not.toBe(ids()[0])
})

it('says when a preview did not see everything', async () => {
  preview.mockResolvedValue({
    since: '2026-12-23T00:00:00Z',
    count: 70,
    complete: false,
    incomplete_reason: 'The search answered only in part.',
    alerts: [alert],
  })
  await fill()
  press('Preview')
  expect(await screen.findByText(/held back: at least 70\./)).toBeTruthy()
  expect(screen.getByText(/The newest 1 are listed/)).toBeTruthy()
  expect(screen.getByText('The search answered only in part.')).toBeTruthy()
})

it('shows two windows at once, what each held, and cancels only the one', async () => {
  list.mockResolvedValue({
    kinds: KINDS,
    windows: [
      planned({}),
      planned({
        id: 'window-2',
        reason: 'Kernel update',
        sensors: [],
        critical_goes_out: false,
        held: 1,
      }),
      planned({
        id: 'window-3',
        reason: 'Old one',
        state: 'ended',
        released_at: '2026-12-20T11:00:30Z',
        held: 5,
        still_open: 2,
        summary_state: 'sent',
      }),
    ],
  })
  show()
  const [one, two, old] = within(
    await screen.findByRole('table', { name: 'Maintenance windows' }),
  )
    .getAllByRole('row')
    .slice(1)
  expect(one.textContent).toContain('Active')
  expect(one.textContent).toContain('Sensor silent')
  expect(one.textContent).toContain('Only for: cowrie')
  expect(one.textContent).toContain('Critical alerts are sent all the same')
  expect(one.textContent).toContain('2026-12-20T09:00:00Z')
  expect(two.textContent).toContain('For every sensor')
  expect(two.textContent).toContain('Critical alerts are held too')
  expect(old.textContent).toContain('Still open at the end: 2')
  expect(old.textContent).toContain('The summary was sent')
  expect(within(old).queryByRole('button')).toBeNull()

  press('Cancel the window: Kernel update')
  expect(cancel).not.toHaveBeenCalled()
  press('Cancel the window')
  await waitFor(() => expect(cancel.mock.calls).toEqual([[['window-2']]]))
})

it('does not read a failure as "nothing is held"', async () => {
  list.mockRejectedValueOnce(new Error('down'))
  const { container } = show()
  expect(container.textContent).not.toContain('No window was ever planned')
  expect(
    await screen.findByText('The maintenance windows did not load'),
  ).toBeTruthy()
  expect(screen.getByText(/right now is not known/)).toBeTruthy()
  press('Try again')
  expect(await screen.findByText(/No window was ever planned/)).toBeTruthy()
})
