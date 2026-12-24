import { useMemo } from 'react'
import { pixel } from '@astryxdesign/core/Table'
import type { TableColumn, TablePlugin } from '@astryxdesign/core/Table'
import { useMediaQuery } from '@astryxdesign/core/hooks'

/** A column that takes more room at a desk than on a phone.
 *
 * A table's columns have fixed widths (the table's layout is fixed, so a
 * column cannot size itself to its content). A width that suits a phone,
 * where every pixel taken pushes the next column out of sight, cuts a date,
 * a count or an address at a desk, where the row has room to spare. Such a
 * column names both: `width` for a phone, `deskWidth` (px) from there up,
 * wide enough for the longest value of its kind. The room comes out of the
 * row's flexible column, which holds free text and gives way.
 *
 * Such a column holds values that name something (an address, a count, a
 * date), so it is never cut either: what is longer than its width wraps onto
 * a second line (`wholeValues`, dash#830/#834). */
export type RoomyColumn<T extends Record<string, unknown>> = TableColumn<T> & {
  deskWidth?: number
}

type ValueColumn<T extends Record<string, unknown>> = TableColumn<T> & {
  whole?: true
}

/** The plugin every table with such columns takes: their cells wrap where the
 * table would cut them. It breaks inside a value only when the value alone is
 * wider than the column (an IPv6 address); a date breaks at its spaces. */
const WHOLE_PLUGIN: TablePlugin<Record<string, unknown>> = {
  transformBodyCell: (props, column) =>
    (column as ValueColumn<Record<string, unknown>>).whole
      ? {
          ...props,
          htmlProps: {
            ...props.htmlProps,
            className: 'whitespace-normal wrap-anywhere',
          },
        }
      : props,
}

export const wholeValues = <
  T extends Record<string, unknown>,
>(): TablePlugin<T> => WHOLE_PLUGIN as unknown as TablePlugin<T>

/** The columns as the table takes them, each at the width for this screen.
 * The server and the first paint use the desk widths; a phone swaps to its
 * own after hydration. The table takes `wholeValues()` beside them. */
export function useDeskWidths<T extends Record<string, unknown>>(
  columns: RoomyColumn<T>[],
): TableColumn<T>[] {
  const phone = useMediaQuery('(max-width: 639px)')
  return useMemo(
    () =>
      columns.map(({ deskWidth, ...column }) =>
        deskWidth === undefined
          ? column
          : {
              // Without its own renderer the table would cut the value with
              // an ellipsis of its own, inside the cell.
              renderCell: (row: T) => String(row[column.key] ?? ''),
              ...column,
              whole: true,
              ...(phone ? {} : { width: pixel(deskWidth) }),
            },
      ),
    [columns, phone],
  )
}
