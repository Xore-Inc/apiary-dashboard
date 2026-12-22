// A link clicked before the page has hydrated navigates at once (#578, PR 6).
//
// React holds a click on markup it has not hydrated yet and replays it once
// that part has hydrated; on a slow machine that was over a second after the
// click (the overview at 4x CPU: a sidebar click at 0.5 s waited for
// hydration at ~1.3 s). Until the root has hydrated, a plain left click on a
// same-origin link is taken from React in the capture phase at the window,
// before React's listeners on the document, and the browser follows the link
// itself: the server renders the next page as it does for any full load. From
// hydration on, the router handles every click as before.
//
// The script runs inline in <head> (with the request's CSP nonce), so it is
// listening before the first link is parsed.

import { EARLY_CLICK_SCRIPT } from '#/lib/earlyClick'

/** Set on window once the root has hydrated; the listener then steps aside. */
export const HYDRATED_FLAG = '__APIARY_HYDRATED__'

/** Whether a click on `anchor` is one the browser should follow itself while
 * the page is not hydrated. Exported for the unit test; the inline script
 * carries its own copy (it runs before any module). */
export function followsNatively(
  event: Pick<
    MouseEvent,
    | 'button'
    | 'metaKey'
    | 'ctrlKey'
    | 'shiftKey'
    | 'altKey'
    | 'defaultPrevented'
  >,
  anchor: Pick<HTMLAnchorElement, 'href' | 'target' | 'hasAttribute'> | null,
  origin: string,
): boolean {
  if (!anchor || event.defaultPrevented || event.button !== 0) return false
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return false
  if (
    (anchor.target && anchor.target !== '_self') ||
    anchor.hasAttribute('download')
  )
    return false
  try {
    return new URL(anchor.href).origin === origin
  } catch {
    return false
  }
}

/** The inline script: the same test as followsNatively, plus the listener. */
export const EARLY_NAVIGATION_SCRIPT = `(function(){var w=window;function f(e){if(w.${HYDRATED_FLAG}){w.removeEventListener('click',f,true);return}var t=e.target,a=t&&t.closest?t.closest('a[href]'):null;if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;if(a.target&&a.target!=='_self'||a.hasAttribute('download'))return;var o;try{o=new URL(a.href).origin}catch(x){return}if(o!==location.origin)return;e.stopImmediatePropagation()}w.addEventListener('click',f,true)})()`

/** Everything the page's one inline script does before it has hydrated. */
export const EARLY_SCRIPTS = `${EARLY_NAVIGATION_SCRIPT};${EARLY_CLICK_SCRIPT}`

/** Called once the root has hydrated (the root's first effect). */
export function markHydrated(): void {
  ;(window as unknown as Record<string, boolean>)[HYDRATED_FLAG] = true
}
