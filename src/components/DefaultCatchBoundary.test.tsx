// @vitest-environment jsdom
// "Try again" and the wait the backend asked for (#655), in a real router with
// a controlled clock.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Theme } from '@astryxdesign/core/theme'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '#/data/errors'
import { verbatimTheme } from '#/themes/apiary/verbatim/verbatim'
import { DefaultCatchBoundary } from './DefaultCatchBoundary'

const answers: Array<ApiError | string> = []
const read = vi.fn(async () => {
  const answer = answers.shift()
  if (answer instanceof ApiError) throw answer
  return answer
})
const layoutRead = vi.fn(async () => 'layout')

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-22T10:00:00Z') })
  read.mockClear()
  layoutRead.mockClear()
  answers.length = 0
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const busy = (retryAfter?: number) =>
  new ApiError('overloaded', 'getEvents', { retryAfter })

async function open(...queue: Array<ApiError | string>) {
  answers.push(...queue)
  const root = createRootRoute({
    loader: layoutRead,
    staleTime: Infinity,
    component: () => (
      <Theme theme={verbatimTheme}>
        <Outlet />
      </Theme>
    ),
  })
  const events = createRoute({
    getParentRoute: () => root,
    path: '/events',
    loader: read,
    component: () => <p>the events</p>,
  })
  const other = createRoute({
    getParentRoute: () => root,
    path: '/other',
    component: () => <p>another page</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([events, other]),
    history: createMemoryHistory({
      initialEntries: ['/events?sensor=dionaea&range=7d'],
    }),
    defaultErrorComponent: DefaultCatchBoundary,
    defaultPreloadStaleTime: 0,
  })
  render(<RouterProvider router={router as never} />)
  await pass(50)
  return router
}
const button = () => screen.getByRole('button', { name: /Try again/ })
const held = () =>
  button().hasAttribute('disabled') ||
  button().getAttribute('aria-disabled') === 'true'

it('holds "Try again" until the wait is over, then asks once', async () => {
  const router = await open(busy(30), 'fine')
  expect(held()).toBe(true)
  expect(screen.getByText(/It asked to wait 30 s, until/)).toBeTruthy()
  fireEvent.click(button())
  fireEvent.click(button())
  await pass(29_000)
  expect(held()).toBe(true)
  expect(read).toHaveBeenCalledTimes(1)

  await pass(1_000)
  expect(held()).toBe(false)
  expect(screen.getByText(/The wait it asked for is over/)).toBeTruthy()
  fireEvent.click(button())
  await pass(50)
  expect(screen.getByText('the events')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(2)
  // Only the view that failed was asked again, on the same address.
  expect(layoutRead).toHaveBeenCalledTimes(1)
  expect(router.state.location.href).toBe('/events?sensor=dionaea&range=7d')
})

it('waits anew after a second refusal', async () => {
  await open(busy(5), busy(60), 'fine')
  await pass(5_000)
  fireEvent.click(button())
  await pass(50)
  expect(read).toHaveBeenCalledTimes(2)
  expect(screen.getByText(/It asked to wait 1 m, until/)).toBeTruthy()
  await pass(30_000)
  expect(held()).toBe(true)
  await pass(30_000)
  expect(held()).toBe(false)
})

it('is right at once when a hidden tab comes back late', async () => {
  await open(busy(30))
  // The tab slept: the clock moved on, its timers did not run.
  vi.setSystemTime(Date.now() + 45_000)
  expect(held()).toBe(true)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(held()).toBe(false)
})

it('can be pressed at once when no wait was asked for', async () => {
  await open(busy(), 'fine')
  expect(held()).toBe(false)
  fireEvent.click(button())
  await pass(50)
  expect(screen.getByText('the events')).toBeTruthy()
})

it('names a long wait, and leaves the rest of the dashboard usable', async () => {
  const router = await open(busy(7200))
  expect(screen.getByText(/unusually long wait \(2 h\)/)).toBeTruthy()
  await act(async () => {
    void router.navigate({ to: '/other' as never })
    await vi.advanceTimersByTimeAsync(50)
  })
  expect(screen.getByText('another page')).toBeTruthy()
})
