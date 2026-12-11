/**
 * The sandbox live view (APIARY#4220): which run children can be watched, and
 * where. The backend issues the token and decides who may watch and control
 * (live_view.rs); the sandbox host checks the token, the run and the kill
 * switch (live_bridge.py). This only decides when a page offers the link.
 */
import type { WorkbenchRunChild } from '#/data/types'

/** The backend analyzer ids that have a live view. */
export const LIVE_ROUTES = ['windows-sandbox', 'linux-sandbox', 'cape'] as const
export type LiveRoute = (typeof LIVE_ROUTES)[number]

const WATCHABLE_STATES = new Set(['queued', 'claimed', 'running'])

export const isLiveRoute = (id: string | undefined): id is LiveRoute =>
  (LIVE_ROUTES as readonly string[]).includes(id ?? '')

/** A child started with live video that has not finished yet. */
export function isLiveWatchable(child: WorkbenchRunChild): boolean {
  return (
    isLiveRoute(child.analyzerWire) &&
    child.runOptions?.liveVideo === true &&
    WATCHABLE_STATES.has(child.state)
  )
}

/** The live view page of one child. */
export const liveHref = (runId: string, analyzerWire: string) =>
  `/live/${encodeURIComponent(runId)}/${encodeURIComponent(analyzerWire)}`

/** The WebSocket the page opens: this server's relay, on the page's own origin. */
export function liveSocketUrl(
  location: Pick<Location, 'protocol' | 'host'>,
): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live-view`
}

export const LIVE_PROTOCOL = 'apiary-live.v1'

/** Reconnect attempts after a drop the sandbox host did not cause. */
export const LIVE_MAX_RECONNECTS = 4

/**
 * How long to wait before asking for a new grant after the socket closed with
 * `code`, or null to stay closed. 1012 is this server telling the page it is
 * restarting, 1006/1001 a connection that dropped without the host ending the
 * session, 0 one that never opened (the proxy had no healthy instance yet).
 * 1000 is the host's own end (run over, kill switch, session time up) and
 * 4403 its refusal: both final.
 */
export function reconnectDelayMs(code: number, retries: number): number | null {
  if (retries >= LIVE_MAX_RECONNECTS) return null
  if (code !== 1012 && code !== 1006 && code !== 1001 && code !== 0) return null
  return 2000 * (retries + 1)
}

/** APIARY#4370: attempts while the run is claimed but its guest is not up yet (a CAPE task boots its VM a minute or more after the run starts). */
export const LIVE_MAX_WAITS_FOR_GUEST = 60

/**
 * How long to wait before asking again after the sandbox host answered "not
 * running" (4403 `not-running: ...`): the page was opened while the run was
 * claimed, before the runner published its guest. Retries every 5 s while the
 * run is not finished, up to LIVE_MAX_WAITS_FOR_GUEST times; null otherwise.
 */
export function guestNotUpDelayMs(
  code: number,
  reason: string,
  waits: number,
  finished: boolean,
): number | null {
  if (
    finished ||
    code !== 4403 ||
    !reason.startsWith('not-running') ||
    waits >= LIVE_MAX_WAITS_FOR_GUEST
  )
    return null
  return 5000
}
