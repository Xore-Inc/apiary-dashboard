import { useBlocker } from '@tanstack/react-router'

/** Asks before a navigation drops unsaved edits (#694): one that leaves the
 * page, or that changes the part of it `sectionOf` reads from the address.
 * Everything else in the address (time range, an open dialog) keeps the form
 * on screen, so it passes. A reload or a closed tab asks as well. */
export function useUnsavedGuard(
  isDirty: boolean,
  sectionOf: (search: object) => string,
) {
  return useBlocker({
    shouldBlockFn: ({ current, next }) =>
      isDirty &&
      (current.pathname !== next.pathname ||
        sectionOf(current.search) !== sectionOf(next.search)),
    enableBeforeUnload: () => isDirty,
    withResolver: true,
  })
}
