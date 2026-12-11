/** The event page title (D3 #4035): a short one-line summary, never the body.
 *
 * The headline comes from the backend (`headline_of` in event_detail.rs), so it
 * is the same for every event kind. The title is that headline, the sensor and
 * the event type, joined by a middle dot. The full summary, body included, stays
 * on the page in "What the sensor captured" and "Captured exchange". */

const MAX = 120

export function eventTitle(event: {
  headline?: string
  summary?: string
  sensor: string
  type?: string
}): string {
  const head = event.headline ?? firstSegment(event.summary ?? '')
  return [head, event.sensor, event.type]
    .filter((part): part is string => !!part && part.trim() !== '')
    .join(' · ')
}

/** Fallback when the backend sent no headline: the summary up to its first
 * double space, cut to the same limit. */
function firstSegment(summary: string): string {
  const head = summary.split('  ')[0].trim()
  return head.length > MAX ? `${head.slice(0, MAX - 1)}…` : head
}
