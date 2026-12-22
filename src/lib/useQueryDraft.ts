import { useState } from 'react'

/** The text of a search box whose applied value lives in the address. Typing
 * edits the draft; a navigation from elsewhere (a link, Back, Forward) that
 * changes the applied query replaces it (#687, #701). Adjusted during render,
 * so the old text never paints over the new results.
 *
 * The box reports each query it sends with `onSubmit`. The address changes
 * only once that query's results have loaded, and by then the operator may
 * have typed on: a query the box sent itself never replaces the text (#780). */
export function useQueryDraft(applied: string | undefined) {
  const [draft, setDraft] = useState(applied ?? '')
  const [seen, setSeen] = useState(applied)
  const [sent, setSent] = useState<string>()
  if (applied !== seen) {
    setSeen(applied)
    setSent(undefined)
    if ((applied ?? '') !== sent) setDraft(applied ?? '')
  }
  const onSubmit = (query: string | undefined) => setSent(query ?? '')
  return [draft, setDraft, onSubmit] as const
}
