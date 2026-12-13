// Astryx's own themes, whole, for what shows them all at once (the settings
// dialog's swatches, which load with the dialog). The page's theme comes
// from appTheme.ts, which loads only the one it shows.
import type { DefinedTheme } from '@astryxdesign/core/theme'
import type { AstryxTheme } from '#/data/types'
import neutralTheme from './neutral/members/neutral.js'
import { butterTheme } from './astryx/butter/butter'
import { chocolateTheme } from './astryx/chocolate/chocolate'
import { gothicTheme } from './astryx/gothic/gothic'
import { matchaTheme } from './astryx/matcha/matcha'
import { stoneTheme } from './astryx/stone/stone'
import { y2kTheme } from './astryx/y2k/y2k'

export const ASTRYX_THEMES: Record<AstryxTheme, DefinedTheme> = {
  neutral: neutralTheme,
  butter: butterTheme,
  chocolate: chocolateTheme,
  gothic: gothicTheme,
  matcha: matchaTheme,
  stone: stoneTheme,
  y2k: y2kTheme,
}
