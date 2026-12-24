// The one source of APIARY's colours and type (Xore-Inc/APIARY#5108,
// direction "Verbatim"). Every value has a role, and everything else is made
// from the roles: the dashboard theme (verbatimShared.ts), and, through
// scripts/brand-tokens.ts, the files the front page, the docs and the PDF
// reports read.
//
// The idea in one sentence: what a visitor sent is shown word for word; what
// APIARY reads into it stands beside it. So there are two voices.
//
// - Paper is our voice: the page, its text, its rules. Sans-serif.
// - Tape is their voice: recorded bytes, set in a monospace on a dark ground.
// - The marker ties a quoted part of the tape to the sentence about it. It is
//   the only saturated colour that is not a status.
//
// A pair is [light, dark]. The tape is softened against the paper on purpose
// (long shifts): see the measured contrasts in DESIGN.md.

export type Pair = readonly [light: string, dark: string]

export const ROLES = {
  // Paper: our voice.
  paper: ['#f6f5f1', '#232327'],
  paperRaised: ['#fcfbf8', '#2a2a2f'],
  paperOver: ['#ffffff', '#313137'],
  paperSunk: ['#eceae4', '#1c1c1f'],
  ink: ['#17171a', '#ecebe6'],
  inkSoft: ['#55555b', '#a8a8a2'],
  inkFaint: ['#8b8b90', '#74747a'],
  rule: ['#d5d3cb', '#3b3b42'],
  ruleStrong: ['#17171a', '#ecebe6'],
  /** The edge of a field (and, in high contrast, of a second-rank button):
   * 3:1 or more on paper. */
  fieldRule: ['#8b8b90', '#74747a'],
  // Tape: their voice. Dark in both modes, never pure black.
  tape: ['#303036', '#111113'],
  tapeRaised: ['#3b3b42', '#1a1a1d'],
  tapeRule: ['#4b4b53', '#4a4a52'],
  tapeInk: ['#ecebe6', '#e4e3de'],
  tapeInkSoft: ['#b4b4ae', '#a3a39d'],
  // The marker.
  mark: ['#ffe600', '#ffe600'],
  onMark: ['#17171a', '#17171a'],
  // Soft ink is read on it too (the second line of a selected row): the
  // dark one is as light as that allows.
  markSoft: ['#fff3a0', '#423c00'],
  // Status. Always shown with a shape and a word as well.
  alarm: ['#b3211b', '#ff8a7d'],
  onAlarm: ['#ffffff', '#17171a'],
  alarmSoft: ['#f6dcd6', '#45201c'],
  caution: ['#7a5a00', '#e8c552'],
  onCaution: ['#ffffff', '#17171a'],
  cautionSoft: ['#f3e6bd', '#3d3312'],
  fine: ['#1d6a40', '#82cf9c'],
  onFine: ['#ffffff', '#17171a'],
  fineSoft: ['#d9ead9', '#1b3526'],
} as const satisfies Record<string, Pair>

/** What the high-contrast version replaces: stronger text, rules and status. */
export const ROLES_HC = {
  fieldRule: ['#000000', '#ffffff'],
  paper: ['#ffffff', '#151517'],
  ink: ['#000000', '#ffffff'],
  inkSoft: ['#2c2c30', '#dcdcd7'],
  inkFaint: ['#55555b', '#a8a8a2'],
  rule: ['#6c6c72', '#8f8f96'],
  tape: ['#1c1c20', '#000000'],
  tapeRule: ['#6c6c72', '#8f8f96'],
  tapeInk: ['#ffffff', '#ffffff'],
  tapeInkSoft: ['#d6d6d0', '#d0d0ca'],
  alarm: ['#8f120d', '#ffa69c'],
  caution: ['#5c4300', '#f2d46a'],
  fine: ['#11522f', '#9ddcb2'],
} as const satisfies Partial<Record<keyof typeof ROLES, Pair>>

/** Series colours for charts, in the fixed order the charts assign them
 * (blue, orange, teal, purple, pink): colour follows the protocol, never its
 * rank. Deeper than a screen default, closer to print. Each mode has its own
 * steps, checked on its own ground for lightness, chroma, separation under
 * colour-blindness and contrast (the dataviz palette validator: all pass on
 * paper and raised paper, light and dark). A chart of one series draws in
 * the first. */
export const SERIES = {
  blue: ['#1f5fbf', '#4f8ff0'],
  orange: ['#d4551f', '#e8783a'],
  teal: ['#008f86', '#25a89e'],
  purple: ['#7a3fb0', '#9a6ee0'],
  pink: ['#c2407f', '#e0609c'],
} as const satisfies Record<string, Pair>

export const TYPE = {
  /** Our voice. Schibsted Grotesk, SIL OFL 1.1. */
  sans: 'Schibsted Grotesk Variable',
  /** One character, the ellipsis, taken from the mono face (styles.css): it
   * stands before `sans` in the stack of our voice. */
  ellipsis: 'Verbatim Ellipsis',
  /** Their voice. Atkinson Hyperlegible Mono, SIL OFL 1.1: 0 and O, 1 and l
   * are told apart at a glance, which is what hashes and addresses need. */
  mono: 'Atkinson Hyperlegible Mono Variable',
} as const
