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
type Cut = { text: string; full: number; visible: number }
type Inventory = {
  palette: string
  pages: Record<string, string>
  /** `${page} @ ${width}` -> kind -> items */
  seen: Record<string, Items>
  /** `${page} @ ${width}` -> the texts that are cut there. */
  cut?: Record<string, Cut[]>
  /** The same, in the account's own palette, in the same visit. */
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

/** Every text the page cuts, with the number of its characters that can be
 * read. Runs in the page. A text counts as cut when part of it lies outside a
 * box that hides what overflows it; a box that scrolls hides nothing, and
 * ends the search upwards on its axis. White space is not counted. */
const collectCut = (): Cut[] => {
  const inline = new Set(['MARK', 'A', 'B', 'STRONG', 'EM', 'I', 'SMALL'])
  const units = new Set<Element>()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if ((node.nodeValue ?? '').trim() === '') continue
    let el = node.parentElement
    while (el && inline.has(el.tagName)) el = el.parentElement
    if (el) units.add(el)
  }
  const hides = (value: string) => value === 'hidden' || value === 'clip'
  const scrolls = (value: string) => value === 'auto' || value === 'scroll'
  const out: Cut[] = []
  const range = document.createRange()
  for (const el of units) {
    const box = el.getBoundingClientRect()
    // Nothing to read (a label for screen readers only, a collapsed part).
    if (box.width <= 1 || box.height <= 1) continue
    let left = -Infinity
    let right = Infinity
    let top = -Infinity
    let bottom = Infinity
    let openX = true
    let openY = true
    for (
      let p: Element | null = el;
      p && (openX || openY);
      p = p.parentElement
    ) {
      const style = getComputedStyle(p)
      const r = p.getBoundingClientRect()
      if (openX && hides(style.overflowX)) {
        left = Math.max(left, r.left)
        right = Math.min(right, r.right)
      }
      if (openY && hides(style.overflowY)) {
        top = Math.max(top, r.top)
        bottom = Math.min(bottom, r.bottom)
      }
      if (scrolls(style.overflowX)) openX = false
      if (scrolls(style.overflowY)) openY = false
    }
    if (right === Infinity && bottom === Infinity) continue
    const inside = (r: DOMRect) =>
      r.left >= left - 1 &&
      r.right <= right + 1 &&
      r.top >= top - 1 &&
      r.bottom <= bottom + 1
    range.selectNodeContents(el)
    if (inside(range.getBoundingClientRect())) continue
    let full = 0
    let visible = 0
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let t = texts.nextNode(); t; t = texts.nextNode()) {
      const value = t.nodeValue ?? ''
      for (let i = 0; i < value.length; i++) {
        if (value[i].trim() === '') continue
        full++
        range.setStart(t, i)
        range.setEnd(t, i + 1)
        const r = range.getBoundingClientRect()
        if ((r.width > 0 || r.height > 0) && inside(r)) visible++
      }
    }
    if (visible < full)
      out.push({
        text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 160),
        full,
        visible,
      })
  }
  return out
}

const visit = async (page: Page, path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
  await settle(page)
  // Regions arrive one by one; wait until no skeleton is left.
  await page
    .waitForFunction(
      () =>
        !document.querySelector('[class*="skeleton" i], [aria-busy="true"]'),
      undefined,
      { timeout: 30_000 },
    )
    .catch(() => {})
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
  const pages = earlier?.pages ?? (await findPages(page))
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
      .waitForFunction(
        (name) =>
          document.querySelector(`[data-astryx-theme^="${name}"]`) !== null,
        palette,
        { timeout: 15_000 },
      )
      .catch(() => {})
  }
  const own: Inventory['seen'] = {}
  const cut: Record<string, Cut[]> = {}
  const ownCut: Record<string, Cut[]> = {}
  for (const [name, path] of Object.entries(pages)) {
    for (const width of WIDTHS) {
      const height = width > 600 ? 900 : 844
      await page.setViewportSize({ width, height })
      await visit(page, path)
      if (palette) {
        own[`${name} @ ${width}`] = await page.evaluate(collect)
        ownCut[`${name} @ ${width}`] = await page.evaluate(collectCut)
        await withPalette()
      }
      seen[`${name} @ ${width}`] = await page.evaluate(collect)
      cut[`${name} @ ${width}`] = await page.evaluate(collectCut)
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
    Object.keys(pages).length >= 10,
    'the pages of the main flow were found',
    `${Object.keys(pages).length} pages, ${Object.keys(seen).length} views, ${items} items`,
  )
  await done(browser)
}

/** Every item of `before` that `after` does not show, per view. */
function missing(
  title: string,
  before: Inventory['seen'],
  after: Inventory['seen'],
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
      for (const item of list) {
        items++
        if (!listOf(kind).includes(item)) lost.push(`${kind}: ${item}`)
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
 * one that was cut and is cut earlier, or one that was whole and is cut. */
function cutEarlier(
  title: string,
  was: Record<string, Cut[]>,
  now: Record<string, Cut[]>,
): number {
  let compared = 0
  let whole = 0
  let worse = 0
  for (const [view, list] of Object.entries(was)) {
    const pool = [...(Object.hasOwn(now, view) ? now[view] : [])]
    const lost: string[] = []
    for (const before of list) {
      const at = pool.findIndex((entry) => entry.text === before.text)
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
    for (const after of pool)
      lost.push(
        `cut only now: "${after.text.slice(0, 48)}" shows ${after.visible} of ${after.full} characters`,
      )
    worse += lost.length
    check(lost.length === 0, `${title}: ${view}`, lost.slice(0, 8).join(' | '))
  }
  info(
    `${title}: ${compared} cut texts compared, ${whole} of the earlier ones are whole now; ${worse} show less`,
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
