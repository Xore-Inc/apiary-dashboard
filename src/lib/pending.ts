// A page is its own pending state: the route's pendingComponent is the page
// component itself, rendering while the loader runs. The router hands it no
// loader data then, so the page reads its data through this and draws
// skeletons for what is missing: its own layout, filled in as much as is
// known (title, tabs, filters, columns, the URL's ids), never a generic one.
//
// A browser's first load gets that skeleton from the server (lib/pageSsr), so
// the first client render must be the skeleton too, even when the loader has
// already answered: the data shows from the render after hydration.
import { useDeferredValue } from 'react'
import { useHydrated } from '@tanstack/react-router'

export function orPending<T>(data: T): T | undefined {
  const hydrated = useHydrated()
  return typeof window === 'undefined' || hydrated ? data : undefined
}

const PENDING = Symbol('pending')

/** `orPending(data)`, drawn as a transition (dash#578): an answer that lands
 * renders in slices the browser can interrupt instead of one long task, and
 * so does a region that mounts with its answer already there (the page
 * replacing its pending render when the loader finishes): it mounts as its
 * skeleton and draws the data in the deferred render that follows. */
export function useDeferredData<T>(data: T): T | undefined {
  const value = useDeferredValue<T | undefined | typeof PENDING>(
    orPending(data),
    PENDING,
  )
  return value === PENDING ? undefined : value
}

/** When the router shows a page's skeleton (src/router.tsx): only a load
 * still running after `defaultPendingMs`, so a navigation answered from the
 * data cache (lib/query.ts) never shows one, and then for at least
 * `defaultPendingMinMs`, so a cold load reads as loading, not a flicker. */
export const PENDING_TIMING = {
  defaultPendingMs: 120,
  defaultPendingMinMs: 300,
} as const
