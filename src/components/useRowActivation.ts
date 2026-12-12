import { useLayoutEffect, useMemo, useRef } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { resolveContextActions } from '@astryxdesign/core/Table'
import type { TableContextAction, TablePlugin } from '@astryxdesign/core/Table'

type Config<T> = {
  /** `newTab` is true for ⌘/Ctrl-click and middle-click. */
  onActivate: (item: T, options: { newTab: boolean }) => void
  /** False when a link in the row carries the keyboard: the row is then not
   * a second tab stop. */
  focusable?: boolean
  /** The row's right-click menu: the same actions the row offers elsewhere
   * (open, open in a new tab, copy the link). Astryx opens one menu per row
   * at the cursor from the cells' actions. */
  menu?: (item: T) => TableContextAction[]
}

/** Table plugin: clicking (or Enter/Space on) a body row activates it.
 * ⌘/Ctrl-click and middle-click ask for a new tab. Clicks on links/buttons
 * inside a row keep their own behavior. The plugin is one object for the
 * table's life (`focusable` aside): Astryx re-renders every row when the
 * plugin changes, so `onActivate` and `menu` must read whatever they need
 * when called rather than close over a render's values. */
export function useRowActivation<T extends Record<string, unknown>>({
  onActivate,
  focusable = true,
  menu,
}: Config<T>): TablePlugin<T> {
  const latest = useRef({ onActivate, menu })
  useLayoutEffect(() => {
    latest.current = { onActivate, menu }
  })
  return useMemo(() => plugin(latest, focusable), [focusable])
}

function plugin<T extends Record<string, unknown>>(
  latest: { current: Pick<Config<T>, 'onActivate' | 'menu'> },
  focusable: boolean,
): TablePlugin<T> {
  const onActivate: Config<T>['onActivate'] = (item, options) =>
    latest.current.onActivate(item, options)
  return {
    // The first cell carries the row's menu; Astryx aggregates the cells'
    // actions into one menu for the whole row. As a function, Astryx builds
    // the items when the menu opens, not with every row (#578).
    transformBodyCell: (props, _column, item, columnIndex) =>
      latest.current.menu && columnIndex === 0
        ? {
            ...props,
            contextMenuActions: () => [
              ...resolveContextActions(props.contextMenuActions),
              ...(latest.current.menu?.(item) ?? []),
            ],
          }
        : props,
    transformBodyRow: (props, item) => {
      // Clicks on controls keep their own behavior, and so do clicks that only
      // reach the row through React's tree: a menu or dialog opened from a
      // cell renders in a portal, outside the row's DOM.
      const fromControl = (target: EventTarget, row: Element) =>
        !(target instanceof Node && row.contains(target)) ||
        (target instanceof Element &&
          target.closest(
            'a, button, input, select, textarea, [role="button"], [role="menuitem"]',
          ) !== null)
      return {
        ...props,
        htmlProps: {
          ...props.htmlProps,
          tabIndex: focusable ? 0 : undefined,
          style: {
            ...props.htmlProps.style,
            cursor: 'pointer',
          },
          onClick: (event: MouseEvent<HTMLTableRowElement>) => {
            props.htmlProps.onClick?.(event)
            if (!fromControl(event.target, event.currentTarget))
              onActivate(item, { newTab: event.metaKey || event.ctrlKey })
          },
          onAuxClick: (event: MouseEvent<HTMLTableRowElement>) => {
            props.htmlProps.onAuxClick?.(event)
            if (
              event.button === 1 &&
              !fromControl(event.target, event.currentTarget)
            )
              onActivate(item, { newTab: true })
          },
          onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
            props.htmlProps.onKeyDown?.(event)
            if (
              focusable &&
              (event.key === 'Enter' || event.key === ' ') &&
              event.target === event.currentTarget
            ) {
              event.preventDefault()
              onActivate(item, { newTab: false })
            }
          },
        },
      }
    },
  }
}
