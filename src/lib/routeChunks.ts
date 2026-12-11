// Every route's split components, loaded on the server once per process
// before its first page render (dash#299).
//
// Route components are code-split on the server too (vite.config.ts
// codeSplittingOptions; the server bundle has a chunk per route). A browser's
// full load renders the page's pending component on the server (lib/pageSsr),
// and the first time a process renders a route that component's chunk is not
// loaded yet: the render suspends, React streams the boundary's fallback and
// completes the segment later with its `$RS` script. The browser hydrates in
// the meantime and updates the page at once (the data from the render after
// hydration, lib/pending.ts; the router's client load), so React switches the
// not-yet-hydrated boundary to client rendering and removes its server DOM.
// The late `$RS` then finds its placeholder gone: "Cannot read properties of
// null (reading 'parentNode')", once per route after each deploy or restart,
// never on a reload. With every chunk loaded before the first render, no
// server render suspends on code.
import type { AnyRouter } from '@tanstack/react-router'

let loading: Promise<void> | undefined

/** Starts loading every route's component, pending, error and not-found
 * chunks (once per process) and returns the promise; a chunk that fails to
 * load is left to the render, which reports it as before. */
export function loadEveryRouteChunk(router: AnyRouter): Promise<void> {
  loading ??= Promise.all(
    Object.values(
      router.routesById as Record<
        string,
        Parameters<AnyRouter['loadRouteChunk']>[0]
      >,
    ).flatMap((route) =>
      [undefined, 'errorComponent', 'notFoundComponent'].map((type) =>
        Promise.resolve(
          router.loadRouteChunk(
            route,
            type as 'errorComponent' | 'notFoundComponent' | undefined,
          ),
        ).catch(() => {}),
      ),
    ),
  ).then(() => {})
  return loading
}

/** The server's chunk load, for the root loader to wait on; resolved when none was started (the browser). */
export const everyRouteChunk = (): Promise<void> => loading ?? Promise.resolve()
