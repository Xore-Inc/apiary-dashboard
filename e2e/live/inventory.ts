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
//       every item of the first list that the second does not show, per page
//       and width. Exit 1 when one is missing.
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
type Inventory = {
  palette: string
  pages: Record<string, string>
  /** `${page} @ ${width}` -> kind -> items */
  seen: Record<string, Items>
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
  const text = (el: Element) =>
    (el.getAttribute('aria-label') ?? el.textContent)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160)
  const all = (selector: string) =>
    [...document.querySelectorAll(selector)].filter(visible)
  // A value changes from one look at live data to the next; what must stay
  // is that the thing is there. So addresses, hashes, ids and numbers in a
  // link are reduced to their shape.
  const shape = (href: string) =>
    href
      .replace(/^https?:\/\/[^/]+/, '')
      .replace(/[0-9a-f]{16,}/gi, ':hash')
      .replace(/\b\d{1,3}(\.\d{1,3}){3}(\/\d+)?\b/g, ':ip')
      .replace(/%[0-9A-F]{2}/gi, '~')
      .replace(/=[^&]*/g, '=…')
      .replace(/\/[^/?#]*\d[^/?#]*/g, '/:id')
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
  for (const [name, path] of Object.entries(pages)) {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 })
      await visit(page, path)
      await withPalette()
      seen[`${name} @ ${width}`] = await page.evaluate(collect)
      await page.screenshot({
        path: shot(`${out}-${name}-${width}`),
        fullPage: true,
      })
    }
  }
  const inventory: Inventory = { palette: palette || 'own', pages, seen }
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

function compare() {
  if (!existsSync(LISTS.before) || !existsSync(LISTS.after)) {
    console.log('SKIP record both lists first (record before, record after)')
    process.exit(2)
  }
  const before = JSON.parse(readFileSync(LISTS.before, 'utf8')) as Inventory
  const after = JSON.parse(readFileSync(LISTS.after, 'utf8')) as Inventory
  let items = 0
  let missing = 0
  for (const [view, kinds] of Object.entries(before.seen)) {
    const now = Object.hasOwn(after.seen, view) ? after.seen[view] : {}
    const listOf = (kind: string) => (Object.hasOwn(now, kind) ? now[kind] : [])
    const gone: string[] = []
    for (const [kind, list] of Object.entries(kinds)) {
      if (kind === 'counts') {
        for (const entry of list) {
          const [key, value] = entry.split('=')
          const current = listOf('counts')
            .find((c) => c.startsWith(`${key}=`))
            ?.split('=')[1]
          items++
          if (Number(current ?? 0) < Number(value))
            gone.push(`${key}: ${value} before, ${current ?? 0} now`)
        }
        continue
      }
      for (const item of list) {
        items++
        if (!listOf(kind).includes(item)) gone.push(`${kind}: ${item}`)
      }
    }
    missing += gone.length
    check(gone.length === 0, view, gone.slice(0, 12).join(' | '))
  }
  info(
    `${items} items in ${Object.keys(before.seen).length} views; ${missing} missing`,
  )
  process.exit(missing === 0 ? 0 : 1)
}

const [mode, which] = process.argv.slice(2)
if (mode === 'record' && isListName(which)) await record(which)
else if (mode === 'compare') compare()
else {
  console.log('usage: inventory.ts record before|after | compare')
  process.exit(2)
}
