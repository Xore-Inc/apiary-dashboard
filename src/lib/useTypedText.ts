// Text typed while a page loads (#785). A page is its own pending state
// (lib/pending.ts): on a full load the server's HTML, one or two pending
// renders and at last the page follow one another within a second or two, each
// a new copy of the same fields. What was typed into one copy was gone with
// it, the focus too. These hooks hand both to the copy that takes over.
// Nothing outlives the page: once no copy of a field is left, its text is
// forgotten.
//
// What makes it less simple than it sounds, each seen on the live dashboard:
// - The router hides a copy before it drops it, and may show it once more.
// - A page may draw a field twice (PageFrame's toolbar has a hidden twin for
//   the other width), and a copy may get its field later than it mounts.
// - React may render the page anew instead of hydrating the server's HTML.
//   Then no hook ever had the field that was typed into (see `Stray`), and it
//   may lose the focus before this code is loaded (see lib/leftField.ts).
// - A copy that is about to be replaced takes keys, but React may no longer
//   call its onChange.
import { useCallback, useLayoutEffect, useState } from 'react'
import type { Dispatch, RefCallback, SetStateAction } from 'react'
import { leftField } from '#/lib/leftField'

type Caret = [number | null, number | null]
type Focus = { from: HTMLInputElement; caret: Caret }
type Entry = {
  copies: number
  value: unknown
  /** The field that had the focus when its copy went away, and its caret. */
  focus?: Focus
}
const entries = new Map<string, Entry>()

/** The field's place: the same name on another page is another field. */
const keyOf = (name: string) =>
  typeof window === 'undefined' ? '' : `${window.location.pathname}\n${name}`

/** A copy that is there, or takes over, registers in the same commit. */
const forgetUnused = (key: string, entry: Entry) =>
  setTimeout(() => {
    if (entry.copies === 0 && entries.get(key) === entry) entries.delete(key)
  })

function entryOf(key: string, value?: unknown): Entry {
  const known = entries.get(key)
  if (known) return known
  const entry: Entry = { copies: 0, value }
  entries.set(key, entry)
  forgetUnused(key, entry)
  return entry
}

/** Registers one copy of `key`, until the returned function is called. */
function enter(key: string, value?: unknown): () => void {
  const entry = entryOf(key, value)
  entry.copies += 1
  return () => {
    entry.copies -= 1
    forgetUnused(key, entry)
  }
}

/** `useState`, handed over when a second copy of the page takes over. */
export function useHandedState<T>(
  name: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [key] = useState(() => keyOf(name))
  const [first] = useState<T>(() => {
    const kept = entries.get(key)
    return kept ? (kept.value as T) : initial
  })
  const [value, setValue] = useState<T>(first)
  useLayoutEffect(() => {
    const leave = enter(key, first)
    // Changed since this copy rendered, or while it was hidden.
    setValue(() => entryOf(key).value as T)
    return leave
  }, [key, first])
  // Written down at once: a copy on its way out may never render the change.
  const set = useCallback(
    (next: SetStateAction<T>) => {
      const entry = entryOf(key, first)
      entry.value =
        typeof next === 'function'
          ? (next as (before: T) => T)(entry.value as T)
          : next
      setValue(() => entry.value as T)
    },
    [key, first],
  )
  return [value, set]
}

/** A value beside a handed state that is never drawn: every copy reads and
 * writes the same one. For effects and handlers, not for render. */
export function useHandedValue<T>(name: string, initial: T) {
  const [shared] = useState(() => {
    const key = keyOf(name)
    return {
      enter: () => enter(key, initial),
      get: () => entryOf(key, initial).value as T,
      set: (value: T) => {
        entryOf(key, initial).value = value
      },
    }
  })
  useLayoutEffect(() => shared.enter(), [shared])
  return shared
}

const caretOf = (field: HTMLInputElement): Caret => [
  field.selectionStart,
  field.selectionEnd,
]
const labelOf = (field: HTMLInputElement) =>
  field.getAttribute('aria-label') ?? field.labels?.[0]?.textContent

/** Every field a hook has had: what is left is the server's own HTML. */
const known = new WeakSet<HTMLInputElement>()

/** A field of the server's HTML that no hook ever had. It is found while it is
 * in the document, by its label, and read once a copy has its own field, so
 * what is typed in between counts too. */
type Stray = { field: HTMLInputElement; label: string | null | undefined }

function strays(): Stray[] {
  if (typeof document === 'undefined') return []
  const found: Stray[] = []
  for (const field of document.querySelectorAll('input')) {
    if (known.has(field)) continue
    if (field === document.activeElement) leftField.current = field
    found.push({ field, label: labelOf(field) })
  }
  return found
}

/** Moves the focus to `field` if the one that had it is gone or hidden. False
 * if `field` can't take it and the next one should try. */
function takeFocus(
  field: HTMLInputElement,
  before: Focus,
  text: unknown,
): boolean {
  const active = document.activeElement
  // The old field may still have it: hiding takes it away a moment later.
  if (active && active !== document.body && active !== before.from) return true
  field.focus({ preventScroll: true })
  // A hidden twin takes no focus.
  if (document.activeElement !== field) return false
  // The caret belongs to the latest text, which may still be a render away.
  if (typeof text === 'string') field.value = text
  field.setSelectionRange(...before.caret)
  return true
}

/** The text of a field, its setter, and the ref the field must take. */
export function useTypedText(
  name: string,
  initial = '',
): [string, Dispatch<SetStateAction<string>>, RefCallback<HTMLInputElement>] {
  const [value, setValue] = useHandedState(name, initial)
  const [own] = useState(() => {
    const key = keyOf(name)
    const left = entries.has(key) ? [] : strays()
    const seen = new Set<HTMLInputElement>()
    /** The field's first moment in this copy: it takes over what there is. */
    const adopt = (field: HTMLInputElement) => {
      const stray = left.find(({ label }) => label === labelOf(field))?.field
      // Typed before React took the page over: only the element has the text.
      const from = stray ?? field
      if (from.value !== from.defaultValue) setValue(from.value)
      if (stray && stray !== field && stray === leftField.current) {
        const before = { from: stray, caret: caretOf(stray) }
        if (takeFocus(field, before, stray.value)) leftField.current = undefined
      }
    }
    return {
      focusKey: `${key}\nfocus`,
      ref: (field: HTMLInputElement | null) => {
        if (!field) return
        known.add(field)
        if (!seen.has(field)) {
          seen.add(field)
          adopt(field)
          // React runs no onChange in a copy it is about to replace.
          field.addEventListener('input', () => {
            entryOf(key).value = field.value
          })
        }
        // Also when a hidden copy is shown again.
        const handed = entries.get(`${key}\nfocus`)
        if (
          handed?.focus &&
          takeFocus(field, handed.focus, entries.get(key)?.value)
        )
          handed.focus = undefined
      },
      active: () => [...seen].find((f) => f === document.activeElement),
    }
  })
  useLayoutEffect(() => {
    const leave = enter(own.focusKey)
    const entry = entries.get(own.focusKey)
    return () => {
      // Layout effects are undone before the copy is hidden or removed.
      const from = own.active()
      if (from && entry) entry.focus = { from, caret: caretOf(from) }
      leave()
    }
  }, [own])
  return [value, setValue, own.ref]
}
