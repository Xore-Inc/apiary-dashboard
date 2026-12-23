---
name: APIARY Dashboard
description: Automated Payload Intelligence & Attacker Response — the SOC's honeypot dashboard
colors:
  hive-copper: '#af593f'
  hive-copper-night: '#d97757'
  copper-text-on-soft: '#a2472b'
  copper-soft: 'rgba(199, 101, 72, 0.12)'
  text-on-copper: '#fffaf5'
  ivory-ground: '#f7f6f2'
  ivory-chrome: '#f0efeb'
  ivory-card: '#fbfaf7'
  ivory-raised: '#fffefa'
  ivory-muted: '#f4f2ed'
  charcoal-ground: '#20201f'
  charcoal-chrome: '#1e1e1c'
  charcoal-card: '#242422'
  charcoal-raised: '#383835'
  ink: '#2f2b27'
  ink-secondary: '#68615a'
  ink-faint: '#aaa49d'
  bone: '#e9e6df'
  bone-secondary: '#a8a49c'
  hairline: 'rgba(34, 31, 28, 0.14)'
  moss-success: '#3f8764'
  ochre-warning: '#9b6b25'
  brick-danger: '#b34f4c'
  slate-info: '#487eaa'
typography:
  headline:
    fontFamily: 'Figtree, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif'
    fontSize: '24px'
    fontWeight: 600
    lineHeight: 1.33
  title:
    fontFamily: 'Figtree, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif'
    fontSize: '20px'
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: 'Figtree, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif'
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: 'Figtree, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif'
    fontSize: '12px'
    fontWeight: 500
    lineHeight: 1.45
  code:
    fontFamily: 'ui-monospace, SF Mono, Monaco, Consolas, Liberation Mono, Courier New, monospace'
    fontSize: '14px'
    fontWeight: 400
rounded:
  radius-inner: '6px'
  radius-element: '10px'
  radius-container: '12px'
  radius-page: '28px'
  radius-full: '9999px'
spacing:
  spacing-1: '4px'
  spacing-2: '8px'
  spacing-3: '12px'
  spacing-4: '16px'
  spacing-6: '24px'
components:
  button-secondary:
    backgroundColor: 'rgba(47, 43, 39, 0.04)'
    textColor: '{colors.ink}'
    rounded: '{rounded.radius-element}'
    padding: '8px 12px'
    height: '32px'
  button-ghost:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    rounded: '{rounded.radius-element}'
    padding: '8px 12px'
    height: '28px'
  button-primary:
    backgroundColor: '{colors.hive-copper}'
    textColor: '{colors.text-on-copper}'
    rounded: '{rounded.radius-element}'
    padding: '8px 12px'
    height: '32px'
  card:
    backgroundColor: '{colors.ivory-card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.radius-container}'
    padding: '12px'
  nav-item-selected:
    backgroundColor: '{colors.copper-soft}'
    textColor: '{colors.copper-text-on-soft}'
    rounded: '{rounded.radius-element}'
    padding: '0 8px'
    height: '32px'
  token:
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

**How the frontmatter is meant:** the hex values above are what the default theme (the Claude palette, light) resolves to, recorded so the look can be described and compared. They are documentation, never code. App code reaches every value through Astryx: a component prop, a semantic token (`var(--color-*)`, `--spacing-*`, `--radius-*`, `--shadow-*`, `--text-*`), or a token-backed Tailwind utility. Colors live in the theme (`src/themes/`), never in `:root` overrides or components.

## Overview

**Creative North Star: "The Quiet Apiary"**

A hive is calm on the outside and busy within. The dashboard is the same: warm ivory and charcoal surroundings, hairline structure, and one copper voice, so that the thing that matters (an attacker's session, a payload, a failing sensor) is what draws the eye. Analysts sit in it for whole shifts; the frame stays low-fatigue so their attention goes to the evidence.

It is warm and crafted rather than clinical, and all of that warmth lives in the theme, not in the pages: APIARY's palettes (imported from `Xore/theme` into the neutral Astryx theme family), Figtree, and Astryx's own component anatomy. Pages stay theme-agnostic, so every palette, dark mode and high contrast work everywhere at once. Density is high where the work is (tables, timelines, raw records) and the chrome around it stays out of the way.

It is never hacker-movie neon, never a generic blue admin template, and never a wall of alarm: severity color appears only where it means something.

**Key Characteristics:**

- Warm ivory (light) and charcoal (dark) grounds; the chrome sits one step darker than the page.
- One accent, Hive Copper (`--color-accent`), for action and "you are here"; status tokens only for status.
- Flat by default, as Astryx prescribes: elevation encodes stacking, not decoration.
- Astryx components for everything they cover; tokens for every value; no hand-rolled CSS.
- Every palette in Settings is a whole theme; the values above are the default (Claude) palette.

## Colors

Warm neutrals with a single copper voice and muted, earthy status tones, all set by the theme and read through Astryx's semantic color tokens.

### Primary

- **Hive Copper** (`--color-accent`, `--color-icon-accent`; #af593f light, #d97757 dark): primary buttons, focus, selection. Filled copper is the one committing action on a view.
- **Copper on Soft** (`--color-text-accent`): accent text, the selected navigation item; tuned to stay at 4.5:1 on its own soft tint.
- **Copper Soft** (`--color-accent-muted`): the tint behind the selected nav item and accent chips.

### Neutral

- **Ivory / Charcoal Ground** (`--color-background-surface`): the content sheet.
- **Ivory / Charcoal Chrome** (`--color-background-body`): sidebar and top bar, one step darker than the page.
- **Ivory / Charcoal Card** (`--color-background-card`): Card widgets.
- **Ivory / Charcoal Raised** (`--color-background-popover`): menus, popovers, dialogs.
- **Muted** (`--color-background-muted`), **Neutral fill** (`--color-neutral`): quiet fills, secondary buttons, code backgrounds.
- **Ink / Bone** (`--color-text-primary`, `--color-icon-primary`): primary text and icons.
- **Ink / Bone Secondary** (`--color-text-secondary`, `--color-icon-secondary`): descriptions, metadata, column headers. Never `--color-text-disabled` for content.
- **Hairline** (`--color-border`, `--color-border-emphasized`): borders and dividers.

### Status

- **Moss** (`--color-success`), **Ochre** (`--color-warning`), **Brick** (`--color-error`), each with its `-muted` tint and `--color-on-*` text; the categorical `--color-background-*` / `--color-text-*` pairs (blue, orange, red…) carry severities and verdicts on Tokens. Chart series use `--color-data-categorical-*`.

### Named Rules

**The One Voice Rule.** Copper (`--color-accent`) is the only accent. It marks action and location; it is never decoration, never a chart series, never a severity.

**The Earned Red Rule.** Error color appears only on a severity, a failed state or a destructive action. A page full of red means the page is wrong, not the fleet.

**The Theme Owns Color Rule.** A palette is a whole theme member in `src/themes/`, changing every role at once. Pages and components never name a color; no hex, no `:root` override, no re-tinting only the accent.

## Typography

**Body and heading font:** Figtree (theme `typography.body` / `heading`, self-hosted), with the system sans fallbacks
**Code font:** the platform monospace (`--font-family-code`)

**Character:** one warm humanist sans for everything readable, and plain monospace for everything an attacker typed or a machine emitted. The contrast is the point: monospace means evidence.

### Hierarchy

Astryx's semantic type scale (base 14px, ratio 1.2), reached through `Heading` and `Text` rather than font sizes:

- **Headline** (`Heading level={1}`, `--text-heading-1-*`: 600, 24px, 1.33): page titles.
- **Title** (`Heading level={2}`, `--text-heading-2-*`: 600, 20px, 1.4): section and panel titles.
- **Body** (`Text`, `--font-size-base`: 400, 14px): table cells, descriptions, form text. Leave body copy at its defaults; demote by weight and color, not size.
- **Label** (`Text type="supporting"`, `--font-size-sm`: 12px): captions and metadata; Tokens carry their own label style.
- **Code** (`Text type="code"`, `CodeBlock`): commands, payloads, hashes, raw records.

### Named Rules

**The Evidence Is Mono Rule.** Anything captured from an attacker or produced by a machine (commands, credentials, hashes, JSON, decompiled code) is set as code (`Text type="code"` or `CodeBlock`, wrapped); product copy never is.

## Layout

Frame-first, as `astryx docs layout` prescribes. The frame is one `AppShell`: `SideNav` of sections on the left (drawer below 1280px), `TopNav` carrying the view tabs, time range, search, live state and alert bell, and one content region. Every page is one `PageFrame` (lists through `RecordList`, records through `EntityFrame`): the trail (where the page sits; on a record, back to the list it came from with its filters, and ‹ n of N ›), the title row with tokens and actions, the description, the key facts, and the filters, all pinned and fenced by a divider; the work scrolls under them. A form caps its work, never the frame, so every page shares one left edge. On a record's page, blocks are headed groups separated by space, not cards. Tables, charts and timelines fill their region; forms and settings cap their width. Structure with the weakest container that reads as a group: spacing first, then Divider, then Section (the default unit), and Card only for self-contained widgets (KPI tiles, charts) or a hard boundary. Collections are rows: Table or List, edge-to-edge with dividers. Interior spacing uses the spacing tokens and component `gap` props (4px base: `--spacing-1` to `--spacing-6` in daily use); raw px only for structural widths such as column widths and region budgets. Above 2560px the whole UI scales (1.1×, 1.25× from 3200px; 4K at 150 % reports exactly 2560 and is not scaled twice) so 4K stays readable. Every page renders its own skeleton layout first, then its data. The standing actions (evidence handling, runbook, report a problem) are icons in the SideNav's footer icon row; nothing floats over the content.

## Elevation & Depth

Flat by default, exactly as Astryx defines elevation: depth comes from tone (chrome darker than the page, cards on their own surface token, hairline borders), and shadow encodes only stacking order. A level is chosen by how far a surface sits above the page, through the `elevation` prop or `--shadow-*`, never a hand-written box-shadow.

### Shadow Vocabulary

- **None** (default): Cards in a grid, inline Banners, standard Buttons, tables. Part of the page.
- **Low** (`--shadow-low`): in-flow surfaces that need emphasis to read as distinct from the background, used sparingly.
- **Medium** (`--shadow-med`): surfaces floating over nearby content: popovers, menus.
- **High** (`--shadow-high`): the topmost layer over the whole UI: dialogs and the command palette (intrinsic, no prop).

### Named Rules

**The Stacking Not Decoration Rule.** If a surface does not overlap anything it is `none` (or `low` for emphasis), never `med` or `high`; one level per surface, and borders come from `--color-border`, not shadows.

## Shapes

Astryx's semantic radius scale, which the neutral theme multiplies slightly softer: `--radius-inner` for small inner elements (Tokens, checkboxes), `--radius-element` for interactive controls (buttons, inputs, selectors, nav items), `--radius-container` for cards, panels and dialogs, `--radius-page` only for the content sheet, `--radius-full` for pills and status dots. Card computes concentric inner radii itself. Never a hardcoded radius.

## Components

Astryx components for everything they cover (`bunx astryx component <Name>` before using one). App components compose them; they add no visual primitives of their own.

### Buttons

Refined and restrained, through `Button` / `IconButton` variants only.

- **Primary:** filled accent, one per region, for the committing action.
- **Secondary:** the soft neutral fill; the default for page actions (CSV, JSON, Payload report, Operator actions).
- **Ghost:** no fill until hover; toolbar and row actions, icon-only in table rows.
- **Destructive:** in confirm dialogs only (Discard, Delete).
- **Buttons act, links go** (Astryx: "don't use a button for navigation"). A Button changes something (Unblock, Acknowledge, Save) or starts a task (New definition, Generate a report). A link that only opens another page is `ActionLink`, an Astryx standalone `Link` in accent; links that are data stay inline `Link` (see `AGENTS.md`).
- **Clickable tiles are raised.** A `StatTile` with `href` is a `ClickableCard` at `elevation="low"`, Astryx's cue that the whole card opens something; a tile that opens nothing stays flat.
- **Code inside a link takes the link's color** (`color="inherit"` on the code text), so a hash or session ID that opens a page reads as a link.

### Status: Tokens and StatusDots

- **Token** for severities, verdicts and labels, colored by the categorical palette; **StatusDot** for live state (feeds, services). **Badge** only for counts (the alert bell, tab counts).

### Cards

- **When:** self-contained widgets only: KPI tiles, charts, the payload's summary blocks. Never a wrapper around list items or page sections, never Card inside Card.
- **Surface:** `--color-background-card`, `--color-border` hairline, `--radius-container`, elevation `none`.

### Inputs / Fields

- **Style:** Astryx `TextInput`, `Selector`, `FilterSelect` compositions; controlled (`value` + `onChange`), `--radius-element`.
- **Focus:** the theme's inset focus ring (`--shadow-inset-selected`).
- **Error:** `FieldStatus` text under the field, shown after the first attempt.

### Navigation

- **SideNav:** five groups by the analyst's work (Monitor, Detections, Activity, Attackers, Evidence & output), four to six items each, one icon per meaning; Administration and the account menu in the footer, the standing actions in its icon row. The selected item takes the accent tint (theme component override on `side-nav-item`). Collapses to icons; drawer below 1280px.
- **TopNav:** the APIARY compact mark (brand asset, light/dark artwork) and the tagline as subheading; view tabs (overflow into More), breadcrumbs on untabbed pages, time range, search (mod+K, shown per platform), live state, alert bell. Controls are `sm` on desktop and `lg` in the drawer layout, for touch.

### Dialogs

Every modal goes through `AppDialog` / `ConfirmDialog` (Astryx `Dialog`): scrim, Escape and the close button close it; unsaved input asks first; focus returns to the opener.

Setting up an analysis run is a page, not a dialog (`/analysis/new`, `RunEditor`, #676): the tabs Deep analysis and Browser-only check, a Simple / Pro switch with the visibility summary, the live-video switch and help beside the title, and a pinned footer (`PageFrame`'s `footer`) with what still blocks the run, Cancel and the one primary Run button. Simple is a narrow column of numbered steps; Pro starts with the presets and is two columns where the page has room for them. Every entry point links to it (`lib/newRun.ts`), with the page to go back to in the link; an address, a file, private options and share codes never go into the URL, the history or the browser's storage. The answer replaces the form on the same page, with the share codes once, and leaving with unsaved input or uncopied codes asks first. The options shown follow the chosen analyzers, and an option that cannot run says why beside it (the route's capability reason, or the issue that brings the capability), never a bare grey control.

The live workspace (`/live/<run>/<analyzer>`, #677) is a page of the shell like any other: `PageFrame` with the run's name, verdict and Share. The screen and its evidence take two thirds beside the run's facts where the page itself is at least 960 px wide (`useWide`: the sidebar, the zoom and the window all count), one column below that, in one element tree, so a resize never opens a second session or loses the playback position. The route declares `holdsSession`: a changed time setting does not mount it again. The guest screen shows the whole guest (Fit) or its own pixels (1:1), and Pan drags the picture without sending the guest anything (#658); the guest is never resized.

A record opened from a list to be read (a run's process, behaviour, threat, request or stream; a web page's request) opens in the page, never over it (`DetailRegion`, `SplitDetail`, #675, #689): beside its list where the region has room for both, each pane scrolling on its own with the opened row in view, and in the list's place with a way back where it has not. What is open is in the URL. Opening it is one step in the browser's history, so Back finds the list with its filter, page, scroll and focus; picking another record in the index, or another section, replaces that step. A new parent (run, process, table) drops what was open below it. A record that is not there says so in its place.

### Tables (signature)

The core of the product: Astryx `Table` (via `RecordList`), rows edge-to-edge with dividers, secondary-ink headers, hover tint; detail and captured values as code. Each row opens its entity; per-row tools are icon-only ghost buttons at the right edge.

## The new look, "Verbatim" (preview)

Xore-Inc/APIARY#5108 gives APIARY a new identity; the direction chosen is **Verbatim**. Until every page is done it is one more choice under Settings > Appearance > Palette, and today's themes are unchanged. When it is complete it becomes the only theme (light and dark, each with a high-contrast version) and this document is rewritten around it.

**The idea.** What a visitor sent is shown word for word; what APIARY reads into it stands beside it. So there are two voices:

- **Paper** is our voice: the page, its text and its rules, in a sans-serif (Schibsted Grotesk).
- **Tape** is their voice: recorded bytes, in a monospace (Atkinson Hyperlegible Mono) on a dark ground. Every `CodeBlock` stands on the tape.
- **The marker** (one yellow) ties a quoted part of the tape to the sentence about it. It is the only saturated colour that is not a status.

**It changes the look, not the content.** Every field, column, count, link, filter and action a page shows today stays where it is. Readings are an addition beside the recorded data.

**One source.** `src/themes/apiary/roles.ts` holds every colour and both typefaces by role. The Astryx themes (`verbatim`, `verbatim-hc`) are made from it in `verbatimShared.ts` and built with `bun run theme:build`. Nothing else may hold a colour value.

**Measured, and kept true by `roles.test.ts`:**

|                                             | Light    | Dark    |
| ------------------------------------------- | -------- | ------- |
| Tape against paper (areas), first prototype | 19.7 : 1 | 1.1 : 1 |
| Tape against paper (areas), now             | 12.0 : 1 | 1.2 : 1 |
| Edge of the tape against the tape           |          | 2.2 : 1 |
| Edge of the tape against the paper          |          | 1.8 : 1 |
| Text on paper, lowest                       | 6.1 : 1  | 6.6 : 1 |
| Text on tape, lowest                        | 5.3 : 1  | 6.9 : 1 |

The tape was softened on purpose: a long shift should not be spent between pure black and pure white. In dark mode both grounds are dark, so the tape is a well below the page, set off by its edge and by the typeface, not by brightness alone. Status is never colour alone: a shape and a word come with it. Shapes are cut straight (no rounding).

**Readings.** Beside a recorded line stands what it means, in a plain sentence: `LineReading.tsx`. The sentences, the rule that made each one and the offsets of the quoted parts come from the backend (Xore-Inc/APIARY `docs/READINGS.md`); the dashboard only sets them. The recorded line stays complete and comes first; the marker (`bg-mark`) lies under the quoted parts and changes no character. A line no rule covers has no reading, and the event's page says so. Recorded text is always set as text, never as markup or a link.

**The logo** is the word, marked: APIARY in ink on the marker, the way a quoted part of a recorded line is marked in the product (`public/brand/verbatim/`). It is one artwork for light and dark. `apiary-wordmark.svg` is the name, `apiary-mark.svg` the A alone for small places (the top bar, later the favicon), `apiary-wordmark-mono.svg` one colour for grey print (it takes `currentColor`). Tested from 16 to 200 px in height. An earlier version laid the marker as a stripe behind the middle of the letters; small, that read as a word struck through, and on dark the letters disappeared. Do not bring the stripe back. Keep clear space of half the logo's height around it, and never set it on a photograph or a status colour.

**Flat, ruled.** An area is set off by a rule, never by a shadow; only what floats over the page (a menu, a dialog) keeps a soft shadow under its rule. A first-rank action is filled with ink; a second-rank one is ruled like a field. Headings are set tight (-0.02em), running text a hair tighter than the face's own spacing, recorded text never.

**Tape.** Recorded words stand on tape wherever they appear, not only in a code block. A single line or value (the Detail of an event, a command, a credential, a URL, a user agent, a process's command line, a recorded title in a timeline) is an Astryx `Code`, which the theme paints as a piece of tape: as wide as its text and **whole**. It wraps at the edge, as a terminal does, instead of ending in an ellipsis, and keeps the spaces and line ends that were sent; a recorded line that is cut is no longer the record. `RecordedLine` and `RecordedValue` (`LineReading.tsx`) and `EntityLink` (for the kinds marked `isRecorded` in `lib/entities.ts`) decide this in one place each; for readers of another palette they render the code text they always have. A decoded value (hex written out as text) and a hex dump are their bytes too, and stand on tape the same way. A lone dash is our placeholder and never stands on tape. A table column that holds recorded lines keeps room for them in this look (`useTapeColumns`), so a phone does not turn a line into a tower. Their voice is set at 13 px: the face is wider than the system monospace, and at the body size it showed fewer characters of a line than today.

**The marker is for the decisive part.** The backend's rule quotes the part of a line its sentence turns on: the address a file is fetched from, the file that is started, the word that is decoded. Only that part is marked. A sentence about a command as a whole (`uname -a`, a console word) marks nothing; when every command is marked from end to end, the marker says nothing.

**The tie.** Where several lines or sentences stand together (a timeline, an event's own page), a number on the marker stands after the quoted part and before the sentence about it. A command that is quoted as a whole gets only its number. A sentence that quotes no part of the line has no number. Timelines count through the lines under one hour. A number inside a line is ours and the line is theirs: selecting the line and copying it gives the record without the numbers, and a screen reader reads the record without them.

**A reading never pushes recorded content down.** On an event's own page one sentence stands directly under its line. A line read in several numbered parts gets them as a legend of its own, "The line, part by part": open, in the free room beside the line, where the cards stand side by side; and where they stand in one column (a phone), as one closed row after the first card that says what it holds ("The line, part by part · 10") and opens on a tap, so that the recorded content after it keeps its place (`LegendRow.tsx`, an Astryx `Collapsible`). The numbers on the line stay either way. The legend sets its sentences in as many columns as its place has room for. In the same card the command and its decoded form are kept to three rows of tape, the rest a hover away, because the whole line stands at the head of the card and again under Every field; everywhere else a command stands whole.

**Focus can be seen on both grounds.** The focus colour is ink on paper (the marker in dark mode). A field that holds the focus stands in a frame of it: Astryx lines a focused field with the soft accent, which here is the pale marker and no sign next to paper, so the theme lines it with the focus colour (`FIELD_FOCUS`). On tape the focus colour is the marker: a control on a code block is ringed with it, and a code block whose own scroll area holds the focus shows it inside its edge, because the browser's dark default ring cannot be seen there.

**A link is underlined.** The accent of this look is ink, so a link's colour says nothing about it: every link carries a thin underline, clear of the letters (the theme's `link`), not only the values that always had one.

**A link on tape.** An underline through their words reads as underscores between them, so tape is never underlined. A piece of tape that leads somewhere has a rule under it instead (`TAPE_LINK`).

**Ruled sections, not boxes.** A block of a page is a section under an ink rule: no ground of its own, nothing at the sides. Figures stand under a rule the same way. Only quiet and tinted cards keep a ground.

**Tints.** The base theme's pastel tints are replaced by the theme's own grounds: what is critical is filled with the alarm colour, what is high is tinted with it, what is fine is tinted green, and every other label (a severity below high, a technique, a kind) is ink on sunk paper. The word says what it is; hue is not the carrier. The count on the bell is ink.

**Titles.** A page title is never cut in this look: it wraps over as many lines as it needs, also inside a long word, at every width. A title is often a captured value, and a title cut after some lines keeps its rest in a tooltip that a phone cannot open. (Today's one line is not cut either: it runs out of the page, which then pans sideways.) On a phone a title of more than 40 characters is set one step of the heading scale smaller (`Heading level={2}` with the first heading's place in the outline kept), so that it takes fewer lines.

**Tracking.** Our words are set at -0.03em (headings at -0.02em). Measured on 2,681 strings of the pages themselves (names of providers, signatures, addresses with their sensor and port), a line then takes no more room than in the face the look replaces in 99.8 % of them, so what is cut today is not cut earlier; at -0.02em one string in 25 was wider, and a cell showed a character less in places. Recorded text keeps the spacing of its face. What sets no spacing of its own inherits the shell's, and a spacing inherits as a length, so the shell carries the length of the text size (-0.42 px) and smaller words are not set tighter than that.

**The ellipsis.** Where a line is cut, the ellipsis is the one of the mono face: one cell wide, no wider than the ellipsis of the faces this look replaces. The grotesk's own is 1.5 px wider at the text size, and a cut text (a sensor's name in a narrow column, a count) then showed a character less than today. A face that holds this one character stands first in the stack of our voice (`Verbatim Ellipsis` in `styles.css`, `TYPE.ellipsis`).

**The map's attribution.** Leaflet's attribution box is white with blue links in both modes. In this look it takes the card's ground and ink, and its links are underlined like every link; on white the dark mode's focus ring had 1.16:1.

**Column heads.** A column head is semibold, and this face's semibold runs wider than the one it replaces. Heads are set a touch tighter than the text (-0.5 px), so a head takes no more room than today: "Commands" in an 88 px column was cut to "Comman…".

**Two values in one narrow cell.** Where a cell holds a token and a name side by side (a technique's id and its name), the name moves under the token when both do not fit, as on a phone. The id was cut to one character there; a row that grows is the smaller loss.

**Pages without a frame.** The run reports and the payload analysis draw their own head and are not inside the page frame (dashboard #836), so their text runs to the window's edge, today as in this look. They get no inset of their own here: measured, an inset of 24 px shows 24 to 48 px less of their widest tables (the HTTP table is 1,156 px wide and just fits a 1,440 px window today). The frame and tables that fit are #836.

**The upload area.** Its own control is an unseen button, so the keyboard's focus showed nowhere on it (in today's palettes too). While the keyboard is on it, the area stands in the same 2 px frame of the focus colour as a field.

**Steps not reached yet.** In a stepper the name of a step that is not reached yet is soft ink, not the ink of a switched-off control (3.1:1): the name is read. The step's number and its place on the track say that it is not reached.

**The soft marker ground** (a selected row) carries soft ink too, the second line of the row. In dark mode it is `#423c00`, the lightest that keeps soft ink at 4.5:1 (4.68); `roles.test.ts` holds the pair.

**Charts.** Series colours are `SERIES` in `roles.ts`, in the fixed order the charts assign them (blue, orange, teal, purple, pink), with separate steps for light and dark. Both sets pass the palette validator on paper and raised paper (lightness band, chroma, separation under colour-blindness, contrast). What falls outside the named series is a middle grey (`--color-data-other`), at 3.3:1 on light and 3.1:1 on dark.

**Typefaces** are self-hosted from `@fontsource-variable`; both are under the SIL Open Font License 1.1 (`src/themes/apiary/licenses/`).

## Do's and Don'ts

### Do:

- **Do** read `bunx astryx docs layout` and the component docs before building a page; start from `bunx astryx build "<idea>"`.
- **Do** reach every value through a component prop, a semantic token or a token-backed utility.
- **Do** give a page's filters to `PageFrame`'s `toolbar`: one instance, sticky over the work and scrolling with it on a phone, so a resize keeps the open filter and the focus (#690).
- **Do** draw heatmaps and rankings through `charts.tsx`: each has a Chart / Data switch, and Data is a table of the same values with links and copy buttons for a keyboard (#710).
- **Do** keep a table's `columns` one array between renders (module constant or `useMemo`): a new array redraws every row (#709).
- **Do** keep copper to action and location; let status tokens speak for status.
- **Do** render collections as Table or List rows, and use Section before Card.
- **Do** set every attacker- or machine-produced value as code.
- **Do** add a palette as a theme member and check its text on its own tints stays at 4.5:1.
- **Do** give every region that loads data its own Astryx skeleton, so the frame appears at once and one slow region holds up nothing else.
- **Do** show values exactly as the backend formatted them (dates, durations, sizes, labels); full-record views show the raw value next to the formatted one.

### Don't:

- **Don't** write hex colors, raw px spacing, hand-written shadows, `style={{…}}` or raw `<div>` layout in app code (`scripts/layout-guard.ts` holds this in CI).
- **Don't** override `--color-*` in `:root` or tint components locally; color belongs to the theme.
- **Don't** wrap rows or page sections in Cards, or nest Cards.
- **Don't** elevate a surface that does not sit above other content.
- **Don't** use Badge for status, or the disabled text color for content.
- **Don't** use hacker-movie neon, a generic blue admin-template look, or a wall of red.
- **Don't** sort, filter, sum, page or format data in a page, a component helper or a server function: the backend computes, the dashboard displays (HARD RULE, `AGENTS.md`).
