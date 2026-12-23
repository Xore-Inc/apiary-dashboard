import { useMemo } from 'react'
import { pixel } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { useMediaQuery } from '@astryxdesign/core/hooks'

/** A column that takes more room at a desk than on a phone.
 *
 * A table's columns have fixed widths (the table's layout is fixed, so a
 * column cannot size itself to its content). A width that suits a phone,
 * where every pixel taken pushes the next column out of sight, cuts a date,
 * a count or an address at a desk, where the row has room to spare. Such a
 * column names both: `width` for a phone, `deskWidth` (px) from there up,
 * wide enough for the longest value of its kind. The room comes out of the
 * row's flexible column, which holds free text and gives way. */
export type RoomyColumn<T extends Record<string, unknown>> = TableColumn<T> & {
  deskWidth?: number
}

/** The columns as the table takes them, each at the width for this screen.
 * The server and the first paint use the desk widths; a phone swaps to its
 * own after hydration. */
export function useDeskWidths<T extends Record<string, unknown>>(
  columns: RoomyColumn<T>[],
): TableColumn<T>[] {
  const phone = useMediaQuery('(max-width: 639px)')
  return useMemo(
    () =>
      columns.map(({ deskWidth, ...column }) =>
        deskWidth === undefined || phone
          ? column
          : { ...column, width: pixel(deskWidth) },
      ),
    [columns, phone],
  )
}
