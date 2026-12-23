// What a page shows, as a list: the inventory behind "the new look hides
// nothing" (Xore-Inc/APIARY#5108).
//
// For each page of a set, at desktop and phone width, it records what a
// reader can see WITHOUT doing anything: headings, table columns, tabs,
// buttons, form controls, field labels and links. Only what is visible
// counts, so a field that moves behind a click, into a collapsed section or
// into a tooltip drops out of the list, and the comparison reports it.
//
// Three steps:
//
//   bun e2e/live/inventory.ts record before
//       the pages as the signed-in administrator sees them today.
//   PALETTE=verbatim bun e2e/live/inventory.ts record after
//       the same records again, in the palette named. It is set for the visit
//       only; nothing is saved.
//   bun e2e/live/inventory.ts compare
//       two comparisons, per page and width. The strict one: each visit of
//       the second run collected the page in the account's own palette and
//       then in the new one, with the same data on screen; every item of the
//       first must be in the second. And the first list against the second
//       run, with values reduced to their shape, since live data has moved
//       on in between. Exit 1 when an item is missing.
//
// The lists are inventory-before.json and inventory-after.json in SHOTS_DIR,
// with one screenshot per view beside them.
//
// Another set of pages: PAGES_FILE names a file {"pages": {name: path}} for
// `record before`; the second run opens what the first list holds.
//
// The record pages (one event per sensor family, one session, one sandbox
// run) are found in the live data and written into the list, so a later run
// can open the same records. Their values are in the list: SHOTS_DIR is
// outside the repository.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  hydrated,
  info,
  launch,
  settle,
  shot,
  shots,
} from './lib'

type Items = Record<string, string[]>
/** A text the page cuts (an ellipsis, a line clamp, a cell that hides what
 * does not fit): how many of its characters can be read. The inventory of
 * items cannot see this, because the cut text is whole in the document. */
type Cut = {
  text: string
  full: number
  visible: number
  /** The record a text belongs to, when it stands in a row of a list: the
   * target of the row's first link. A list of newest events moves on between
   * the two readings of a view, and only a record that stood there both times
   * can be compared with itself. */
  row?: string
}
type Inventory = {
  palette: string
  pages: Record<string, string>
  /** `${page} @ ${width}` -> kind -> items */
  seen: Record<string, Items>
  /** `${page} @ ${width}` -> the texts that are cut there. */
  cut?: Record<string, Cut[]>
  /** The same visit in the account's own palette: every text that a box
   * could cut, the whole ones too, so that "was whole, is cut now" and "was
   * not on the page yet" can be told apart. */
  ownCut?: Record<string, Cut[]>
  /** The second list only: the same visit in the account's own palette,
   * collected just before the palette under test was set. The data on the
   * page is the same, so the two must match item for item. */
  own?: Record<string, Items>
}

const WIDTHS = [1440, 390]

/** The two lists. They live in SHOTS_DIR and nowhere else, under fixed
 * names: they hold real values. */
const LISTS = {
  before: join(shots, 'inventory-before.json'),
  after: join(shots, 'inventory-after.json'),
} as const
type ListName = keyof typeof LISTS
const isListName = (name: string | undefined): name is ListName =>
  name === 'before' || name === 'after'

/** Everything visible in the page, by kind. Runs in the page. */
const collect = (): Record<string, string[]> => {
  const visible = (el: Element) => {
    const box = el.getBoundingClientRect()
    if (box.width < 1 || box.height < 1) return false
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') return false
    if (Number(style.opacity) === 0) return false
    return !el.closest('[aria-hidden="true"], [hidden], [inert]')
  }
  // Live data moves between two looks at it: a count grows, "11 h ago"
  // becomes "12 h ago", a map cluster holds other countries. What must stay
  // is that the thing is there, so values are reduced to their shape.
  const text = (el: Element) =>
    (el.getAttribute('aria-label') ?? el.textContent)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160)
      .replace(
        /\b(?:[A-Z]{2}, )*[A-Z]{2}(?: and \d+ more)?(?=:)/g,
        ':countries',
      )
      .replace(/\d[\d.,:]*/g, '#')
      .replace(/# ?(?:s|sec|min|h|d|w|mo|y)\w* ago|just now/g, ':ago')
  const all = (selector: string) =>
    [...document.querySelectorAll(selector)].filter(visible)
  // A value changes from one look at live data to the next; what must stay
  // is that the thing is there. So addresses, hashes, ids and numbers in a
  // link are reduced to their shape.
  // A link is kept as its route: the first segment and every plain word
  // after it stay, a segment that is a value (an address, a hash, an id)
  // becomes :id, and a query keeps its keys.
  const shape = (href: string) => {
    const bare = href.replace(/^https?:\/\/[^/]+/, '')
    const at = bare.indexOf('?')
    const route = (at < 0 ? bare : bare.slice(0, at))
      .split('/')
      .map((segment, index) =>
        index < 2 || /^[a-z-]{1,24}$/.test(segment) ? segment : ':id',
      )
      .join('/')
      // Under /ioc/<kind>/ and /clusters/<kind>/ the next part is always a
      // value, also one that reads like a word (a user name, a command).
      .replace(/^(\/(?:ioc|clusters)\/[a-z-]+\/)[^/]+/, '$1:id')
    const keys =
      at < 0
        ? ''
        : bare
            .slice(at + 1)
            .split('&')
            .map((pair) => pair.split('=')[0])
            .join('&')
    return keys ? `${route}?${keys}` : route
  }
  const list = (values: string[]) => [...new Set(values.filter(Boolean))].sort()
  return {
    headings: list(all('h1, h2, h3, h4, h5, h6, [role="heading"]').map(text)),
    columns: list(all('th, [role="columnheader"]').map(text)),
    tabs: list(all('[role="tab"]').map(text)),
    buttons: list(
      all('button, [role="button"], [role="menuitem"], summary').map(text),
    ),
    controls: list(
      all('input, select, textarea, [role="combobox"], [role="switch"]').map(
        (el) =>
          `${el.getAttribute('aria-label') ?? el.getAttribute('name') ?? el.getAttribute('placeholder') ?? el.tagName.toLowerCase()}`,
      ),
    ),
    labels: list(all('dt, label, legend, caption').map(text)),
    links: list(
      all('a[href]').map((el) => shape(el.getAttribute('href') ?? '')),
    ),
    // How many rows and cells a reader gets, as a floor for "nothing got
    // shorter": the after-run must not show fewer.
    counts: [
      `rows=${all('tbody tr, [role="row"]').length}`,
      `cells=${all('td, [role="cell"], [role="gridcell"]').length}`,
      `code=${all('code, pre').length}`,
    ],
  }
}

/** Every text that stands in a box that could cut it, with the number of its
 * characters that can be read (all of them when it is whole). Runs in the
 * page.
 *
 * A character counts as cut when it lies outside a box that hides what
 * overflows it (an ellipsis, a line clamp, a cell). A box that scrolls hides
 * nothing, and ends the search upwards on its axis. White space is not
 * counted.
 *
 * A text is what a reader takes as one piece: the words that stand together
 * in one line box or one clamp. So the characters are counted per text node,
 * each against the boxes above it, and gathered under the nearest ancestor
 * that is not inline, or under the hiding box when that comes first (a
 * clamped line with a marked word in it is one text). A wrapper around a
 * whole page is therefore never a text: only the words that stand directly
 * in it would be. */
const collectCut = (): Cut[] => {
  const hides = (value: string) => value === 'hidden' || value === 'clip'
  const scrolls = (value: string) => value === 'auto' || value === 'scroll'
  type Box = {
    hideX: boolean
    hideY: boolean
    scrollX: boolean
    scrollY: boolean
    inline: boolean
    rect: DOMRect
    /** Where the last character can end when the box cuts one line with an
     * ellipsis: its content edge less the ellipsis. Undefined when it does
     * not. The characters behind an ellipsis keep their places in the
     * layout, inside the box when it has padding, so their rectangles alone
     * do not say that they are not shown. */
    lastShown?: number
  }
  const pen = document.createElement('canvas').getContext('2d')
  const boxes = new Map<Element, Box>()
  const boxOf = (el: Element): Box => {
    const known = boxes.get(el)
    if (known) return known
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    const box: Box = {
      hideX: hides(style.overflowX),
      hideY: hides(style.overflowY),
      scrollX: scrolls(style.overflowX),
      scrollY: scrolls(style.overflowY),
      inline:
        style.display.startsWith('inline') || style.display === 'contents',
      rect,
    }
    if (
      box.hideX &&
      style.textOverflow === 'ellipsis' &&
      style.whiteSpace === 'nowrap' &&
      pen
    ) {
      const edge =
        rect.right -
        parseFloat(style.borderRightWidth) -
        parseFloat(style.paddingRight)
      // `scrollWidth` and `clientWidth` are whole pixels: a text wider than
      // its box by less than one (56.6 in 56.2) looked as if it fitted,
      // while the page drew "Sourc\u2026". So the content is measured in
      // fractions too. The layout works in 1/64 px; 0.01 is below that.
      const content = document.createRange()
      content.selectNodeContents(el)
      if (
        el.scrollWidth > el.clientWidth ||
        content.getBoundingClientRect().right > edge + 0.01
      ) {
        pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        box.lastShown = edge - pen.measureText('\u2026').width
      }
    }
    boxes.set(el, box)
    return box
  }
  const units = new Map<
    Element,
    { words: string[]; full: number; visible: number; row?: string }
  >()
  const rows = new Map<Element, string | undefined>()
  const rowOf = (el: Element): string | undefined => {
    const row = el.closest('tr, [role="row"]')
    if (!row) return undefined
    if (!rows.has(row))
      rows.set(
        row,
        row.querySelector('a[href]')?.getAttribute('href') ?? undefined,
      )
    return rows.get(row)
  }
  const range = document.createRange()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? ''
    const parent = node.parentElement
    if (value.trim() === '' || !parent) continue
    // Not shown at all (a closed tooltip, a part that is not displayed):
    // there is nothing to cut.
    const own = boxOf(parent).rect
    if (own.width === 0 && own.height === 0) continue
    let left = -Infinity
    let right = Infinity
    let top = -Infinity
    let bottom = Infinity
    let openX = true
    let openY = true
    let hiding: Element | undefined
    for (
      let p: Element | null = parent;
      p && (openX || openY);
      p = p.parentElement
    ) {
      const box = boxOf(p)
      const hideX = openX && box.hideX
      const hideY = openY && box.hideY
      if (hideX) {
        left = Math.max(left, box.rect.left)
        right = Math.min(right, box.lastShown ?? box.rect.right)
      }
      if (hideY) {
        top = Math.max(top, box.rect.top)
        bottom = Math.min(bottom, box.rect.bottom)
      }
      if (hideX || hideY) hiding ??= p
      if (box.scrollX) openX = false
      if (box.scrollY) openY = false
    }
    // No box above it hides anything: it cannot be cut.
    if (!hiding) continue
    // Nothing to read (a label for screen readers only, a collapsed part).
    const hidingRect = boxOf(hiding).rect
    if (hidingRect.width <= 1 || hidingRect.height <= 1) continue
    let unit = parent
    while (unit !== hiding && boxOf(unit).inline && unit.parentElement)
      unit = unit.parentElement
    const entry = units.get(unit) ?? {
      words: [],
      full: 0,
      visible: 0,
      row: rowOf(unit),
    }
    units.set(unit, entry)
    entry.words.push(value)
    for (let i = 0; i < value.length; i++) {
      if (value[i].trim() === '') continue
      entry.full++
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const r = range.getBoundingClientRect()
      if (
        (r.width > 0 || r.height > 0) &&
        r.left >= left - 1 &&
        r.right <= right + 1 &&
        r.top >= top - 1 &&
        r.bottom <= bottom + 1
      )
        entry.visible++
    }
  }
  const out: Cut[] = []
  for (const { words, full, visible, row } of units.values())
    out.push({
      text: words.join(' ').trim().replace(/\s+/g, ' ').slice(0, 160),
      full,
      visible,
      ...(row ? { row } : {}),
    })
  return out
}

/** A list mounts its rows a screenful at a time, in idle time (RecordList,
 * #578): the skeleton is gone when the first fifteen stand there. Wait until
 * the number of rows has stopped growing, so that the list is counted whole. */
const rowsSettled = async (page: Page) => {
  let last = -1
  let same = 0
  for (let tries = 0; tries < 50 && same < 4; tries++) {
    const now = await page.evaluate(
      () => document.querySelectorAll('tbody tr, [role="row"]').length,
    )
    same = now === last ? same + 1 : 0
    last = now
    await page.waitForTimeout(400)
  }
}

/** Opens a page and waits until every region has arrived. Says whether it
 * did: a list taken from a page that still shows skeletons says nothing, so
 * the run fails on it instead of comparing it. One reload is tried first. */
const visit = async (page: Page, path: string): Promise<boolean> => {
  for (const attempt of [1, 2]) {
    await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
    await settle(page)
    // Regions arrive one by one; wait until no skeleton is left that a
    // reader sees (one in a part that is not shown has no box).
    const arrived = await page
      .waitForFunction(
        () =>
          ![
            ...document.querySelectorAll(
              '[class*="skeleton" i], [aria-busy="true"]',
            ),
          ].some((el) => {
            const box = el.getBoundingClientRect()
            return box.width > 0 && box.height > 0
          }),
        undefined,
        { timeout: attempt === 1 ? 30_000 : 60_000 },
      )
      .then(() => true)
      .catch(() => false)
    if (arrived) {
      await rowsSettled(page)
      return true
    }
  }
  return false
}

/** The first link in the page's main region that matches, as a path. */
const firstLink = (page: Page, pattern: string) =>
  page.evaluate((source) => {
    const re = new RegExp(source)
    const region = document.querySelector('[role="main"], main') ?? document
    for (const a of region.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') ?? ''
      if (re.test(href)) return href
    }
    return ''
  }, pattern)

/** The pages: the fixed ones, and one real record per kind. */
async function findPages(page: Page): Promise<Record<string, string>> {
  const pages: Record<string, string> = {
    overview: '/',
    events: '/events',
  }
  // One stored event per sensor family: a shell, a malware catcher, a
  // multi-protocol decoy, a web decoy and the network IDS record differently.
  for (const sensor of [
    'cowrie',
    'dionaea',
    'multipot',
    'cisco-asa-honeypot',
    'suricata',
  ]) {
    await visit(page, `/events?sensor=${sensor}`)
    const href = await firstLink(page, '^/events/[^/?]+$')
    if (href) pages[`event (${sensor})`] = href
  }
  const event = pages['event (cowrie)']
  if (event) {
    // The session is linked from the event that belongs to it.
    await visit(page, event)
    const session = await firstLink(page, '^/sessions/[^/?]+$')
    if (session) pages.session = session
    for (const tab of [
      'connection',
      'detections',
      'iocs',
      'raw',
      'session',
      'source',
    ])
      pages[`event (cowrie), ${tab}`] = `${event}/${tab}`
  }
  if (pages.session) {
    for (const tab of [
      'attck',
      'commands',
      'credentials',
      'detections',
      'downloads',
      'mail',
      'raw',
      'recording',
    ])
      pages[`session, ${tab}`] = `${pages.session}/${tab}`
  }
  for (const list of [
    '/payload-workbench/results/all',
    '/payload-workbench/results',
  ]) {
    if (pages['sandbox run']) break
    await visit(page, list)
    const run = await firstLink(page, '^/sandbox/[^/?]+$')
    if (run) pages['sandbox run'] = run
  }
  return pages
}

/** Whether the page wears the palette under test: every element that names a
 * theme names this one. The document and the app's own root each carry the
 * name, and only the second one changes what a reader sees. Runs in the
 * page. */
const inPalette = (name: string): boolean => {
  const themed = [...document.querySelectorAll('[data-astryx-theme]')]
  return (
    themed.length > 0 &&
    themed.every((el) =>
      (el.getAttribute('data-astryx-theme') ?? '').startsWith(name),
    )
  )
}

async function record(out: ListName) {
  if (!adminStatePath) {
    console.log('SKIP BETA_ADMIN_STORAGE_STATE is unset')
    process.exit(2)
  }
  const palette = process.env.PALETTE?.trim() ?? ''
  // The second list opens the records the first one found.
  const earlier =
    out === 'after' && existsSync(LISTS.before)
      ? (JSON.parse(readFileSync(LISTS.before, 'utf8')) as Inventory)
      : undefined
  const browser = await launch()
  const context = await adminSignedIn(browser)
  const page = await context.newPage()
  // Another set of pages than the main flow: a file that names them
  // ({"pages": {name: path}}), kept outside the repository like the lists.
  const given = process.env.PAGES_FILE?.trim()
  const pages =
    earlier?.pages ??
    (given
      ? (JSON.parse(readFileSync(given, 'utf8')) as Pick<Inventory, 'pages'>)
          .pages
      : await findPages(page))
  const seen: Inventory['seen'] = {}
  // The look under test is set in the page's own query cache, for this visit
  // only: the root reads the palette from the preferences there. Nothing is
  // saved, so the account keeps its own palette.
  const withPalette = async () => {
    if (!palette) return
    await hydrated(page)
    await page.evaluate((name) => {
      const client = (
        window as unknown as {
          __TSR_ROUTER__: {
            options: {
              context: {
                queryClient: {
                  setQueriesData: (
                    filter: { queryKey: unknown[] },
                    update: (data: unknown) => unknown,
                  ) => void
                }
              }
            }
          }
        }
      ).__TSR_ROUTER__.options.context.queryClient
      client.setQueriesData({ queryKey: ['getPreferences'] }, (data) =>
        data && typeof data === 'object' ? { ...data, palette: name } : data,
      )
    }, palette)
    await page
      .waitForFunction(inPalette, palette, { timeout: 15_000 })
      .catch(() => {})
  }
  const own: Inventory['seen'] = {}
  const cut: Record<string, Cut[]> = {}
  const ownCut: Record<string, Cut[]> = {}
  const unloaded: string[] = []
  const elsewhere: string[] = []
  for (const [name, path] of Object.entries(pages)) {
    for (const width of WIDTHS) {
      const height = width > 600 ? 900 : 844
      await page.setViewportSize({ width, height })
      if (!(await visit(page, path))) unloaded.push(`${name} @ ${width}`)
      if (palette) {
        own[`${name} @ ${width}`] = await page.evaluate(collect)
        ownCut[`${name} @ ${width}`] = await page.evaluate(collectCut)
        await withPalette()
        await rowsSettled(page)
      }
      seen[`${name} @ ${width}`] = await page.evaluate(collect)
      // A view that lost the palette (or never took it) would be compared
      // with itself and pass: it has to be said, not assumed.
      if (palette && !(await page.evaluate(inPalette, palette)))
        elsewhere.push(`${name} @ ${width}`)
      cut[`${name} @ ${width}`] = (await page.evaluate(collectCut)).filter(
        (entry) => entry.visible < entry.full,
      )
      // The shell scrolls inside itself, so a tall window is what shows the
      // whole page in one picture.
      await page.setViewportSize({ width, height: 3200 })
      await page.screenshot({ path: shot(`${out}-${name}-${width}`) })
    }
  }
  const inventory: Inventory = {
    palette: palette || 'own',
    pages,
    seen,
    cut,
    ...(palette ? { own, ownCut } : {}),
  }
  const text = JSON.stringify(inventory, null, 2)
  if (out === 'before') writeFileSync(LISTS.before, text)
  else writeFileSync(LISTS.after, text)
  const items = Object.values(seen).reduce(
    (sum, kinds) =>
      sum + Object.values(kinds).reduce((n, list) => n + list.length, 0),
    0,
  )
  check(
    Object.keys(pages).length >= (given || earlier ? 1 : 10),
    given || earlier
      ? 'the pages named were listed'
      : 'the pages of the main flow were found',
    `${Object.keys(pages).length} pages, ${Object.keys(seen).length} views, ${items} items`,
  )
  check(
    unloaded.length === 0,
    'every view finished loading before it was listed',
    unloaded.join(' | '),
  )
  if (palette)
    check(
      elsewhere.length === 0,
      `every view wore the ${palette} palette when it was listed`,
      elsewhere.join(' | '),
    )
  await done(browser)
}

/** Every item of `before` that `after` does not show, per view. */
/** A link to an indicator or a cluster whose value reads like a word (a user
 * name "admin", a command "enable") was kept as written by earlier lists. It
 * names a record, and the busiest records change between two visits: it is
 * compared by its shape. */
const linkShape = (item: string) =>
  item.replace(/^(\/(?:ioc|clusters)\/[a-z-]+\/)[^/?]+/, '$1:id')

function missing(
  title: string,
  before: Inventory['seen'],
  after: Inventory['seen'],
  /** The same visit in the account's own palette, when there is one: an item
   * that is missing there as well was not taken away by the look. It still
   * fails (the page shows less than at the earlier visit), but says so. */
  control?: Inventory['seen'],
): number {
  let items = 0
  let gone = 0
  for (const [view, kinds] of Object.entries(before)) {
    const now = Object.hasOwn(after, view) ? after[view] : {}
    const listOf = (kind: string) => (Object.hasOwn(now, kind) ? now[kind] : [])
    const lost: string[] = []
    for (const [kind, list] of Object.entries(kinds)) {
      if (kind === 'counts') {
        for (const entry of list) {
          const [key, value] = entry.split('=')
          const current = listOf('counts')
            .find((c) => c.startsWith(`${key}=`))
            ?.split('=')[1]
          items++
          if (Number(current ?? 0) < Number(value))
            lost.push(`${key}: ${value} before, ${current ?? 0} now`)
        }
        continue
      }
      const same = (other: string[]) =>
        kind === 'links' ? other.map(linkShape) : other
      for (const item of same(list)) {
        items++
        if (same(listOf(kind)).includes(item)) continue
        const there =
          control === undefined ||
          (Object.hasOwn(control, view) &&
            Object.hasOwn(control[view], kind) &&
            same(control[view][kind]).includes(item))
        lost.push(
          there
            ? `${kind}: ${item}`
            : `${kind}: ${item} (not in the own palette of this visit either)`,
        )
      }
    }
    gone += lost.length
    check(lost.length === 0, `${title}: ${view}`, lost.slice(0, 12).join(' | '))
  }
  info(
    `${title}: ${items} items in ${Object.keys(before).length} views; ${gone} missing`,
  )
  return gone
}

/** Every text that shows fewer of its characters now than it did, per view:
 * one that was cut and is cut earlier, or one that was whole and is cut.
 *
 * `was` holds every text of the own palette that a box could cut, the whole
 * ones too; `now` the texts the new look cuts. A text in a row of a list is
 * compared with the same text of the same record. A record that was not on
 * the page when the own palette was read (a list of newest events moves on)
 * has nothing to be compared with: it is counted and named, never passed as
 * equal. */
function cutEarlier(
  title: string,
  was: Record<string, Cut[]>,
  now: Record<string, Cut[]>,
): number {
  let compared = 0
  let whole = 0
  let worse = 0
  let arrived = 0
  const same = (a: Cut, b: Cut) => a.text === b.text && a.row === b.row
  for (const [view, list] of Object.entries(was)) {
    const pool = [...(Object.hasOwn(now, view) ? now[view] : [])]
    const records = new Set(list.map((entry) => entry.row))
    const lost: string[] = []
    for (const before of list) {
      if (before.visible === before.full) continue
      const at = pool.findIndex((entry) => same(entry, before))
      // Not cut any more (or its words changed): nothing was taken away.
      if (at < 0) {
        whole++
        continue
      }
      const [after] = pool.splice(at, 1)
      compared++
      if (after.visible < before.visible)
        lost.push(
          `"${before.text.slice(0, 48)}": ${before.visible} of ${before.full} characters before, ${after.visible} now`,
        )
    }
    for (const after of pool) {
      if (after.row !== undefined && !records.has(after.row)) {
        arrived++
        continue
      }
      const kind = list.some((entry) => same(entry, after))
        ? 'whole before, cut now'
        : 'cut only now'
      lost.push(
        `${kind}: "${after.text.slice(0, 48)}" shows ${after.visible} of ${after.full} characters`,
      )
    }
    worse += lost.length
    check(lost.length === 0, `${title}: ${view}`, lost.slice(0, 8).join(' | '))
  }
  info(
    `${title}: ${compared} cut texts compared, ${whole} of the earlier ones are whole now; ${worse} show less; ${arrived} cut texts stand in records that arrived after the own palette was read and were not compared`,
  )
  return worse
}

function compare() {
  if (!existsSync(LISTS.before) || !existsSync(LISTS.after)) {
    console.log('SKIP record both lists first (record before, record after)')
    process.exit(2)
  }
  const before = JSON.parse(readFileSync(LISTS.before, 'utf8')) as Inventory
  const after = JSON.parse(readFileSync(LISTS.after, 'utf8')) as Inventory
  // The strict one: the same visit, the same data, only the palette changed.
  const sameVisit = after.own
    ? missing(
        'same visit, own palette against the new one',
        after.own,
        after.seen,
      )
    : 0
  // The earlier list against the new look. The records are the same; lists of
  // newest events have moved on, so the row and cell counts are left out here.
  const earlier = Object.fromEntries(
    Object.entries(before.seen).map(([view, kinds]) => [
      view,
      Object.fromEntries(
        Object.entries(kinds).map(([kind, list]) => [
          kind,
          kind === 'counts' ? [] : list,
        ]),
      ),
    ]),
  )
  const sinceBefore = missing(
    'earlier list against the new look',
    earlier,
    after.seen,
    after.own,
  )
  // What the items cannot show: a text that is in the page but cut earlier.
  const cutMore =
    after.ownCut && after.cut
      ? cutEarlier(
          'same visit, cut texts in the own palette against the new one',
          after.ownCut,
          after.cut,
        )
      : 0
  process.exit(sameVisit + sinceBefore + cutMore === 0 ? 0 : 1)
}

const [mode, which] = process.argv.slice(2)
if (mode === 'record' && isListName(which)) await record(which)
else if (mode === 'compare') compare()
else {
  console.log('usage: inventory.ts record before|after | compare')
  process.exit(2)
}
