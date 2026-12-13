// The pager of a list the backend pages by cursor (apiary-dashboard#579):
// the page before and after go by the cursors the backend gave with this
// page, so a new row arriving between two clicks never shifts a row onto
// the next page twice; another page number goes by number. Renders nothing
// when there is one page.
import { Pagination } from '@astryxdesign/core/Pagination'
import { HStack } from '@astryxdesign/core/Stack'

/** Where the operator moves: a page number, and the cursor that reads it
 * when it is the page before or after this one. */
export type PageMove = { page: number; cursor?: string }

export type CursorPaged = {
  page: number
  size: number
  total: number
  next: string | null
  prev: string | null
}

export function CursorPager({
  paged,
  onMove,
}: {
  paged: CursorPaged | undefined
  onMove: (move: PageMove) => void
}) {
  if (!paged || paged.total <= paged.size) return null
  const move = (page: number) => {
    if (page === paged.page + 1 && paged.next)
      return onMove({ page, cursor: paged.next })
    if (page === paged.page - 1 && paged.prev)
      return onMove({ page, cursor: paged.prev })
    onMove({ page })
  }
  return (
    <HStack hAlign="end">
      <Pagination
        page={paged.page}
        onChange={move}
        totalItems={paged.total}
        pageSize={paged.size}
        variant="count"
      />
    </HStack>
  )
}
