// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { afterEach, expect, it } from 'vitest'
import { RangePicker } from './RangePicker'

afterEach(cleanup)

it('shows the window a link brought, and replaces it with the one chosen (#703)', async () => {
  const root = createRootRoute()
  const events = createRoute({
    getParentRoute: () => root,
    path: '/events',
    component: () => <RangePicker scope="full" />,
  })
  const router = createRouter({
    routeTree: root.addChildren([events]),
    history: createMemoryHistory({
      initialEntries: ['/events?since=1h&page=4&sensor=cowrie'],
    }),
  })
  render(<RouterProvider router={router as never} />)
  const user = userEvent.setup()
  await user.click(
    await screen.findByRole('combobox', { name: /Time range: .*hour/i }),
  )
  await user.click(await screen.findByRole('option', { name: /7 days/i }))
  await waitFor(() =>
    expect(router.state.location.search).toEqual({
      range: '7d',
      sensor: 'cowrie',
    }),
  )
})
