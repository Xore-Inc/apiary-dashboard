// "Wait before you ask again" (RFC 9110 Retry-After, #655): the header's two
// forms as seconds, and a wait as a deadline, so a tab that slept through it
// comes back to the right state.
import { useEffect, useState } from 'react'

/** The header as whole seconds from `now`: a number of seconds, or an HTTP
 * date. Absent, malformed, zero or already past is no wait. */
export function retryAfterSeconds(
  header: string | null | undefined,
  now = Date.now(),
): number | undefined {
  const value = header?.trim() ?? ''
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : // Every HTTP date starts with its weekday; Date.parse alone would also
      // read "-5" or "2" as a year.
      /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/.test(value)
      ? Math.ceil((Date.parse(value) - now) / 1000)
      : NaN
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined
}

/** setTimeout's longest delay; a longer wait is armed again. */
const MAX_DELAY = 2 ** 31 - 1

/** Waits `seconds` from the moment `cause` (the error) arrived. `until` is
 * unknown in the first render, which the server draws too: `isWaiting` is
 * already true there. */
export function useWait(seconds: number | undefined, cause: unknown) {
  const [wait, setWait] = useState<{ cause: unknown; until: number }>()
  const [over, setOver] = useState<unknown>()
  const current = wait?.cause === cause ? wait : undefined
  useEffect(() => {
    if (!seconds) return
    const until = Date.now() + seconds * 1000
    setWait({ cause, until })
    let timer: ReturnType<typeof setTimeout>
    const look = () => {
      clearTimeout(timer)
      const left = until - Date.now()
      if (left <= 0) setOver(cause)
      else timer = setTimeout(look, Math.min(left, MAX_DELAY))
    }
    look()
    // A background tab's timers are held back: look again on return.
    document.addEventListener('visibilitychange', look)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [seconds, cause])
  return {
    isWaiting: Boolean(seconds) && over !== cause,
    until: current?.until,
  }
}
