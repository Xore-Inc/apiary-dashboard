import { useHandedState, useTypedText } from '#/lib/useTypedText'

/** The text of a search box whose applied value lives in the address. Typing
 * edits the draft; a navigation from elsewhere (a link, Back, Forward) that
 * changes the applied query replaces it (#687, #701). Adjusted during render,
 * so the old text never paints over the new results.
 *
 * The box reports each query it sends with `onSubmit`. The address changes
 * only once that query's results have loaded, and by then the operator may
 * have typed on: a query the box sent itself never replaces the text (#780).
 *
 * The box takes the returned ref: what was typed while the page loaded, and
 * the focus, go on in the loaded page (#785). */
export function useQueryDraft(applied: string | undefined) {
  const [draft, setDraft, ref] = useTypedText('query', applied)
  const [seen, setSeen] = useHandedState('query seen', applied)
  const [sent, setSent] = useHandedState<string | undefined>(
    'query sent',
    undefined,
  )
  if (applied !== seen) {
    setSeen(applied)
    setSent(undefined)
    if ((applied ?? '') !== sent) setDraft(applied ?? '')
  }
  const onSubmit = (query: string | undefined) => setSent(query ?? '')
  return [draft, setDraft, onSubmit, ref] as const
}
