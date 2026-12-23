import { beforeAll, describe, expect, it } from 'vitest'
import { resolveThemeTokens } from '@astryxdesign/core/theme/tokens'
import type { DefinedTheme } from '@astryxdesign/core/theme'
import { THEME_NAMES, loadTheme, loadedTheme, themeName } from './appTheme'
import { verbatimTheme } from './apiary/verbatim/verbatim'
import { verbatimHcTheme } from './apiary/verbatim-hc/verbatim-hc'

// The page loads one version of the theme; these checks read both.
beforeAll(() => Promise.all(THEME_NAMES.map(loadTheme)))
const appTheme = (highContrast = false) =>
  loadedTheme(themeName(highContrast)) as DefinedTheme

/** Every theme ID a dashboard build ever offered, stored or rendered
 * (Settings > Appearance > Palette, and the theme name the root carried for
 * it): APIARY's nine palettes and their high-contrast twins, Astryx's own
 * themes, and the old dashboard's 'default'. */
const OLD_THEME_IDS = [
  ...[
    'claude',
    'slate',
    'sage',
    'lavender',
    'lime',
    'amber',
    'ocean',
    'rose',
    'neon',
  ].flatMap((p) => [p, `neutral-${p}`, `neutral-${p}-hc`]),
  'neutral',
  'butter',
  'chocolate',
  'gothic',
  'matcha',
  'stone',
  'y2k',
  'default',
]

describe('appTheme', () => {
  it('is one look, with a high-contrast version', () => {
    expect(THEME_NAMES).toEqual(['verbatim', 'verbatim-hc'])
    expect(themeName()).toBe('verbatim')
    expect(themeName(true)).toBe('verbatim-hc')
    expect(appTheme()).toBe(verbatimTheme)
    expect(appTheme(true)).toBe(verbatimHcTheme)
    for (const name of THEME_NAMES) expect(loadedTheme(name)?.name).toBe(name)
  })

  it('loads the look for the name of every old theme', async () => {
    // A page an earlier build rendered still names its theme on the root
    // (src/client.tsx loads the name it finds there before it hydrates).
    for (const id of OLD_THEME_IDS)
      expect(await loadTheme(id), id).toBe(verbatimTheme)
    // And nothing was loaded under the old name.
    for (const id of OLD_THEME_IDS) expect(loadedTheme(id), id).toBeUndefined()
  })

  it('strengthens secondary text and borders in high contrast', () => {
    for (const mode of ['light', 'dark'] as const) {
      const standard = resolveThemeTokens(appTheme(), { mode })
      const high = resolveThemeTokens(appTheme(true), { mode })
      expect(high['--color-text-secondary']).not.toBe(
        standard['--color-text-secondary'],
      )
      expect(high['--color-border']).not.toBe(standard['--color-border'])
    }
  })
})
