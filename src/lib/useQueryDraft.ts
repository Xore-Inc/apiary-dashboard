import { useLayoutEffect } from 'react'
import { useHandedValue, useTypedText } from '#/lib/useTypedText'

/** The text of a search box whose applied value lives in the address. Typing
 * edits the draft; a navigation from elsewhere (a link, Back, Forward) that
 * changes the applied query replaces it (#687, #701). Adjusted before paint, so
 * the old text never shows over the new results, and against what all copies
 * of the page share: a copy the router shows again knows only old queries.
 *
 * The box reports each query it sends with `onSubmit`. The address changes
 * only once that query's results have loaded, and by then the operator may
 * have typed on: a query the box sent itself never replaces the text (#780).
 *
 * The box takes the returned ref: what was typed while the page loaded, and
 * the focus, go on in the loaded page (#785). */
export function useQueryDraft(applied: string | undefined) {
  const [draft, setDraft, ref] = useTypedText('query', applied)
  const seen = useHandedValue('query seen', applied)
  const sent = useHandedValue<string | undefined>('query sent', undefined)
  useLayoutEffect(() => {
    if (applied === seen.get()) return
    const isOwn = (applied ?? '') === sent.get()
    seen.set(applied)
    sent.set(undefined)
    if (!isOwn) setDraft(applied ?? '')
  }, [applied, seen, sent, setDraft])
  const onSubmit = (query: string | undefined) => sent.set(query ?? '')
  return [draft, setDraft, onSubmit, ref] as const
}
