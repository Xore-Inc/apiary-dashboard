---
name: APIARY Dashboard
description: Automated Payload Intelligence & Attacker Response. What a visitor sent, word for word, and what APIARY reads into it
colors:
  paper: '#f6f5f1'
  paper-raised: '#fcfbf8'
  paper-over: '#ffffff'
  paper-sunk: '#eceae4'
  ink: '#17171a'
  ink-soft: '#55555b'
  ink-faint: '#8b8b90'
  rule: '#d5d3cb'
  rule-strong: '#17171a'
  field-rule: '#8b8b90'
  tape: '#303036'
  tape-raised: '#3b3b42'
  tape-rule: '#4b4b53'
  tape-ink: '#ecebe6'
  tape-ink-soft: '#b4b4ae'
  mark: '#ffe600'
  on-mark: '#17171a'
  mark-soft: '#fff3a0'
  alarm: '#b3211b'
  alarm-soft: '#f6dcd6'
  caution: '#7a5a00'
  caution-soft: '#f3e6bd'
  fine: '#1d6a40'
  fine-soft: '#d9ead9'
  paper-dark: '#232327'
  ink-dark: '#ecebe6'
  tape-dark: '#111113'
typography:
  headline:
    fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif'
    fontSize: '24px'
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: '-0.02em'
  title:
    fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif'
    fontSize: '20px'
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: '-0.02em'
  body:
    fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif'
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: '-0.03em'
  label:
    fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif'
    fontSize: '12px'
    fontWeight: 500
    lineHeight: 1.45
  code:
    fontFamily: 'Atkinson Hyperlegible Mono Variable, ui-monospace, monospace'
    fontSize: '13px'
    fontWeight: 400
    letterSpacing: '0'
rounded:
  radius-inner: '0.375rem'
  radius-element: '0.625rem'
  radius-container: '0.75rem'
  radius-page: '1.75rem'
  radius-full: '9999px'
spacing:
  spacing-1: '4px'
  spacing-2: '8px'
  spacing-3: '12px'
  spacing-4: '16px'
  spacing-6: '24px'
components:
  button-primary:
    backgroundColor: '{colors.mark}'
    textColor: '{colors.on-mark}'
    rounded: '{rounded.radius-element}'
    padding: '8px 12px'
    height: '32px'
  button-secondary:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
    rounded: '{rounded.radius-element}'
    padding: '8px 12px'
    height: '32px'
  button-ghost:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    rounded: '{rounded.radius-element}'
    padding: '8px 12px'
    height: '28px'
  section:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    rounded: '0px'
    padding: '12px 0 0'
  tape:
    backgroundColor: '{colors.tape}'
    textColor: '{colors.tape-ink}'
    typography: '{typography.code}'
    rounded: '{rounded.radius-inner}'
    padding: '0.2em 0.55em'
  mark:
    backgroundColor: '{colors.mark}'
    textColor: '{colors.on-mark}'
  nav-item-selected:
    backgroundColor: '{colors.paper-sunk}'
    textColor: '{colors.ink}'
    rounded: '{rounded.radius-element}'
    padding: '0 8px'
    height: '32px'
  token:
    backgroundColor: 'rgb(23 23 26 / 8%)'
    textColor: '{colors.ink-soft}'
    rounded: '{rounded.radius-inner}'
    typography: '{typography.label}'
    padding: '0 8px'
    height: '20px'
  table-cell:
    textColor: '{colors.ink}'
    typography: '{typography.body}'
    padding: '8px 12px'
---

# Design System: APIARY Dashboard

This dashboard is built on **Astryx** (Meta's design system) and follows its guidelines: `AGENTS.md` (the Astryx block) and `bunx astryx docs <topic>` are binding. This file names what the APIARY look _is_; Astryx decides _how_ it is expressed. Where the two disagree, Astryx wins.

**How the frontmatter is meant:** the hex values above are what the theme resolves to in light mode (three dark values are named for comparison), recorded so the look can be described and compared. They are documentation, never code. App code reaches every value through Astryx: a component prop, a semantic token (`var(--color-*)`, `--spacing-*`, `--radius-*`, `--shadow-*`, `--text-*`), or a token-backed Tailwind utility. Colours live in the theme (`src/themes/apiary/`), never in `:root` overrides or components.

## Overview

**Creative North Star: "Verbatim"** (Xore-Inc/APIARY#5108)

What a visitor sent is shown word for word; what APIARY reads into it stands beside it. So the product has two voices, and a reader always knows which one is speaking:

- **Paper** is our voice: the page, its text and its rules, in a sans-serif (Schibsted Grotesk).
- **Tape** is their voice: recorded bytes, in a monospace (Atkinson Hyperlegible Mono) on a dark ground. Every recorded line, value and code block stands on the tape.
- **The marker** (one yellow) ties a quoted part of the tape to the sentence about it, and fills the one main button of a page. It is the only saturated colour that is not a status.

The question the product answers is "How far did they get?". The evidence is the answer, so the frame around it stays quiet: paper, ink, thin rules, no brand hue, no shadow, no rounding. Analysts sit in it for whole shifts; the tape is softened against the paper on purpose.

It is never hacker-movie neon, never a generic blue admin template, and never a wall of alarm: red appears only where something is critical or high.

**Key Characteristics:**

- Two voices: paper for ours, tape for theirs. Recorded text is never cut, never restyled, never mixed with our words.
- One marker, for the decisive part of a recorded line and for the one main button; for nothing else.
- Actions are filled with ink, the main one with the marker. No other accent hue exists.
- Flat and ruled, like print: a rule sets an area off, not a shadow. What has a ground of its own has round corners.
- One look. Light and dark, each with a high-contrast version; the default follows the system. There are no palettes to choose from.
- Astryx components for everything they cover; tokens for every value; no hand-rolled CSS.

**One source.** `src/themes/apiary/roles.ts` holds every colour and both typefaces by role. The Astryx themes (`verbatim`, `verbatim-hc`) are made from it in `verbatimShared.ts` and built with `bun run theme:build`; `scripts/brand-tokens.ts` writes the same roles to `public/brand/verbatim/tokens.{css,json}` for the front page, the docs and the PDF reports. Nothing else may hold a colour value.

**Modes.** Settings > Appearance has the mode (light, dark, or the system's, which is the default) and a high-contrast switch. High contrast is its own theme (`verbatim-hc`): pure paper and ink, stronger rules, deeper status colours. A choice of palette from before this look picks nothing any more: the backend moves every stored one to `verbatim` (`preferences.rs`, `move_to_look`), and the dashboard does not read it.

## Colors

All set by the theme and read through Astryx's semantic colour tokens.

### Paper (our voice)

- **Paper** (`--color-background-surface`, `--color-background-body`): the page and the chrome.
- **Raised paper** (`--color-background-card`), **paper over** (`--color-background-popover`): quiet cards; menus, popovers, dialogs.
- **Sunk paper** (`--color-background-muted`): quiet fills, the ground of a label. `--color-neutral`, the ground of a token, a chosen segment or a menu row, is ink let through instead, so it shows on sunk paper too.
- **Ink** (`--color-text-primary`, `--color-accent`): text, icons, the ground of a second-rank button, the rule over a section.
- **Soft ink** (`--color-text-secondary`): descriptions, metadata, column heads. **Faint ink** (`--color-text-disabled`) only for what is switched off, never for content.
- **Rule** (`--color-border`) and **field rule** (`--color-border-emphasized`, 3:1 on paper): dividers; the edge of a field.

### Tape (their voice)

- **Tape** (`--color-background-inverted`; the ground of `Code` and `CodeBlock`), **raised tape** (a code block's head), **tape rule** (its edge), **tape ink** and **soft tape ink** (its text). Dark in both modes, never pure black.

### The marker

- **Mark** (`bg-mark`, `text-on-mark`): under the quoted part of a recorded line, and on the number that ties it to its sentence. The same yellow in light and dark.
- **Soft mark** (`--color-accent-muted`): the ground of a selected row.

### Status

- **Alarm**, **caution**, **fine** (`--color-error`, `--color-warning`, `--color-success`), each with a soft ground and an `on-` text colour. Always shown with a shape and a word as well.

### Named Rules

**The Two Voices Rule.** Anything a visitor or a machine sent stands on tape, in the mono face, whole. Anything we say stands on paper, in the sans. The two are never set in each other's face or on each other's ground.

**The Decisive Part Rule.** The backend's rule quotes the part of a line its sentence turns on: the address a file is fetched from, the file that is started, the word that is decoded. Only that part is marked. A sentence about a command as a whole (`uname -a`, a console word) marks nothing; when every command is marked from end to end, the marker says nothing.

**The Earned Red Rule.** Red is for critical and high only: what is critical is filled with the alarm colour, what is high is tinted with it. What is fine is tinted green. Every other label (a severity below high, an ATT&CK technique, a kind) is ink on sunk paper: the word says what it is, hue is not the carrier. The count on the bell is ink. A page full of red means the page is wrong, not the fleet.

**The Theme Owns Colour Rule.** Pages and components never name a colour: no hex, no `:root` override, no local tint.

### Measured, and kept true by `roles.test.ts`

|                                             | Light    | Dark    |
| ------------------------------------------- | -------- | ------- |
| Tape against paper (areas), first prototype | 19.7 : 1 | 1.1 : 1 |
| Tape against paper (areas), now             | 12.0 : 1 | 1.2 : 1 |
| Edge of the tape against the tape           |          | 2.2 : 1 |
| Edge of the tape against the paper          |          | 1.8 : 1 |
| Text on paper, lowest                       | 6.1 : 1  | 6.6 : 1 |
| Text on tape, lowest                        | 5.3 : 1  | 6.9 : 1 |

The tape was softened on purpose: a long shift should not be spent between pure black and pure white. In dark mode both grounds are dark, so the tape is a well below the page, set off by its edge and by the typeface, not by brightness alone.

**The soft marker ground** (a selected row) carries soft ink too, the second line of the row. In dark mode it is `#423c00`, the lightest that keeps soft ink at 4.5:1 (4.68); `roles.test.ts` holds the pair.

**Charts.** Series colours are `SERIES` in `roles.ts`, in the fixed order the charts assign them (blue, orange, teal, purple, pink), with separate steps for light and dark. Both sets pass the palette validator on paper and raised paper (lightness band, chroma, separation under colour-blindness, contrast). What falls outside the named series is a middle grey (`--color-data-other`), at 3.3:1 on light and 3.1:1 on dark.

## Typography

**Our voice:** Schibsted Grotesk (theme `typography.body` / `heading`). **Their voice:** Atkinson Hyperlegible Mono (`--font-family-code`): 0 and O, 1 and l are told apart at a glance, which is what hashes and addresses need.

**Typefaces** are self-hosted from `@fontsource-variable`; both are under the SIL Open Font License 1.1 (`src/themes/apiary/licenses/`).

### Hierarchy

Astryx's semantic type scale (base 14px, ratio 1.2), reached through `Heading` and `Text` rather than font sizes:

- **Headline** (`Heading level={1}`: 600, 24px): page titles.
- **Title** (`Heading level={2}`: 600, 20px): section and panel titles.
- **Body** (`Text`: 400, 14px): table cells, descriptions, form text. Demote by weight and colour, not size.
- **Label** (`Text type="supporting"`: 12px): captions and metadata.
- **Recorded** (`Code`, `CodeBlock`: 13px): commands, payloads, credentials, hashes, raw records. One pixel smaller than ours: the face is wide, and at the body size it showed fewer characters of a line than a system monospace.

### Named Rules

**The Whole Line Rule.** A recorded line is never cut. It wraps at the edge, as a terminal does, instead of ending in an ellipsis, and keeps the spaces and line ends that were sent: a recorded line that is cut is no longer the record.

**Tracking.** Our words are set at -0.03em (headings at -0.02em). Measured on 2,681 strings of the pages themselves (names of providers, signatures, addresses with their sensor and port), a line then takes no more room than in the face the look replaced in 99.8 % of them, so nothing is cut earlier than it was; at -0.02em one string in 25 was wider, and a cell showed a character less in places. Recorded text keeps the spacing of its face. What sets no spacing of its own inherits the shell's, and a spacing inherits as a length, so the shell carries the length of the text size (-0.42 px) and smaller words are not set tighter than that.

**Titles.** A page title is never cut: it wraps over as many lines as it needs, also inside a long word, at every width. A title is often a captured value, and a title cut after some lines keeps its rest in a tooltip that a phone cannot open. On a phone a title of more than 40 characters is set one step of the heading scale smaller (`Heading level={2}` with the first heading's place in the outline kept), so that it takes fewer lines.

**The ellipsis.** Where a line is cut, the ellipsis is the one of the mono face: one cell wide, no wider than the ellipsis of the faces the look replaced. The grotesk's own is 1.5 px wider at the text size, and a cut text (a sensor's name in a narrow column, a count) then showed a character less than before. A face that holds this one character stands first in the stack of our voice (`Verbatim Ellipsis` in `styles.css`, `TYPE.ellipsis`).

**Column heads.** A column head is semibold, and this face's semibold runs wider than the one it replaced. Heads are set a touch tighter than the text (-0.5 px), so a head takes no more room than before: "Commands" in an 88 px column was cut to "Comman…".

## Layout

Frame-first, as `astryx docs layout` prescribes. The frame is one `AppShell`: `SideNav` of sections on the left (drawer below 1280px), `TopNav` carrying the view tabs, time range, search, live state and alert bell, and one content region. Every page is one `PageFrame` (lists through `RecordList`, records through `EntityFrame`): the trail (where the page sits; on a record, back to the list it came from with its filters, and ‹ n of N ›), the title row with tokens and actions, the description, the key facts, and the filters, all pinned and fenced by a divider; the work scrolls under them. A form caps its work, never the frame, so every page shares one left edge. On a record's page, blocks are sections under an ink rule, separated by space, not boxes. Tables, charts and timelines fill their region; forms and settings cap their width. Structure with the weakest container that reads as a group: spacing first, then Divider, then Section (the default unit), and Card only for self-contained widgets (figures, charts) or a hard boundary. Collections are rows: Table or List, edge-to-edge with dividers. Interior spacing uses the spacing tokens and component `gap` props (4px base: `--spacing-1` to `--spacing-6` in daily use); raw px only for structural widths such as column widths and region budgets. Above 2560px the whole UI scales (1.1×, 1.25× from 3200px; 4K at 150 % reports exactly 2560 and is not scaled twice) so 4K stays readable. Every page renders its own skeleton layout first, then its data. The standing actions (evidence handling, runbook, report a problem) are icons in the SideNav's footer icon row; nothing floats over the content.

**Two values in one narrow cell.** Where a cell holds a token and a name side by side (a technique's id and its name), the name moves under the token when both do not fit, as on a phone. The id was cut to one character there; a row that grows is the smaller loss.

**Pages without a frame.** The run reports and the payload analysis draw their own head and are not inside the page frame (dashboard #836), so their text runs to the window's edge, as it did before the look. They get no inset of their own: measured, an inset of 24 px shows 24 to 48 px less of their widest tables (the HTTP table is 1,156 px wide and just fits a 1,440 px window). The frame and tables that fit are #836.

## Elevation & Depth

**Flat, ruled.** An area is set off by a rule, never by a shadow. Only what floats over the page keeps a soft shadow under its rule, so it reads as lying on top.

### Shadow Vocabulary

- **None** (default, and `--shadow-low`): everything that is part of the page.
- **Medium** (`--shadow-med`): popovers and menus: an ink edge and a soft shadow.
- **High** (`--shadow-high`): dialogs and the command palette.

### Named Rules

**The Stacking Not Decoration Rule.** If a surface does not overlap anything it has no shadow; borders come from the rule colours, not from shadows.

## Shapes

Round corners, at the steps of the former default look: `--radius-inner` (0.375rem: tokens, pieces of tape), `--radius-element` (0.625rem: buttons, fields, menu rows), `--radius-container` (0.75rem: menus, dialogs, banners, code blocks, tinted cards), `--radius-page` (1.75rem). A status dot and a switch are fully round (`--radius-full`). A section that is only a rule over its heading has no ground, so its rule stays straight: a curved end on a single line looks like a fault. Never a hardcoded radius.

## Components

Astryx components for everything they cover (`bunx astryx component <Name>` before using one). App components compose them; they add no visual primitives of their own.

### Tape

Recorded words stand on tape wherever they appear, not only in a code block. A single line or value (the Detail of an event, a command, a credential, a URL, a user agent, a process's command line, a recorded title in a timeline) is an Astryx `Code`, which the theme paints as a piece of tape: as wide as its text and **whole**. It wraps at the edge, as a terminal does, instead of ending in an ellipsis, and keeps the spaces and line ends that were sent; a recorded line that is cut is no longer the record. `RecordedLine` and `RecordedValue` (`LineReading.tsx`) and `EntityLink` (for the kinds marked `isRecorded` in `lib/entities.ts`) decide this in one place each. A decoded value (hex written out as text) and a hex dump are their bytes too, and stand on tape the same way. A lone dash is our placeholder and never stands on tape. A table column that holds recorded lines keeps room for them (`useTapeColumns`), so a phone does not turn a line into a tower. Their voice is set at 13 px: the face is wider than the system monospace, and at the body size it showed fewer characters of a line than a system monospace.

**A link on tape.** An underline through their words reads as underscores between them, so tape is never underlined. A piece of tape that leads somewhere has a rule under it instead (`TAPE_LINK`).

### Buttons and links

- **Primary:** filled with the marker, ink on it, in light and dark alike; one per region, for the committing action. A page with no main action has none. High contrast draws its edge (the marker is 1.3:1 on white paper).
- **Secondary:** filled with ink, paper on it (dark mode the other way round), no edge; the default for page actions (CSV, JSON, Payload report, Operator actions) and for an action repeated down a table (Acknowledge). A count inside one is reversed, so it stays readable. Only buttons: tokens, chosen segments, menu rows and the navigation keep the soft ground.
- **Chosen:** a button that shows a state (a picked count, a pressed toggle, the open area of an icon rail) is filled with ink when chosen (Secondary) and has no fill when not (Ghost), with `aria-pressed`. Never the marker: yellow is only the main button.
- **Ghost:** no edge until hover; toolbar and row actions, icon-only in table rows.
- **Destructive:** in confirm dialogs only (Discard, Delete).
- **Buttons act, links go** (Astryx: "don't use a button for navigation"). A Button changes something (Unblock, Acknowledge, Save) or starts a task (New definition, Generate a report). A link that only opens another page is `ActionLink`; links that are data stay inline `Link` (see `AGENTS.md`).
- **A link is underlined.** The accent is ink, so a link's colour says nothing about it: every link carries a thin underline, clear of the letters (the theme's `link`).

### Status: Tokens and StatusDots

- **Token** for severities, verdicts and labels (see the Earned Red Rule); **StatusDot** for live state (feeds, services). **Badge** only for counts (the alert bell, tab counts).

### Sections and cards

- **Ruled sections, not boxes.** A block of a page is a section under an ink rule: no ground of its own, nothing at the sides. Figures stand under a rule the same way. Only quiet and tinted cards keep a ground.
- **When a Card:** self-contained widgets only: figures, charts, a payload's summary blocks. Never a wrapper around list items or page sections, never Card inside Card.

### Inputs / Fields

- **Style:** Astryx `TextInput`, `Selector`, `FilterSelect` compositions; controlled (`value` + `onChange`); a grey edge that meets 3:1 on paper.
- **Error:** `FieldStatus` text under the field, shown after the first attempt.

**Focus can be seen on both grounds.** The focus colour is ink on paper (the marker in dark mode). A field that holds the focus stands in a frame of it: Astryx lines a focused field with the soft accent, which here is the pale marker and no sign next to paper, so the theme lines it with the focus colour (`FIELD_FOCUS`). On tape the focus colour is the marker: a control on a code block is ringed with it, and a code block whose own scroll area holds the focus shows it inside its edge, because the browser's dark default ring cannot be seen there.

**The upload area.** Its own control is an unseen button, so the keyboard's focus showed nowhere on it. While the keyboard is on it, the area stands in the same 2 px frame of the focus colour as a field.

**Steps not reached yet.** In a stepper the name of a step that is not reached yet is soft ink, not the ink of a switched-off control (3.1:1): the name is read. The step's number and its place on the track say that it is not reached.

### Navigation

- **SideNav:** five groups by the analyst's work (Monitor, Detections, Activity, Attackers, Evidence & output), four to six items each, one icon per meaning; Administration and the account menu in the footer, the standing actions in its icon row. The selected item stands on sunk paper, in ink. Collapses to icons; drawer below 1280px.
- **TopNav:** the mark (the A on the marker) and the name; view tabs (overflow into More), breadcrumbs on untabbed pages, time range, search (mod+K, shown per platform), live state, alert bell. Controls are `sm` on desktop and `lg` in the drawer layout, for touch.

### Dialogs

Every modal goes through `AppDialog` / `ConfirmDialog` (Astryx `Dialog`): scrim, Escape and the close button close it; unsaved input asks first; focus returns to the opener.

Setting up an analysis run is a page, not a dialog (`/analysis/new`, `RunEditor`, #676): the tabs Deep analysis and Browser-only check, a Simple / Pro switch with the visibility summary, the live-video switch and help beside the title, and a pinned footer (`PageFrame`'s `footer`) with what still blocks the run, Cancel and the one primary Run button. Simple is a narrow column of numbered steps; Pro starts with the presets and is two columns where the page has room for them. Every entry point links to it (`lib/newRun.ts`), with the page to go back to in the link; an address, a file, private options and share codes never go into the URL, the history or the browser's storage. The answer replaces the form on the same page, with the share codes once, and leaving with unsaved input or uncopied codes asks first. The options shown follow the chosen analyzers, and an option that cannot run says why beside it (the route's capability reason, or the issue that brings the capability), never a bare grey control.

The live workspace (`/live/<run>/<analyzer>`, #677) is a page of the shell like any other: `PageFrame` with the run's name, verdict and Share. The screen and its evidence take two thirds beside the run's facts where the page itself is at least 960 px wide (`useWide`: the sidebar, the zoom and the window all count), one column below that, in one element tree, so a resize never opens a second session or loses the playback position. The route declares `holdsSession`: a changed time setting does not mount it again. The guest screen shows the whole guest (Fit) or its own pixels (1:1), and Pan drags the picture without sending the guest anything (#658); the guest is never resized.

A record opened from a list to be read (a run's process, behaviour, threat, request or stream; a web page's request) opens in the page, never over it (`DetailRegion`, `SplitDetail`, #675, #689): beside its list where the region has room for both, each pane scrolling on its own with the opened row in view, and in the list's place with a way back where it has not. What is open is in the URL. Opening it is one step in the browser's history, so Back finds the list with its filter, page, scroll and focus; picking another record in the index, or another section, replaces that step. A new parent (run, process, table) drops what was open below it. A record that is not there says so in its place.

### Tables (signature)

The core of the product: Astryx `Table` (via `RecordList`), rows edge-to-edge with dividers, soft-ink heads; recorded values on tape, whole. Each row opens its entity; per-row tools are icon-only ghost buttons at the right edge.

**Column widths.** A table's columns are fixed, so a value is cut wherever its column is narrower than it. At a desk, a column of dates, times, counts, addresses or short names gets the width of its longest value and of its head (`deskWidth`, applied by `useDeskWidths` in `src/lib/columns.ts`), and the free-text column gives way; on a phone the columns keep their narrow widths and the table moves sideways. A text that is the record itself (an alert's message, a provider's name, a timeline entry's detail line) is not cut to one line: it wraps.

**The map's attribution.** Leaflet's attribution box is white with blue links in both modes. It takes the card's ground and ink, and its links are underlined like every link; on white the dark mode's focus ring had 1.16:1.

## Readings

Beside a recorded line stands what it means, in a plain sentence: `LineReading.tsx`. The sentences, the rule that made each one and the offsets of the quoted parts come from the backend (Xore-Inc/APIARY `docs/READINGS.md`); the dashboard only sets them. The recorded line stays complete and comes first; the marker (`bg-mark`) lies under the quoted parts and changes no character. A line no rule covers has no reading, and the event's page says so. Recorded text is always set as text, never as markup or a link.

**The tie.** Where several lines or sentences stand together (a timeline, an event's own page), a number on the marker stands after the quoted part and before the sentence about it. A command that is quoted as a whole gets only its number. A sentence that quotes no part of the line has no number. Timelines count through the lines under one hour. A number inside a line is ours and the line is theirs: selecting the line and copying it gives the record without the numbers, and a screen reader reads the record without them.

**A reading never pushes recorded content down.** On an event's own page one sentence stands directly under its line. A line read in several numbered parts gets them as a legend of its own, "The line, part by part": open, in the free room beside the line, where the cards stand side by side; and where they stand in one column (a phone), as one closed row after the first card that says what it holds ("The line, part by part · 10") and opens on a tap, so that the recorded content after it keeps its place (`LegendRow.tsx`, an Astryx `Collapsible`). The numbers on the line stay either way. The legend sets its sentences in as many columns as its place has room for. In the same card the command and its decoded form are kept to three rows of tape, the rest a hover away, because the whole line stands at the head of the card and again under Every field; everywhere else a command stands whole.

**It changed the look, not the content.** Every field, column, count, link, filter and action a page showed before the look stays where it was, at least as easy to reach. Readings are an addition beside the recorded data.

## The logo and the icons

**The logo** is the word, marked: APIARY in ink on the marker, the way a quoted part of a recorded line is marked in the product (`public/brand/verbatim/`). It is one artwork for light and dark. `apiary-wordmark.svg` is the name, `apiary-mark.svg` the A alone for small places, `apiary-wordmark-mono.svg` one colour for grey print (it takes `currentColor`). Tested from 16 to 200 px in height. An earlier version laid the marker as a stripe behind the middle of the letters; small, that read as a word struck through, and on dark the letters disappeared. Do not bring the stripe back. Keep clear space of half the logo's height around it, and never set it on a photograph or a status colour.

**The favicon and the install icons** are the mark, made by `scripts/brand-assets.sh` from `apiary-mark.svg`: 16, 32 and 48 px (`favicon.ico`), the touch icon, the install icons, and a maskable one with the A inside the safe circle. The browser's own chrome (`theme-color`) and the installed app's frame take the paper; `roles.test.ts` holds them to the roles.

## Do's and Don'ts

### Do:

- **Do** read `bunx astryx docs layout` and the component docs before building a page; start from `bunx astryx build "<idea>"`.
- **Do** reach every value through a component prop, a semantic token or a token-backed utility.
- **Do** set every attacker- or machine-produced value on tape (`Code`, `CodeBlock`, `RecordedLine`, `RecordedValue`), whole.
- **Do** keep the marker for the decisive part of a recorded line and its number, and for the one main button.
- **Do** give a page's filters to `PageFrame`'s `toolbar`: one instance, sticky over the work and scrolling with it on a phone, so a resize keeps the open filter and the focus (#690).
- **Do** draw heatmaps and rankings through `charts.tsx`: each has a Chart / Data switch, and Data is a table of the same values with links and copy buttons for a keyboard (#710).
- **Do** keep a table's `columns` one array between renders (module constant or `useMemo`): a new array redraws every row (#709).
- **Do** render collections as Table or List rows, and use Section before Card.
- **Do** change a colour in `roles.ts`, rebuild the theme and the brand tokens, and let `roles.test.ts` say whether text still meets 4.5:1 on its grounds.
- **Do** give every region that loads data its own Astryx skeleton, so the frame appears at once and one slow region holds up nothing else.
- **Do** show values exactly as the backend formatted them (dates, durations, sizes, labels); full-record views show the raw value next to the formatted one.
- **Do** compare before and after with `e2e/live/inventory.ts` when a page's look changes: nothing a page shows may go missing or show less.

### Don't:

- **Don't** write hex colours, raw px spacing, hand-written shadows, `style={{…}}` or raw `<div>` layout in app code (`scripts/layout-guard.ts` holds this in CI).
- **Don't** override `--color-*` in `:root` or tint components locally; colour belongs to the theme.
- **Don't** cut a recorded line, underline it, or set it in the sans.
- **Don't** use the marker for decoration, for a status, or for a whole line. Its one use outside the tape is the main button.
- **Don't** add a palette, an accent hue or a second theme: there is one look.
- **Don't** round a corner or lift a surface that does not float over the page.
- **Don't** wrap rows or page sections in Cards, or nest Cards.
- **Don't** use Badge for status, or the disabled text colour for content.
- **Don't** use red for anything below high, hacker-movie neon, or a generic blue admin-template look.
- **Don't** sort, filter, sum, page or format data in a page, a component helper or a server function: the backend computes, the dashboard displays (HARD RULE, `AGENTS.md`).
