// @vitest-environment jsdom
// One look (#820): whatever theme a reader once chose, the page they get is
// the look in their own mode, and in its high-contrast version when they had
// asked for more contrast. The stored name picks nothing.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { Theme } from '@astryxdesign/core/theme'
import { DEFAULT_PREFERENCES_WIRE, preferences } from '#/data/adapters/settings'
import { loadTheme, themeName } from './appTheme'

/** Every theme a build of the dashboard offered or stored. */
const EARLIER = [
  'claude',
  'slate',
  'sage',
  'lavender',
  'lime',
  'amber',
  'ocean',
  'rose',
  'neon',
  'neutral',
  'butter',
  'chocolate',
  'gothic',
  'matcha',
  'stone',
  'y2k',
  'default',
]

afterEach(cleanup)

describe('a stored choice of an earlier theme', () => {
  it('renders the look in the reader’s own mode and contrast', async () => {
    for (const palette of EARLIER)
      for (const mode of ['light', 'dark', 'system'] as const)
        for (const high_contrast of [false, true]) {
          const prefs = preferences({
            ...DEFAULT_PREFERENCES_WIRE,
            palette,
            theme: mode,
            high_contrast,
          })
          const theme = await loadTheme(themeName(prefs.highContrast))
          const { container } = render(
            <Theme theme={theme} mode={prefs.theme}>
              <p>page</p>
            </Theme>,
          )
          const root = container.querySelector('[data-astryx-theme]')
          const where = `${palette}, ${mode}, contrast ${high_contrast}`
          expect(root?.getAttribute('data-astryx-theme'), where).toBe(
            high_contrast ? 'verbatim-hc' : 'verbatim',
          )
          // The system's mode sets none: the page follows the device.
          expect(root?.getAttribute('data-theme'), where).toBe(
            mode === 'system' ? null : mode,
          )
          cleanup()
        }
  })
})
