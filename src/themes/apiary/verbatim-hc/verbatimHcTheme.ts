// The high-contrast version of Verbatim: stronger text, rules and status
// colours on a whiter paper and a blacker tape. Values: ../roles.ts.
import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'
import {
  componentsHc,
  localTokensHc,
  motion,
  radius,
  syntaxHc,
  tokensHc,
  typography,
} from '../verbatimShared'
import { verbatimHcIconRegistry } from './icons'

export const verbatimHcTheme = defineTheme({
  name: 'verbatim-hc',
  extends: neutralTheme,
  typography,
  radius,
  motion,
  syntax: syntaxHc,
  tokens: tokensHc,
  localTokens: localTokensHc,
  components: componentsHc,
  icons: verbatimHcIconRegistry,
})
