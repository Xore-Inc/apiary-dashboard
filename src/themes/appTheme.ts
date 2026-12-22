// The Astryx theme for the operator's appearance preferences: a member of the
// neutral theme family per APIARY palette (a whole theme, not only an accent),
// each with a high-contrast twin, or one of Astryx's own themes.
// The family stylesheet holds every member, so switching only changes the
// theme identity on the root; the server renders the chosen one, so the
// first paint is already right.
//
// Each theme is its own chunk and only the shown one is loaded (dash#578):
// the family module alone was 470 KB of the entry chunk. The server loads it
// before it renders the page, and the browser before it hydrates
// (src/client.tsx reads the name the server rendered). A switch keeps the
// current theme on screen until the next one has loaded.
import { use, useState, useSyncExternalStore } from 'react'
import type { DefinedTheme } from '@astryxdesign/core/theme'
import type { AstryxTheme, Palette } from '#/data/types'

type Load = () => Promise<DefinedTheme>
const member =
  (load: () => Promise<{ default: DefinedTheme }>): Load =>
  () =>
    load().then((m) => m.default)

/** Astryx's own themes, as `astryx theme add` scaffolds them: their own
 * typography, shape and icons, and no high-contrast twin. Astryx's neutral
 * is the neutral family's base member. */
const ASTRYX: Record<AstryxTheme, Load> = {
  neutral: member(() => import('./neutral/members/neutral.js')),
  butter: () => import('./astryx/butter/butter').then((m) => m.butterTheme),
  chocolate: () =>
    import('./astryx/chocolate/chocolate').then((m) => m.chocolateTheme),
  gothic: () => import('./astryx/gothic/gothic').then((m) => m.gothicTheme),
  matcha: () => import('./astryx/matcha/matcha').then((m) => m.matchaTheme),
  stone: () => import('./astryx/stone/stone').then((m) => m.stoneTheme),
  y2k: () => import('./astryx/y2k/y2k').then((m) => m.y2kTheme),
}

/** APIARY's palettes: the neutral family's members, by theme name. */
const FAMILY: Record<string, Load> = {
  // Claude is the default, as in APIARY: warm charcoal and ivory, copper.
  'neutral-claude': member(() => import('./neutral/members/neutral-claude.js')),
  'neutral-claude-hc': member(
    () => import('./neutral/members/neutral-claude-hc.js'),
  ),
  'neutral-slate': member(() => import('./neutral/members/neutral-slate.js')),
  'neutral-slate-hc': member(
    () => import('./neutral/members/neutral-slate-hc.js'),
  ),
  'neutral-sage': member(() => import('./neutral/members/neutral-sage.js')),
  'neutral-sage-hc': member(
    () => import('./neutral/members/neutral-sage-hc.js'),
  ),
  'neutral-amber': member(() => import('./neutral/members/neutral-amber.js')),
  'neutral-amber-hc': member(
    () => import('./neutral/members/neutral-amber-hc.js'),
  ),
  'neutral-lavender': member(
    () => import('./neutral/members/neutral-lavender.js'),
  ),
  'neutral-lavender-hc': member(
    () => import('./neutral/members/neutral-lavender-hc.js'),
  ),
  'neutral-lime': member(() => import('./neutral/members/neutral-lime.js')),
  'neutral-lime-hc': member(
    () => import('./neutral/members/neutral-lime-hc.js'),
  ),
  'neutral-neon': member(() => import('./neutral/members/neutral-neon.js')),
  'neutral-neon-hc': member(
    () => import('./neutral/members/neutral-neon-hc.js'),
  ),
  'neutral-ocean': member(() => import('./neutral/members/neutral-ocean.js')),
  'neutral-ocean-hc': member(
    () => import('./neutral/members/neutral-ocean-hc.js'),
  ),
  'neutral-rose': member(() => import('./neutral/members/neutral-rose.js')),
  'neutral-rose-hc': member(
    () => import('./neutral/members/neutral-rose-hc.js'),
  ),
}

/** The new look, "Verbatim" (Xore-Inc/APIARY#5108), and its high-contrast
 * version. A preview choice until every page is done; then it is the theme. */
const VERBATIM: Record<string, Load> = {
  verbatim: () =>
    import('./apiary/verbatim/verbatim').then((m) => m.verbatimTheme),
  'verbatim-hc': () =>
    import('./apiary/verbatim-hc/verbatim-hc').then((m) => m.verbatimHcTheme),
}

const LOADERS: Record<string, Load> = { ...ASTRYX, ...FAMILY, ...VERBATIM }

/** Every theme name the dashboard can show. */
export const THEME_NAMES = Object.keys(LOADERS)

/** The theme's name for a palette and contrast preference; no palette, or
 * one this build has no theme for, is the default. The wire keeps any
 * well-shaped name (preferences.rs `theme_name`), so a stored palette can be
 * one the page never offered — the old dashboard's 'default' is. */
export function themeName(
  palette: Palette | undefined,
  highContrast = false,
): string {
  if (palette === 'verbatim') return highContrast ? 'verbatim-hc' : 'verbatim'
  if (palette && Object.hasOwn(ASTRYX, palette)) return palette
  const name =
    palette && Object.hasOwn(FAMILY, `neutral-${palette}`)
      ? `neutral-${palette}`
      : 'neutral-claude'
  return highContrast ? `${name}-hc` : name
}

const loaded = new Map<string, DefinedTheme>()
const loading = new Map<string, Promise<DefinedTheme>>()
const listeners = new Set<() => void>()
let loads = 0

/** The theme by name, loaded once; an unknown name is the default. */
export function loadTheme(name: string): Promise<DefinedTheme> {
  const key = Object.hasOwn(LOADERS, name) ? name : 'neutral-claude'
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

/** The theme for the preferences. The first render waits for it (the server
 * before it renders, the browser before it hydrates); after that a change
 * shows the current theme until the new one has loaded. */
export function useAppTheme(
  palette: Palette | undefined,
  highContrast = false,
): DefinedTheme {
  useSyncExternalStore(subscribe, loadCount, loadCount)
  const name = themeName(palette, highContrast)
  const ready = loaded.get(name)
  const [shown, setShown] = useState(ready)
  if (ready) {
    if (ready !== shown) setShown(ready)
    return ready
  }
  const pending = loadTheme(name)
  return shown ?? use(pending)
}
