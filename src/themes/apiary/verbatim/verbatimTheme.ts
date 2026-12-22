// APIARY's theme, direction "Verbatim" (Xore-Inc/APIARY#5108): two voices.
// What a visitor sent stands on the tape, word for word; what APIARY reads
// into it stands beside it on paper. Light and dark are in the one theme;
// verbatim-hc is its high-contrast version. Values: ../roles.ts.
import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'
import {
  components,
  localTokens,
  motion,
  radius,
  syntax,
  tokens,
  typography,
} from '../verbatimShared'
import { verbatimIconRegistry } from './icons'

export const verbatimTheme = defineTheme({
  name: 'verbatim',
  extends: neutralTheme,
  typography,
  radius,
  motion,
  syntax,
  tokens,
  localTokens,
  components,
  icons: verbatimIconRegistry,
})
