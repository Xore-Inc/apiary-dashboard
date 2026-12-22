// A button clicked before the page is ready is pressed once it is (dash#578).
//
// The server's HTML shows the buttons well before their handlers are there:
// until the page has hydrated and its route has loaded, a click did nothing.
// The inline script below takes such a click (keyboard activation is a click
// too) before React sees it, so it can only take effect once, and keeps the
// last one. A mouse press the page is redrawn under, so that the release
// lands on the new copy and no click reaches any control, counts too.
// When the page is ready, the control is pressed if all of this
// holds: it is still there, enabled, with the same name and target, the only
// one of its kind then and now, the address is the same, a few seconds at most
// have passed, and it is a control that only opens or shows something. Anything
// else is dropped. Controls that delete, submit, acknowledge, start a run or
// change a setting are never pressed for the operator; the ones the server's
// HTML shows are disabled until the page is ready (`useReady`).
//
// What may be pressed: a tab, a disclosure, a control that opens a menu, list
// or dialog (aria-haspopup, aria-expanded), and whatever says `data-replay`.
// Links are not handled here: they navigate at once (lib/earlyNavigation.ts).
import { useSyncExternalStore } from 'react'

const RECORD = '__APIARY_EARLY_CLICK__'
const READY = '__APIARY_READY__'
/** A click older than this when the page is ready is dropped. */
export const CLICK_TTL_MS = 5000
const CONTROLS =
  'button,[role=button],[role=tab],[role=menuitem],[role=switch],[role=checkbox],[role=radio],[role=combobox],summary'

export type EarlyClick = {
  control: Element
  /** Every control shown at the time of the click. */
  peers: Element[]
  at: number
  url: string
}

/** The inline script, in <head> before the first control is parsed. */
export const EARLY_CLICK_SCRIPT = `(function(){var w=window,S='${CONTROLS}',P=null;function off(){w.removeEventListener('click',click,true);w.removeEventListener('pointerdown',down,true);w.removeEventListener('pointerup',up,true)}function drop(){var r=w.${RECORD};if(r){r.control.removeAttribute('aria-busy');delete w.${RECORD}}}function pick(e){var t=e.target,c=t&&t.closest?t.closest(S):null;return!c||c.closest('a[href]')||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey?null:c}function shown(c){return{control:c,peers:Array.prototype.filter.call(document.querySelectorAll(S),function(x){return x.getClientRects().length}),url:location.href}}function keep(r){drop();r.at=Date.now();r.control.setAttribute('aria-busy','true');w.${RECORD}=r}function down(e){if(w.${READY}){off();return}drop();var c=pick(e);P=c?shown(c):null;if(P){P.x=e.clientX;P.y=e.clientY}}function up(e){var r=P;P=null;if(w.${READY}||!r||r.control.isConnected||Math.abs(e.clientX-r.x)>10||Math.abs(e.clientY-r.y)>10)return;keep(r)}function click(e){if(w.${READY}){off();return}var c=pick(e);if(!c||e.defaultPrevented)return;e.preventDefault();e.stopImmediatePropagation();keep(shown(c))}w.addEventListener('click',click,true);w.addEventListener('pointerdown',down,true);w.addEventListener('pointerup',up,true)})()`

const nameOf = (el: Element) =>
  (el.getAttribute('aria-label') ?? el.textContent).replace(/\s+/g, ' ').trim()

/** What a control is and does: its kind, its name and its target. */
const keyOf = (el: Element) =>
  JSON.stringify([
    el.tagName,
    nameOf(el),
    ...['role', 'type', 'name', 'aria-haspopup', 'data-replay'].map((a) =>
      el.getAttribute(a),
    ),
  ])

/** Whether pressing the control for the operator can only open or show. */
export function replayable(el: Element): boolean {
  if (el.matches(':disabled,[aria-disabled=true],[aria-busy=true]'))
    return false
  const type = el.getAttribute('type')
  if (el.tagName === 'BUTTON' && type !== 'button' && el.closest('form'))
    return false
  const role = el.getAttribute('role')
  if (role && /^(switch|checkbox|radio|menuitem)/.test(role)) return false
  const popup = el.getAttribute('aria-haspopup')
  return (
    role === 'tab' ||
    el.tagName === 'SUMMARY' ||
    (popup !== null && popup !== 'false') ||
    el.hasAttribute('aria-expanded') ||
    el.closest('[data-replay]') !== null
  )
}

/** The control to press for `click` now, if it still means the same. */
export function replayTarget(
  click: EarlyClick,
  now: number,
  url: string,
  shown: Element[],
): HTMLElement | null {
  if (now - click.at > CLICK_TTL_MS || url !== click.url) return null
  const key = keyOf(click.control)
  if (!onlyOne(click.peers, key)) return null
  const found = onlyOne(shown, key)
  return found && replayable(found) ? (found as HTMLElement) : null
}

/** The one control that reads as `key`, or nothing when there are more. */
function onlyOne(
  controls: Iterable<Element>,
  key: string,
): Element | undefined {
  let found: Element | undefined
  for (const control of controls) {
    if (keyOf(control) !== key) continue
    if (found) return undefined
    found = control
  }
  return found
}

/** Every control that is drawn. */
function shownControls(): Element[] {
  const shown: Element[] = []
  for (const control of document.querySelectorAll(CONTROLS))
    if (control.getClientRects().length > 0) shown.push(control)
  return shown
}

let ready = false
const listeners = new Set<() => void>()

/** The page is ready: presses the last early click, once. */
export function releaseEarlyClick(): void {
  const state = window as unknown as {
    [RECORD]?: EarlyClick
    [READY]?: boolean
  }
  const click = state[RECORD]
  delete state[RECORD]
  state[READY] = true
  ready = true
  for (const listener of listeners) listener()
  if (!click) return
  click.control.removeAttribute('aria-busy')
  replayTarget(
    click,
    Date.now(),
    window.location.href,
    shownControls(),
  )?.click()
}

type LoadingRouter = {
  state: {
    status: string
    isLoading: boolean
    matches: ReadonlyArray<{ status: string }>
  }
}

const loading = ({ state }: LoadingRouter) =>
  state.status !== 'idle' ||
  state.isLoading ||
  state.matches.some((match) => match.status === 'pending')

/** Called once the root has hydrated: releases when the route has loaded and
 * its copy of the page has been drawn, or gives up waiting after the time a
 * click stays good. Returns the cancel. */
export function releaseWhenReady(router: LoadingRouter): () => void {
  const deadline = Date.now() + CLICK_TTL_MS
  let timer: ReturnType<typeof setTimeout>
  let calm = 0
  const check = () => {
    calm = loading(router) ? 0 : calm + 1
    // Two quiet looks in a row: the loaded page has replaced the pending one.
    if (calm >= 2 || Date.now() >= deadline) releaseEarlyClick()
    else timer = setTimeout(check, 50)
  }
  timer = setTimeout(check, 0)
  return () => clearTimeout(timer)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** False on the server and until early clicks are released: for the controls
 * in the server's HTML that change something, which show as not ready. */
export const useReady = () =>
  useSyncExternalStore(
    subscribe,
    () => ready,
    () => false,
  )
