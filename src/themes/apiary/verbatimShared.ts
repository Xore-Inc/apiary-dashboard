// The dashboard theme "Verbatim", made from the roles in roles.ts.
// verbatim/verbatimTheme.ts and verbatim-hc/verbatimHcTheme.ts are the two
// themes `bun run theme:build` compiles; both spread what is defined here.
import { defineSyntaxTheme } from '@astryxdesign/core/theme'
import type { TokenValue } from '@astryxdesign/core/theme'
import { ROLES, ROLES_HC, SERIES, TYPE } from './roles'
import type { Pair } from './roles'

type Roles = Record<keyof typeof ROLES, Pair>

const pair = (value: Pair): TokenValue => [value[0], value[1]]
const css = (value: Pair): string => `light-dark(${value[0]}, ${value[1]})`
/** A role's colour let through: its hex with an alpha, in percent. */
const wash = (value: Pair, light: number, dark: number): Pair => {
  const alpha = (percent: number) =>
    Math.round((percent / 100) * 255)
      .toString(16)
      .padStart(2, '0')
  return [value[0] + alpha(light), value[1] + alpha(dark)]
}

/** The Astryx colour tokens for a set of roles. */
const tokensFor = (r: Roles): Record<string, TokenValue> => ({
  '--color-background-body': pair(r.paper),
  '--color-background-surface': pair(r.paper),
  '--color-background-card': pair(r.paperRaised),
  '--color-background-popover': pair(r.paperOver),
  '--color-background-muted': pair(r.paperSunk),
  '--color-background-inverted': pair(r.tape),
  // The named tints of tokens and tinted cards. The base theme's pastels are
  // nobody's palette; here they are the theme's own grounds. Only what is
  // critical is filled, what is high is tinted with the alarm colour, and
  // every other label is ink on sunk paper: the word says what it is.
  '--color-background-red': pair(r.alarm),
  '--color-text-red': pair(r.onAlarm),
  '--color-icon-red': pair(r.onAlarm),
  '--color-border-red': pair(r.alarm),
  '--color-background-orange': pair(r.alarmSoft),
  '--color-text-orange': pair(r.alarm),
  '--color-icon-orange': pair(r.alarm),
  '--color-border-orange': pair(r.alarm),
  '--color-background-green': pair(r.fineSoft),
  '--color-text-green': pair(r.fine),
  '--color-icon-green': pair(r.fine),
  '--color-border-green': pair(r.fine),
  '--color-background-yellow': pair(r.paperSunk),
  '--color-text-yellow': pair(r.ink),
  '--color-icon-yellow': pair(r.ink),
  '--color-border-yellow': pair(r.inkFaint),
  '--color-background-blue': pair(r.paperSunk),
  '--color-text-blue': pair(r.inkSoft),
  '--color-icon-blue': pair(r.inkSoft),
  '--color-border-blue': pair(r.rule),
  '--color-background-teal': pair(r.paperSunk),
  '--color-text-teal': pair(r.inkSoft),
  '--color-icon-teal': pair(r.inkSoft),
  '--color-border-teal': pair(r.rule),
  '--color-background-cyan': pair(r.paperSunk),
  '--color-text-cyan': pair(r.inkSoft),
  '--color-icon-cyan': pair(r.inkSoft),
  '--color-border-cyan': pair(r.rule),
  '--color-background-purple': pair(r.paperSunk),
  '--color-text-purple': pair(r.inkSoft),
  '--color-icon-purple': pair(r.inkSoft),
  '--color-border-purple': pair(r.rule),
  '--color-background-pink': pair(r.paperSunk),
  '--color-text-pink': pair(r.inkSoft),
  '--color-icon-pink': pair(r.inkSoft),
  '--color-border-pink': pair(r.rule),
  // The soft ground of a token, a chosen segment or a menu row: ink let
  // through, so it shows on the page, on a sunk or raised ground, in a menu
  // and on a hovered row alike (dash#856). Buttons have their own rule.
  '--color-neutral': pair(wash(r.ink, 8, 11)),
  '--color-skeleton': pair(r.paperSunk),
  '--color-text-primary': pair(r.ink),
  '--color-text-secondary': pair(r.inkSoft),
  '--color-text-disabled': pair(r.inkFaint),
  '--color-icon-primary': pair(r.ink),
  '--color-icon-secondary': pair(r.inkSoft),
  '--color-icon-disabled': pair(r.inkFaint),
  '--color-border': pair(r.rule),
  // The edge of a field. A middle grey that still meets 3:1 on paper, so
  // that the focus ring (2 px of ink) is a clear change and not only a
  // thicker line of the same colour. High contrast draws it in ink.
  '--color-border-emphasized': pair(r.fieldRule),
  // Actions are ink on paper: no brand hue competes with the marker.
  '--color-accent': pair(r.ink),
  '--color-on-accent': pair(r.paper),
  '--color-text-accent': pair(r.ink),
  '--color-icon-accent': pair(r.ink),
  '--color-accent-muted': pair(r.markSoft),
  '--color-error': pair(r.alarm),
  '--color-on-error': pair(r.onAlarm),
  '--color-error-muted': pair(r.alarmSoft),
  '--color-warning': pair(r.caution),
  '--color-on-warning': pair(r.onCaution),
  '--color-warning-muted': pair(r.cautionSoft),
  '--color-success': pair(r.fine),
  '--color-on-success': pair(r.onFine),
  '--color-success-muted': pair(r.fineSoft),
  '--focus-outline-color': [r.ink[0], r.mark[1]],
  // Chart series, in the charts' fixed order.
  '--color-data-categorical-blue': pair(SERIES.blue),
  '--color-data-categorical-orange': pair(SERIES.orange),
  '--color-data-categorical-teal': pair(SERIES.teal),
  '--color-data-categorical-purple': pair(SERIES.purple),
  '--color-data-categorical-pink': pair(SERIES.pink),
  // What falls outside the named series ("Other") is a middle grey, lighter
  // than text, so the named series stay the figure and it stays the ground.
  '--color-data-other': pair(r.inkFaint),
  // Flat, like print: an area is set off by a rule, not by a shadow. Only
  // what floats over the page (a menu, a dialog) keeps a soft one under its
  // rule, so it reads as lying on top.
  // Their voice is set one pixel smaller than ours. The face is wide (0.63 em
  // a character, for legibility); at the body size it showed fewer
  // characters of a line than the system monospace does today.
  '--text-code-size': '13px',
  '--shadow-low': '0 0 0 0 transparent',
  '--shadow-med': `0 0 0 1px ${css(r.ruleStrong)}, 0 6px 16px light-dark(rgb(0 0 0 / 10%), rgb(0 0 0 / 45%))`,
  '--shadow-high': `0 0 0 1px ${css(r.ruleStrong)}, 0 12px 32px light-dark(rgb(0 0 0 / 16%), rgb(0 0 0 / 60%))`,
  // Round corners, at the steps of the former default look (dash#856). A
  // section that is only a rule over its heading keeps its straight rule.
  '--radius-none': '0px',
  '--radius-inner': '0.375rem',
  '--radius-element': '0.625rem',
  '--radius-container': '0.75rem',
  '--radius-page': '1.75rem',
})

/** The roles the theme's own parts read, by name. */
const localFor = (r: Roles): Record<string, TokenValue> => ({
  '--apiary-tape': pair(r.tape),
  '--apiary-tape-raised': pair(r.tapeRaised),
  '--apiary-tape-rule': pair(r.tapeRule),
  '--apiary-tape-ink': pair(r.tapeInk),
  '--apiary-tape-ink-soft': pair(r.tapeInkSoft),
  '--apiary-mark': pair(r.mark),
  '--apiary-on-mark': pair(r.onMark),
})

/** A status banner on our own grounds: the soft ground, ink text, and the
 * status colour on the icon and the edge only. */
const banner = (soft: Pair, strong: Pair, status: string) => ({
  backgroundColor: css(soft),
  borderInlineStart: `4px solid ${css(strong)}`,
  '--color-text-primary': 'var(--color-text-primary)',
  [status]: css(strong),
})

/** A filled button: its ground, what is written on it, and the layers that
 * show a pointer and a press. The colours inside follow the writing, so an
 * icon or a note in the button is read on the same ground. */
const filled = (
  ground: Pair,
  on: Pair,
  hover: Pair,
  { pressed }: { pressed: Pair },
) => ({
  backgroundColor: css(ground),
  color: css(on),
  '--color-text-primary': css(on),
  '--color-text-secondary': css(on),
  '--color-icon-primary': css(on),
  '--color-icon-secondary': css(on),
  '--color-overlay-hover': css(hover),
  '--color-overlay-pressed': css(pressed),
})

/** The spacing of our words (see `text` below). */
const TRACKING = '-0.03em'

/** A field that holds the focus. Astryx turns its edge to the accent and
 * lines it with the soft accent, which here is the pale marker: next to
 * paper that is no sign at all (1.04:1). The lining is the focus colour
 * instead, so the field stands in a frame of ink (of the marker in dark
 * mode). */
const FIELD_FOCUS = {
  ':focus-within': {
    boxShadow: 'inset 0px 0px 0px 2px var(--focus-outline-color)',
  },
}
const FIELDS = [
  'selector',
  'multi-selector',
  'text-input',
  'number-input',
  'text-area-control',
  'date-input',
  'time-input',
  'date-time-input',
  'date-range-input',
  'typeahead',
  'tokenizer',
] as const

/** Component anatomy: where the two voices are told apart. */
const componentsFor = (r: Roles) => ({
  ...Object.fromEntries(FIELDS.map((field) => [field, { base: FIELD_FOCUS }])),
  // The upload area's own control is an unseen button, so the keyboard's
  // focus showed nowhere. The area takes the same frame as a field while
  // the keyboard is on it.
  'file-input': {
    base: {
      ':has(:focus-visible)': FIELD_FOCUS[':focus-within'],
    },
  },
  // Recorded bytes stand on the tape, in every place a code block is used.
  'code-block': {
    base: {
      backgroundColor: css(r.tape),
      color: css(r.tapeInk),
      border: `1px solid ${css(r.tapeRule)}`,
      letterSpacing: '0',
      // The focus ring of a control on the tape (the copy button) is the
      // marker: the page's ring is ink in light mode, which is the tape's
      // own darkness (measured 1.6:1).
      '--focus-outline-color': css(r.mark),
      // The block's own scroll area takes the keyboard too. The browser
      // rings it in its dark default, which cannot be seen on the tape, so
      // the block itself shows the marker, inside its edge.
      ':has([role="group"]:focus-visible)': {
        outline: `2px solid ${css(r.mark)}`,
        outlineOffset: '-3px',
      },
      '--color-text-primary': css(r.tapeInk),
      '--color-text-secondary': css(r.tapeInkSoft),
      '--color-icon-primary': css(r.tapeInk),
      '--color-icon-secondary': css(r.tapeInkSoft),
      '--color-border': css(r.tapeRule),
      '--color-background-muted': css(r.tapeRaised),
      // The page's wash is ink, which does not show on the tape.
      '--color-neutral': css(wash(r.tapeInk, 14, 14)),
      // Without a header the copy button floats over the first line. The
      // text's own area ends before it, so no line runs under it (dash#825).
      ':has(> .astryx-code-block-copy-button) > [role="group"]': {
        marginInlineEnd: 'var(--spacing-6)',
      },
    },
  },
  // A recorded line outside a block is a piece of that tape: as wide as its
  // text, and whole. It wraps where a table would cut a value, because a
  // recorded line that ends in "…" is no longer the record; its spaces and
  // line ends are kept as they were sent.
  code: {
    base: {
      display: 'inline-block',
      maxWidth: '100%',
      verticalAlign: 'top',
      backgroundColor: css(r.tape),
      color: css(r.tapeInk),
      paddingInline: '0.55em',
      paddingBlock: '0.2em',
      width: 'fit-content',
      whiteSpace: 'pre-wrap',
      // A line that does not fit breaks at the edge, as a terminal breaks
      // it, not at its spaces: fewer rows, and no guess at "words".
      overflowWrap: 'anywhere',
      wordBreak: 'break-all',
      letterSpacing: '0',
      '--color-text-primary': css(r.tapeInk),
      '--color-text-secondary': css(r.tapeInkSoft),
    },
  },
  // A block of a page is a ruled section, not a box: an ink rule over its
  // heading, the page's paper underneath, nothing at the sides. (The quiet
  // and tinted cards keep their grounds; the transparent one stays bare.)
  card: {
    'variant:default': {
      backgroundColor: 'transparent',
      borderInlineWidth: '0',
      borderBlockEndWidth: '0',
      borderBlockStart: `2px solid ${css(r.ruleStrong)}`,
      boxShadow: 'none',
      // A rule has no corners: a curved end on a single line looks broken.
      borderRadius: '0',
      '--astryx-card-padding-inline': '0px',
      '--astryx-card-padding-block-end': '0px',
    },
  },
  'code-block-header': {
    base: {
      backgroundColor: css(r.tapeRaised),
      color: css(r.tapeInkSoft),
      borderBlockEnd: `1px solid ${css(r.tapeRule)}`,
    },
  },
  // A field's message stands on the soft ground of its status, where the
  // `--color-text-*` of red and green (text on the full colour) is unreadable:
  // ink, as on a banner.
  'field-status': {
    'type:error': { color: css(r.ink) },
    'type:success': { color: css(r.ink) },
  },
  banner: {
    'status:info': banner(r.paperSunk, r.ink, '--color-accent'),
    'status:error': banner(r.alarmSoft, r.alarm, '--color-error'),
    'status:warning': banner(r.cautionSoft, r.caution, '--color-warning'),
    'status:success': banner(r.fineSoft, r.fine, '--color-success'),
  },
  // Headings are set tight, as a bold grotesque wants. Our words everywhere
  // (the shell hands it down to labels, cells, menus and fields) a little
  // tighter than the face's own spacing, which is drawn for reading sizes
  // above ours: measured on 2,681 strings of the pages themselves, a line
  // then takes no more room than in the face it replaces in 99.8 % of them
  // (at -0.02em one in 25 was wider), so what is cut today is not cut
  // earlier.
  // Recorded text keeps its own spacing: every character counts.
  heading: { base: { letterSpacing: '-0.02em' } },
  // What does not set its own spacing inherits the shell's, and a spacing
  // inherits as a length: the one of the text size (14 px), so that smaller
  // words (a token, a caption) are not set tighter than that.
  'app-shell': {
    base: { letterSpacing: '-0.42px' },
  },
  // A link is ink, like the words around it, so its colour says nothing:
  // every link is underlined, thinly and clear of the letters. (A link on
  // tape has a rule under the tape instead: LineReading's TAPE_LINK.)
  link: {
    base: {
      textDecorationLine: 'underline',
      textDecorationThickness: '1px',
      textUnderlineOffset: '0.2em',
    },
  },
  text: {
    base: { letterSpacing: TRACKING },
    // A checksum or an address is one long word: it breaks at the edge
    // instead of running off the screen. (A table that cuts keeps its line.)
    'type:code': { letterSpacing: '0', overflowWrap: 'anywhere' },
  },
  // A count or a state on a filled ground: the status colour as the ground
  // and its own text colour on it, from the roles (the base theme's fixed
  // yellow under white text measured 1.5:1).
  badge: {
    'variant:info': { backgroundColor: css(r.ink), color: css(r.paper) },
    'variant:success': { backgroundColor: css(r.fine), color: css(r.onFine) },
    // A count of open warnings is a count: ink, like any other. (Filled
    // with the caution colour it was a brown the palette does not have.)
    'variant:warning': { backgroundColor: css(r.ink), color: css(r.paper) },
    'variant:error': { backgroundColor: css(r.alarm), color: css(r.onAlarm) },
  },
  // Buttons are filled and have no edge (dash#856). The second rank, which
  // is most of them, is ink with paper text; the one main action of a page is
  // the marker with ink on it. Ghost has no ground, destructive stays red.
  button: {
    'variant:primary': filled(r.mark, r.onMark, wash(r.onMark, 8, 8), {
      pressed: wash(r.onMark, 16, 16),
    }),
    'variant:secondary': {
      ...filled(r.ink, r.paper, wash(r.paper, 16, 14), {
        pressed: wash(r.paper, 28, 24),
      }),
      // A count inside it is the other way round, or its number is lost.
      // (A nested key starts with a pseudo-class, so it names the case.)
      ':has(.astryx-badge) .astryx-badge': {
        backgroundColor: css(r.paper),
        color: css(r.ink),
      },
    },
  },
  // A step that is not reached yet is named in soft ink, not in the ink of
  // a switched-off control: its name is read (3.1:1 was too faint for it).
  step: { base: { '--color-text-disabled': css(r.inkSoft) } },
  // Column heads are ruled in ink. They are semibold, and this face's
  // semibold runs wider than the one it replaces: a touch tighter than the
  // text, a head takes no more room than today ("Commands" in an 88 px
  // column was cut to "Comman…").
  'table-header-cell': {
    base: {
      borderBlockEnd: `1px solid ${css(r.ruleStrong)}`,
      color: css(r.inkSoft),
      letterSpacing: '-0.5px',
    },
  },
})

const HC: Roles = { ...ROLES, ...ROLES_HC }

/** Code on the tape. Their voice is not a rainbow: ink for the words, a soft
 * ink for what frames them, and two pale tints for literals. The tape is dark
 * in both modes, so both halves of a pair are light. */
const syntaxFor = (name: string, r: Roles) =>
  defineSyntaxTheme({
    name,
    tokens: {
      keyword: pair(r.tapeInk),
      function: pair(r.tapeInk),
      type: pair(r.tapeInk),
      variable: pair(r.tapeInk),
      tag: pair(r.tapeInk),
      attribute: pair(r.tapeInk),
      property: pair(r.tapeInk),
      string: ['#f0e2a6', '#f0e2a6'],
      number: ['#c8d8f0', '#c8d8f0'],
      constant: ['#c8d8f0', '#c8d8f0'],
      comment: pair(r.tapeInkSoft),
      operator: pair(r.tapeInkSoft),
      punctuation: pair(r.tapeInkSoft),
      background: pair(r.tape),
    },
  })

export const syntax = syntaxFor('apiary-verbatim', ROLES)
export const syntaxHc = syntaxFor('apiary-verbatim-hc', HC)

const OUR_VOICE = `"${TYPE.sans}", system-ui, sans-serif`

export const typography = {
  scale: { base: 14, ratio: 1.2 },
  // The ellipsis comes first: a face that holds that one character.
  body: { family: TYPE.ellipsis, fallbacks: OUR_VOICE },
  heading: {
    family: TYPE.ellipsis,
    fallbacks: OUR_VOICE,
    weight: 'bold',
  },
  code: { family: TYPE.mono, fallbacks: 'ui-monospace, monospace' },
} as const

export const motion = {
  fast: 110,
  medium: 220,
  slow: 420,
  ratio: 0.75,
} as const

export const tokens = tokensFor(ROLES)
export const localTokens = localFor(ROLES)
export const components = componentsFor(ROLES)

export const tokensHc = tokensFor(HC)
export const localTokensHc = localFor(HC)
const hc = componentsFor(HC)
export const componentsHc = {
  ...hc,
  // The marker is 1.3:1 against white paper, so high contrast draws the
  // main button's edge.
  button: {
    ...hc.button,
    'variant:primary': {
      ...hc.button['variant:primary'],
      boxShadow: `inset 0 0 0 1px ${css(HC.fieldRule)}`,
    },
  },
}
