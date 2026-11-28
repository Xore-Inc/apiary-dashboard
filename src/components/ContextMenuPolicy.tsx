import { useEffect } from 'react'

/** Text entry keeps the browser's own menu (spelling, paste, cut, copy):
 * the one place a right-click is not the dashboard's. */
const TEXT_ENTRY =
  'textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=range]):not([type=color]):not([type=file]):not([type=image]):not([type=hidden]), [contenteditable]:not([contenteditable="false"])'

/** The dashboard never shows the browser's context menu. An element with
 * actions opens its own menu at the cursor: the Astryx ContextMenu around it
 * handles the event first (React's listener runs before this one), and its
 * keyboard route (the menu key, Shift+F10) keeps working. Everywhere else a
 * right-click does nothing. */
export function ContextMenuPolicy() {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(TEXT_ENTRY))
        return
      event.preventDefault()
    }
    document.addEventListener('contextmenu', onContextMenu)
    return () => document.removeEventListener('contextmenu', onContextMenu)
  }, [])
  return null
}
