// Desktop notifications and a sound for events at or above the operator's
// severity threshold, and for canarytoken fires when asked for. Throttled:
// one notice per interval, a burst folded into "N events". Nothing is shown
// in the page itself; operational problems are the toasts' job.
import { useCallback, useLayoutEffect, useRef } from 'react'
import type { HoneypotEvent, Severity } from '#/data/types'
import { useLiveEvents } from '#/lib/live'
import { usePreferences } from '#/lib/prefs'

const RANK: Record<Severity, number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
}
const MIN_GAP_MS = 15_000

/** A missing severity sits below `info`: an unclassified event clears no
 * threshold except a canarytoken fire, which is checked on its own. */
const rankOf = (severity: Severity | undefined): number =>
  severity ? RANK[severity] : -1

const detailOf = (event: HoneypotEvent): string =>
  event.summary || event.eventName || 'Event'

/** A short two-tone chime, made on the spot (no audio file to ship). */
function chime() {
  try {
    const context = new AudioContext()
    for (const [freq, at] of [
      [880, 0],
      [660, 0.12],
    ] as const) {
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.08, context.currentTime + at)
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        context.currentTime + at + 0.25,
      )
      osc.connect(gain).connect(context.destination)
      osc.start(context.currentTime + at)
      osc.stop(context.currentTime + at + 0.3)
    }
  } catch {
    /* no audio: the notification still shows */
  }
}

export function EventNotifications() {
  const prefs = usePreferences()
  const desktop = prefs?.notifyDesktop
  const sound = prefs?.notifySound
  const severity = prefs?.notifySeverity
  const canary = prefs?.notifyCanary
  const next = useRef(0)
  const receive = useRef<((event: HoneypotEvent) => void) | null>(null)

  // Keep the stream subscription stable across preference changes.
  const onEvent = useCallback(
    (event: HoneypotEvent) => receive.current?.(event),
    [],
  )
  useLiveEvents(onEvent)

  useLayoutEffect(() => {
    if ((!desktop && !sound) || !severity) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let count = 0
    let exceptions = 0
    let newest: HoneypotEvent | undefined

    function cancel() {
      clearTimeout(timer)
      timer = undefined
      count = exceptions = 0
      newest = undefined
    }

    function flush() {
      if (!newest) return
      const event = newest
      const single = count === 1
      const title = single
        ? exceptions
          ? 'Canary alert'
          : [event.severity, detailOf(event)].filter(Boolean).join(': ')
        : exceptions
          ? `${count} events including ${exceptions} below-threshold canary ${exceptions === 1 ? 'alert' : 'alerts'}`
          : `${count} events at ${severity} or above`
      const body = single
        ? `${exceptions ? detailOf(event) + ' · ' : ''}${event.sensor} · from ${event.srcIp}`
        : `Newest: ${detailOf(event)}`
      cancel()
      next.current = Date.now() + MIN_GAP_MS
      if (sound) chime()
      if (
        desktop &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        const note = new Notification(title, { body, tag: 'apiary-events' })
        const href = single ? `/events/${event.id}` : '/events?since=1h'
        note.onclick = () => {
          window.focus()
          window.location.assign(href)
        }
      }
    }

    receive.current = (event) => {
      if (rankOf(event.severity) < RANK[severity]) {
        if (!canary || event.sensor !== 'canarytokens') return
        exceptions++
      }
      count++
      newest = event // Arrival order, even when sensor clocks disagree.
      const delay = next.current - Date.now()
      if (delay <= 0) flush()
      else timer ??= setTimeout(flush, delay)
    }
    window.addEventListener('pagehide', cancel)
    return () => {
      receive.current = null
      cancel()
      window.removeEventListener('pagehide', cancel)
    }
  }, [desktop, sound, severity, canary])
  return null
}
