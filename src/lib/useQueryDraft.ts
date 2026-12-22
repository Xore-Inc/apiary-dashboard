import { useState } from 'react'

/** The text of a search box whose applied value lives in the address. Typing
 * edits the draft; a navigation that changes the applied query (a link, Back,
 * Forward) replaces it (#687, #701). Adjusted during render, so the old text
 * never paints over the new results. */
export function useQueryDraft(applied: string | undefined) {
  const [draft, setDraft] = useState(applied ?? '')
  const [seen, setSeen] = useState(applied)
  if (applied !== seen) {
    setSeen(applied)
    // Our own settled typing comes back as the applied query: keep the
    // text as typed (trailing space and all).
    if ((applied ?? '') !== draft.trim()) setDraft(applied ?? '')
  }
  return [draft, setDraft] as const
}
