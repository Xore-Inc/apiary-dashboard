// A part of the page shown in a mode of its own, whatever the page's mode is:
// the light and the dark picture side by side in Settings, a report's pages
// in the mode the report is made in. It is the version of the theme that is
// on screen (standard or high contrast), so the picture is the real thing.
import type { ReactNode } from 'react'
import { Theme, useThemeName } from '@astryxdesign/core/theme'
import { loadedTheme } from '#/themes/appTheme'

export function InMode({
  mode,
  children,
}: {
  mode: 'light' | 'dark' | 'system'
  children: ReactNode
}) {
  // Outside a themed page (a component test) there is nothing to switch.
  const theme = loadedTheme(useThemeName() ?? '')
  return theme ? (
    <Theme theme={theme} mode={mode}>
      {children}
    </Theme>
  ) : (
    children
  )
}
