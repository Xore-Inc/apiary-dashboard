// Saved investigations of the event explorer (#575): its filters and its
// window under a name, to open again. Kept per account in this browser, like
// the watchlist (accountStorage.ts). An entry holds what the address held,
// never an event. A preset window is rolling (the last hour, whenever it is
// opened); a span is fixed (the same two UTC instants every time).
import type { EventFilters } from '#/data/types'
import { accountKey } from './accountStorage'
import { FILTER_KEYS, eventFilters } from './eventFilters'
import { customSpan, isRange, spanOf } from './range'
import type { RangeId } from './range'

export type Investigation = {
  version: 1
  id: string
  title: string
  /** As saved; read them through `opened`, which checks them again. */
  filters: Record<string, unknown>
  range: RangeId
  savedAt: string
}

export const TITLE_MAX = 80
const KEY = () => accountKey('apiary.investigations')
const listeners = new Set<() => void>()
const EMPTY: Investigation[] = []
let cache: Investigation[] | undefined

function isInvestigation(entry: unknown): entry is Investigation {
  const it = entry as Investigation | null
  return (
    it?.version === 1 &&
    [it.id, it.title, it.savedAt].every((v) => typeof v === 'string') &&
    isRange(it.range) &&
    typeof it.filters === 'object' &&
    (it.filters as unknown) !== null
  )
}

function read(): Investigation[] {
  if (cache) return cache
  const list: Investigation[] = []
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY()) ?? '[]')
    if (Array.isArray(stored))
      for (const entry of stored) if (isInvestigation(entry)) list.push(entry)
  } catch {
    // Blocked or damaged storage: nothing saved.
  }
  cache = list
  return list
}

/** False when the browser refused: the change then lasts until a reload. */
function write(list: Investigation[]): boolean {
  cache = list
  let kept = true
  try {
    localStorage.setItem(KEY(), JSON.stringify(list))
  } catch {
    kept = false
  }
  for (const listener of listeners) listener()
  return kept
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY()) return
    cache = undefined
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export const getInvestigations = () => read()
export const getServerInvestigations = () => EMPTY

/** The filters that are set, and only those the explorer knows. */
function setFilters(search: Record<string, unknown>): Record<string, unknown> {
  const known = eventFilters(search) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of FILTER_KEYS)
    if (known[key] !== undefined) out[key] = known[key]
  return out
}

export function saveInvestigation(
  title: string,
  search: Record<string, unknown>,
  range: RangeId,
): boolean {
  const entry: Investigation = {
    version: 1,
    id: crypto.randomUUID(),
    title: title.trim().slice(0, TITLE_MAX),
    filters: setFilters(search),
    range,
    savedAt: new Date().toISOString(),
  }
  return write([entry, ...read()])
}

export const renameInvestigation = (id: string, title: string) =>
  write(
    read().map((it) =>
      it.id === id ? { ...it, title: title.trim().slice(0, TITLE_MAX) } : it,
    ),
  )

export function deleteInvestigation(id: string) {
  const rest: Investigation[] = []
  for (const it of read()) if (it.id !== id) rest.push(it)
  write(rest)
}

/** What a saved entry opens, and the saved filters that no longer exist: the
 * view is wider without them, so the list says so instead of opening it as if
 * it were the same. */
export function opened(it: Investigation): {
  filters: EventFilters
  dropped: string[]
} {
  const filters = setFilters(it.filters)
  const dropped: string[] = []
  for (const key of Object.keys(it.filters))
    if (filters[key] === undefined) dropped.push(key)
  return { filters, dropped }
}

const HOUR = 3_600_000
const SPAN_MS: Partial<Record<RangeId, number>> = {
  '1h': HOUR,
  '6h': 6 * HOUR,
  '24h': 24 * HOUR,
  '7d': 7 * 24 * HOUR,
  '30d': 30 * 24 * HOUR,
}

/** The window of a view as two fixed instants, in whole minutes that hold all
 * of it. All time has no start, so it has no fixed form. */
export function fixedRange(range: RangeId, now: Date): RangeId | undefined {
  if (customSpan(range)) return range
  const length = SPAN_MS[range]
  return length === undefined
    ? undefined
    : spanOf(new Date(now.getTime() - length), new Date(now.getTime() + 59_999))
}

/** The saved entry this view is, if any. */
export function savedAs(
  list: Investigation[],
  search: Record<string, unknown>,
  range: RangeId,
): Investigation | undefined {
  const now = JSON.stringify(setFilters(search))
  return list.find(
    (it) =>
      it.range === range && JSON.stringify(setFilters(it.filters)) === now,
  )
}
