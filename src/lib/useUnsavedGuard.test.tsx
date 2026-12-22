// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { adminPaneOf } from '#/components/settings/registry'
import { useUnsavedGuard } from './useUnsavedGuard'

afterEach(cleanup)

let blocker: ReturnType<typeof useUnsavedGuard>
async function admin(isDirty: boolean) {
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/admin',
    component: function Admin() {
      blocker = useUnsavedGuard(isDirty, adminPaneOf)
      return <p>admin</p>
    },
  })
  const other = createRoute({
    getParentRoute: () => root,
    path: '/events',
    component: () => <p>events</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([page, other]),
    history: createMemoryHistory({ initialEntries: ['/admin'] }),
  })
  render(<RouterProvider router={router as never} />)
  await screen.findByText('admin')
  // Not awaited: a blocked navigation stays open until it is answered.
  const go = async (href: string) => {
    await act(async () => {
      router.history.push(href)
      await new Promise((r) => setTimeout(r, 20))
    })
    return router.state.location.href
  }
  return { router, go }
}

describe('useUnsavedGuard (#694)', () => {
  it('lets the address change around an edited form', async () => {
    const { go } = await admin(true)
    for (const href of [
      '/admin?range=7d',
      '/admin?settings=appearance',
      // The first tab, now by name.
      '/admin?pane=branding',
    ]) {
      expect(await go(href)).toBe(href)
      expect(blocker.status).toBe('idle')
    }
  })

  it.each(['/admin?pane=behavior', '/events'])(
    'asks before %s, stays on "keep editing" and goes on "discard"',
    async (href) => {
      const { go, router } = await admin(true)
      expect(await go(href)).toBe('/admin')
      expect(blocker.status).toBe('blocked')
      act(() => blocker.reset?.())
      expect(router.state.location.href).toBe('/admin')

      await go(href)
      await act(async () => {
        blocker.proceed?.()
        await new Promise((r) => setTimeout(r, 20))
      })
      expect(router.state.location.href).toBe(href)
    },
  )

  it('never asks without unsaved edits', async () => {
    const { go } = await admin(false)
    expect(await go('/events')).toBe('/events')
  })
})
