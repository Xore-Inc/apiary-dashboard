// Long-lived answers outlive the request that checked the session (dash#650).
// The live event stream (/api/live), the live workspace feed and the live view
// socket each checked the session once, when they opened, and then streamed
// for as long as the page stayed open: a user disabled, signed out or demoted
// at Keycloak (#599) kept receiving them. A watch asks again on a short
// interval and ends the answer once the session is gone or its role changed;
// the browser reconnects and is answered as it now stands (401, or the
// viewer's redacted feed).
//
// Each ask reads the session through the re-checking store (sessionRecheck.ts),
// so an open stream also re-checks at Keycloak once the last answer is a
// minute old, as any other request would. Server-only.
//
// Imported by liveRelay.ts and so by server.ts: no imports here (Dockerfile
// COPY list).

/** How often an open stream asks: a quarter of sessionRecheck.ts's
 * RECHECK_INTERVAL_MS (the test holds them together), so the re-check itself
 * is never more than this late. A refusal ends the stream at most
 * RECHECK_INTERVAL_MS + WATCH_INTERVAL_MS after Keycloak's last good answer.
 * A fresh session costs one store read per ask. */
export const WATCH_INTERVAL_MS = 15_000

/** `true` while the answer may continue. A throw counts as no. */
export type StillAllowed = () => Promise<boolean>

type Timers = {
  set: (fn: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

const realTimers: Timers = {
  set: (fn, ms) => setInterval(fn, ms),
  clear: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
}

/** Asks `allowed` every `intervalMs`; the first no calls `end` once and stops.
 * Returns the stop function for an answer that ends on its own. One ask at a
 * time: a slow store never stacks asks. */
export function watchSession(
  allowed: StillAllowed,
  end: () => void,
  intervalMs: number = WATCH_INTERVAL_MS,
  timers: Timers = realTimers,
): () => void {
  let stopped = false
  let asking = false
  const stop = () => {
    if (stopped) return
    stopped = true
    timers.clear(handle)
  }
  const handle = timers.set(() => {
    if (stopped || asking) return
    asking = true
    allowed()
      .catch(() => false)
      .then((ok) => {
        asking = false
        if (ok || stopped) return
        stop()
        end()
      })
  }, intervalMs)
  return stop
}

/** The same user with the same roles: a role change ends the stream too, so a
 * demoted admin's reconnect is answered with the viewer's view. */
export function sameAccess(
  before: { roles: string[] },
  now: { roles: string[] } | null,
): boolean {
  if (!now || now.roles.length !== before.roles.length) return false
  for (const role of before.roles) if (!now.roles.includes(role)) return false
  return true
}
