// The dashboard's theme, "Verbatim" (Xore-Inc/APIARY#5108), and its
// high-contrast version. Light or dark is the theme's mode; high contrast is
// its own theme. Both stylesheets are in the page, so switching only changes
// the theme identity on the root; the server renders the chosen one, so the
// first paint is already right.
//
// Each version is its own chunk and only the shown one is loaded (dash#578).
// The server loads it before it renders the page, and the browser before it
// hydrates (src/client.tsx reads the name the server rendered). A switch
// keeps the current one on screen until the next has loaded.
import { use, useState, useSyncExternalStore } from 'react'
import type { DefinedTheme } from '@astryxdesign/core/theme'

type Load = () => Promise<DefinedTheme>

const LOADERS: Record<string, Load> = {
  verbatim: () =>
    import('./apiary/verbatim/verbatim').then((m) => m.verbatimTheme),
  'verbatim-hc': () =>
    import('./apiary/verbatim-hc/verbatim-hc').then((m) => m.verbatimHcTheme),
}

/** Every theme name the dashboard can show. */
export const THEME_NAMES = Object.keys(LOADERS)

/** The theme's name for the contrast preference. There is one look: what a
 * reader once chose as a palette (APIARY's nine, Astryx's own themes, the old
 * dashboard's 'default') no longer picks a theme. */
export const themeName = (highContrast = false): string =>
  highContrast ? 'verbatim-hc' : 'verbatim'

const loaded = new Map<string, DefinedTheme>()
const loading = new Map<string, Promise<DefinedTheme>>()
const listeners = new Set<() => void>()
let loads = 0

/** The theme by name, loaded once; an unknown name (a page rendered by an
 * earlier build named one of the old themes) is the theme. */
export function loadTheme(name: string): Promise<DefinedTheme> {
  const key = Object.hasOwn(LOADERS, name) ? name : 'verbatim'
  let pending = loading.get(key)
  if (!pending) {
    pending = LOADERS[key]().then(
      (theme) => {
        loaded.set(key, theme)
        loads++
        for (const listener of listeners) listener()
        return theme
      },
      (error: unknown) => {
        // A failed chunk load (a deploy replaced it) is tried again next time.
        loading.delete(key)
        throw error
      },
    )
    loading.set(key, pending)
  }
  return pending
}

/** The theme by name if it has loaded. */
export function loadedTheme(name: string): DefinedTheme | undefined {
  return loaded.get(name)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const loadCount = () => loads

/** The theme for the contrast preference. The first render waits for it (the
 * server before it renders, the browser before it hydrates); after that a
 * change shows the current theme until the new one has loaded. */
export function useAppTheme(highContrast = false): DefinedTheme {
  useSyncExternalStore(subscribe, loadCount, loadCount)
  const name = themeName(highContrast)
  const ready = loaded.get(name)
  const [shown, setShown] = useState(ready)
  if (ready) {
    if (ready !== shown) setShown(ready)
    return ready
  }
  const pending = loadTheme(name)
  return shown ?? use(pending)
}
