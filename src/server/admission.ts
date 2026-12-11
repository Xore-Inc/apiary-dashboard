// Admission gates: a fixed number of slots, no wait queue. A request that
// finds every slot taken, or the event loop already behind, is shed at once
// with 503 and Retry-After: 1 (the canonical BFF's answer), and counted on
// /metrics. A slot is held for the life of what it admits (a whole stream)
// and its release runs at most once.
import { eventLoopLagMs, recordShed } from './obs'

/** A positive number from the environment, else the fallback: compose's
 * `${VAR:-}` passes an empty string, which must not become a cap of 0. */
export function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return value > 0 ? value : fallback
}

const LAG_SHED_MS = envInt('BFF_EVENT_LOOP_SHED_MS', 250)

/** A key that also counts against its own cap, e.g. one session's streams
 * or one address's. `reason` is the shed label when the cap is reached. */
export type Holder = { key: string; limit: number; reason: Shed }

/** The shed labels a per-client cap can answer with (the counter's reasons). */
export type Shed =
  | 'stream-per-session'
  | 'stream-per-ip'
  | 'download-per-session'
  | 'download-per-ip'

export function admissionGate(slots: number) {
  let active = 0
  // Live admissions per holder key. An entry is deleted at zero, so the map
  // only ever holds keys with streams open.
  const counts = new Map<string, number>()
  const countOf = (key: string) => counts.get(key) ?? 0
  return {
    /** A release function once admitted, or the 503 to send instead. */
    admit(holders: readonly Holder[] = []): (() => void) | Response {
      const capped = holders.find(
        (holder) => countOf(holder.key) >= holder.limit,
      )
      const reason =
        eventLoopLagMs() > LAG_SHED_MS
          ? 'event-loop-lag'
          : active >= slots
            ? 'queue-full'
            : capped
              ? capped.reason
              : null
      if (reason) {
        recordShed(reason)
        const text =
          reason === 'event-loop-lag'
            ? 'bff overloaded'
            : reason === 'queue-full'
              ? 'bff at capacity'
              : 'too many requests for this client'
        return new Response(text, {
          status: 503,
          headers: { 'retry-after': '1' },
        })
      }
      active++
      const keys = holders.map((holder) => holder.key)
      for (const key of keys) counts.set(key, countOf(key) + 1)
      let released = false
      return () => {
        if (released) return
        released = true
        active--
        for (const key of keys) {
          const left = countOf(key) - 1
          if (left > 0) counts.set(key, left)
          else counts.delete(key)
        }
      }
    },
    /** Streams currently holding `key` (tests and metrics). */
    held: (key: string) => countOf(key),
  }
}
