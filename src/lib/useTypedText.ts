// Text typed while a page loads (#785). A page is its own pending state
// (lib/pending.ts): when its loader answers, the router replaces the pending
// render with the page, a second copy of the same fields, and what was typed
// into the first copy was gone with it, the focus too. These hooks hand both
// to the copy that takes over. Nothing outlives the page: once no copy of a
// field is left, its text is forgotten.
import { useLayoutEffect, useRef, useState } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'

type Entry = {
  copies: number
  value: unknown
  /** The selection of the copy that went away with the focus in it. */
  focus?: [number | null, number | null]
}
const entries = new Map<string, Entry>()

/** The field's place: the same name on another page is another field. */
const keyOf = (name: string) =>
  typeof window === 'undefined' ? '' : `${window.location.pathname}\n${name}`

/** Registers one copy of `key`, until the returned function is called. */
function enter(key: string): () => void {
  const entry: Entry = entries.get(key) ?? { copies: 0, value: undefined }
  entries.set(key, entry)
  entry.copies += 1
  return () => {
    entry.copies -= 1
    // The next copy, if there is one, mounts in the same commit.
    setTimeout(() => {
      if (entry.copies === 0 && entries.get(key) === entry) entries.delete(key)
    })
  }
}

/** `useState`, handed over when a second copy of the page takes over. */
export function useHandedState<T>(
  name: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [key] = useState(() => keyOf(name))
  const [value, setValue] = useState<T>(() => {
    const kept = entries.get(key)
    return kept ? (kept.value as T) : initial
  })
  useLayoutEffect(() => {
    // Typed between this copy's render and its commit. First of the two: the
    // next one writes this copy's value down.
    const kept = entries.get(key)
    if (kept) setValue(kept.value as T)
    return enter(key)
  }, [key])
  useLayoutEffect(() => {
    const entry = entries.get(key)
    if (entry) entry.value = value
  }, [key, value])
  return [value, setValue]
}

/** The text of a field, its setter, and the ref the field must take. */
export function useTypedText(
  name: string,
  initial = '',
): [
  string,
  Dispatch<SetStateAction<string>>,
  RefObject<HTMLInputElement | null>,
] {
  const [value, setValue] = useHandedState(name, initial)
  const field = useHandedFocus(name)
  // What was typed into the server's HTML before React took it over is in the
  // field only. Any other mount finds the field as it was rendered.
  const [rendered] = useState(value)
  useLayoutEffect(() => {
    const typed = field.current?.value
    if (typed !== undefined && typed !== rendered) setValue(typed)
  }, [field, rendered, setValue])
  return [value, setValue, field]
}

/** Moves the focus and the caret to the copy of a field that takes over. */
export function useHandedFocus(name: string) {
  const ref = useRef<HTMLInputElement>(null)
  const [key] = useState(() => `${keyOf(name)}\nfocus`)
  useLayoutEffect(() => {
    const field = ref.current
    const before = entries.get(key)?.focus
    const leave = enter(key)
    const entry = entries.get(key)
    if (field && before && entry) {
      entry.focus = undefined
      const active = document.activeElement
      if (!active || active === document.body || !active.isConnected) {
        field.focus({ preventScroll: true })
        field.setSelectionRange(...before)
      }
    }
    return () => {
      // Still in the document: layout effects are undone before it is removed.
      if (field && entry && document.activeElement === field)
        entry.focus = [field.selectionStart, field.selectionEnd]
      leave()
    }
  }, [key])
  return ref
}
