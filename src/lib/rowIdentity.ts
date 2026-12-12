// A refetched list page keeps the row objects that did not change (#578).
//
// Query's own structural sharing compares a list index by index, so a page
// whose newest rows arrived at the top (the events explorer's 3 s live
// refresh) had every row shifted and every row a new object; each row then
// rendered and committed again. Matched by id instead, an unchanged row stays
// the object the page already rendered, which the table's per-row memo
// skips: only the rows that arrived (or changed) render.
import { replaceEqualDeep } from '@tanstack/react-query'

type Row = { id: string }
type Page = { rows: Row[] }

const isPage = (value: unknown): value is Page =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as Page).rows) &&
  (value as { rows: unknown[] }).rows.every(
    (row) =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as { id?: unknown }).id === 'string',
  )

/** Structural sharing for a `{ rows: [{ id }] }` answer: each row is
 * shared with the cached row of the same id, the rest as Query does. */
export function shareRowsById(previous: unknown, next: unknown): unknown {
  if (!isPage(previous) || !isPage(next))
    return replaceEqualDeep(previous, next)
  const before = new Map(previous.rows.map((row) => [row.id, row]))
  const rows = next.rows.map((row) => {
    const cached = before.get(row.id)
    return cached === undefined ? row : replaceEqualDeep(cached, row)
  })
  // The page around the rows (total, cursor) shares as Query shares it; the
  // rows are not handed to it again, which would compare them by index.
  const { rows: _before, ...restBefore } = previous
  const { rows: _next, ...restNext } = next
  const rest = replaceEqualDeep(restBefore, restNext)
  const sameRows =
    rows.length === previous.rows.length &&
    rows.every((row, i) => row === previous.rows[i])
  return sameRows && rest === restBefore ? previous : { ...rest, rows }
}
