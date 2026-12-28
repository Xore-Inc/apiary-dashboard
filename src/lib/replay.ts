/**
 * The recorded replay of a finished sandbox run (APIARY#4338 addenda 2 and 3).
 * The sandbox host records the run's live feed when it ends
 * (live_feed.record_feed: hello, events ordered by time, end); the workspace
 * plays the screen recording and shows, at every playback position, exactly
 * what the live page showed at that moment: the state is the same fold
 * (applyEvents) over the events up to the position. Seeking back drops the
 * later rows; seeking forward adds them. Pure: no React, no fetching.
 */
import { applyEvents, emptyWorkspace } from './liveWorkspace'
import type { WorkspaceState } from './liveWorkspace'

type Raw = Record<string, unknown>

export interface Recorded {
  hello: Raw | null
  /** Events in time order, hello and end excluded. */
  events: Raw[]
  /** Epoch seconds of each event, same order (alert times are ISO strings in the feed). */
  times: number[]
  /** Each event's place in the file (hello and end not counted), same order:
   * what a note names it by. */
  indices: number[]
  end: Raw | null
  first: number
  last: number
  /** Lines that were not JSON (a cut file), counted. */
  skipped: number
}

export function eventTime(e: Raw): number {
  const t = e.t
  if (typeof t === 'number' && Number.isFinite(t)) return t
  if (typeof t === 'string' && t) {
    const ms = Date.parse(t)
    return Number.isFinite(ms) ? ms / 1000 : 0
  }
  return 0
}

/** The recorded feed file (NDJSON) as a replayable list. */
export function parseRecorded(text: string): Recorded {
  let hello: Raw | null = null
  let end: Raw | null = null
  const rows: Array<{ e: Raw; t: number; i: number }> = []
  let skipped = 0
  let i = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      skipped += 1
      continue
    }
    if (!parsed || typeof parsed !== 'object') continue
    const e = parsed as Raw
    if (e.k === 'hello') hello = e
    else if (e.k === 'end') end = e
    else rows.push({ e, t: eventTime(e), i: i++ })
  }
  rows.sort((a, b) => a.t - b.t || a.i - b.i)
  const times = rows.map((r) => r.t)
  const firstTimed = times.find((t) => t > 0) ?? 0
  return {
    hello,
    events: rows.map((r) => r.e),
    times,
    indices: rows.map((r) => r.i),
    end,
    first:
      typeof hello?.first_event === 'number' && hello.first_event > 0
        ? hello.first_event
        : firstTimed,
    last:
      typeof hello?.last_event === 'number' && hello.last_event > 0
        ? hello.last_event
        : (times.at(-1) ?? 0),
    skipped,
  }
}

/** How many events happened at or before `epoch` (binary search). */
export function countUntil(rec: Recorded, epoch: number): number {
  let lo = 0
  let hi = rec.times.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (rec.times[mid] <= epoch) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The workspace as it stood at `epoch` (Infinity: everything, "show all"). */
export function stateAt(rec: Recorded, epoch: number): WorkspaceState {
  const n = epoch === Infinity ? rec.events.length : countUntil(rec, epoch)
  const head = rec.hello ? [rec.hello] : []
  const done = n >= rec.events.length && rec.end ? [rec.end] : []
  return applyEvents(emptyWorkspace(), [
    ...head,
    ...rec.events.slice(0, n),
    ...done,
  ])
}

/**
 * The same state, folded incrementally: moving forward applies only the new
 * events; moving back starts over (a fold has no undo). Keeps the playback
 * cheap at four updates a second on a long run.
 */
export class ReplayCursor {
  private n = -1
  private state: WorkspaceState = emptyWorkspace()

  constructor(private readonly rec: Recorded) {}

  at(epoch: number): WorkspaceState {
    return this.first(
      epoch === Infinity ? this.rec.events.length : countUntil(this.rec, epoch),
    )
  }

  /** The state after the first `n` events: stops between two events of one
   * time, which a position in time cannot. */
  first(n: number): WorkspaceState {
    if (n === this.n) return this.state
    if (n < this.n || this.n < 0) {
      this.state = applyEvents(
        emptyWorkspace(),
        this.rec.hello ? [this.rec.hello] : [],
      )
      this.n = 0
    }
    const batch = this.rec.events.slice(this.n, n)
    if (n >= this.rec.events.length && this.rec.end) batch.push(this.rec.end)
    this.state = applyEvents(this.state, batch)
    this.n = n
    return this.state
  }
}

export type MarkerKind = 'process' | 'threat' | 'file' | 'page' | 'action'

export interface Marker {
  t: number
  kind: MarkerKind
  label: string
}

const PAGE_TYPES = /text\/html|application\/xhtml/i

/** The scrubber's marks: process starts, threats, file drops, page loads and
 * analyst/automation actions; at most `limit` per kind, spread over the run. */
export function markersOf(rec: Recorded, limit = 200): Marker[] {
  const out: Record<MarkerKind, Marker[]> = {
    process: [],
    threat: [],
    file: [],
    page: [],
    action: [],
  }
  rec.events.forEach((e, i) => {
    const t = rec.times[i]
    if (!t) return
    const k = e.k
    if (k === 'proc')
      out.process.push({
        t,
        kind: 'process',
        label: `process ${String(e.name ?? '')} (${String(e.pid ?? '')})`,
      })
    else if (k === 'alert')
      out.threat.push({
        t,
        kind: 'threat',
        label: String(e.signature ?? 'alert'),
      })
    else if (k === 'file' && e.op !== 'delete')
      out.file.push({
        t,
        kind: 'file',
        label: `${String(e.op ?? 'file')} ${String(e.path ?? '')}`,
      })
    else if (k === 'action')
      out.action.push({
        t,
        kind: 'action',
        label: String(e.action ?? 'action'),
      })
    else if (
      (k === 'http' || k === 'http_response') &&
      PAGE_TYPES.test(String(e.content_type ?? ''))
    )
      out.page.push({ t, kind: 'page', label: String(e.url ?? 'page') })
  })
  const thin = (list: Marker[]) =>
    list.length <= limit
      ? list
      : list.filter((_, i) => i % Math.ceil(list.length / limit) === 0)
  return [
    ...thin(out.process),
    ...thin(out.threat),
    ...thin(out.file),
    ...thin(out.page),
    ...thin(out.action),
  ]
}
