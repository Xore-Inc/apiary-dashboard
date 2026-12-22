// Pinned entities (epic #25). A per-viewer convenience kept in browser
// storage until the backend has user preferences; every access is guarded so
// a blocked or private-mode store only costs the pins.

import { accountKey } from './accountStorage'

export type Pin = {
  href: string
  kind: string
  title: string
  pinnedAt: string
}

const KEY = () => accountKey('apiary.watchlist')
const listeners = new Set<() => void>()
let cache: Pin[] | undefined

/** A stored pin, and one that leads to a page of this dashboard. */
function isPin(entry: unknown): entry is Pin {
  const pin = entry as Pin | null
  return (
    typeof pin?.href === 'string' &&
    /^\/(?![/\\])/.test(pin.href) &&
    [pin.kind, pin.title, pin.pinnedAt].every((v) => typeof v === 'string')
  )
}

function read(): Pin[] {
  if (cache) return cache
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY()) ?? '[]')
    cache = Array.isArray(stored) ? stored.filter(isPin) : []
  } catch {
    cache = []
  }
  return cache
}

function write(pins: Pin[]) {
  cache = pins
  try {
    localStorage.setItem(KEY(), JSON.stringify(pins))
  } catch {
    // Storage unavailable: the pin lasts until reload.
  }
  for (const listener of listeners) listener()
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

export const getPins = () => read()
const EMPTY: Pin[] = []
export const getServerPins = () => EMPTY

const without = (href: string) => read().filter((p) => p.href !== href)

export function togglePin(pin: Omit<Pin, 'pinnedAt'>) {
  const pins = read()
  write(
    pins.some((p) => p.href === pin.href)
      ? without(pin.href)
      : [{ ...pin, pinnedAt: new Date().toISOString() }, ...pins],
  )
}

export const unpin = (href: string) => write(without(href))
