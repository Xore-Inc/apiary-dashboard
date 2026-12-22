// The layout fixes (D2), against the live dashboard, at desktop and phone
// widths:
//
// Related: no two text boxes of the event page's Related panel overlap, and
// none runs past the panel's edge (a flow's note once ran over the next
// column's campaign).
//
// Header: the page header is compact. On the overview it stays under
// HEADER_BUDGET px (the title, its description and the trail, nothing else),
// and the trail does not repeat the page's own name beside the title.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/layout.ts
//   ONLY=layout bun e2e/live/run.ts
import type { Page } from 'playwright-core'
import {
  SKELETON,
  base,
  check,
  done,
  fail,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

/** A stored event: found in the live data by run.ts (samples.ts). */
const EVENT = process.env.RECENT_EVENT?.trim() ?? ''
if (!EVENT) {
  console.log('SKIP RECENT_EVENT is unset (bun e2e/live/samples.ts finds one)')
  process.exit(2)
}
/** The overview's header at 1440 wide, from its top edge to its bottom edge,
 * measured after this change at 101 px (it was 137 px): the Layout's 24 px top
 * padding, the trail, one title line, the bottom padding. The 120 px budget
 * leaves room for the description to wrap to a second line. A header over
 * budget means a second title line or a toolbar has crept into the shared
 * frame. */
const HEADER_BUDGET = 120

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const

/** Text boxes that overlap one another inside the panel titled `title`, and
 * the ones that run past its right edge. */
async function relatedLayout(page: Page, title: string) {
  return page.evaluate((heading) => {
    const h = [...document.querySelectorAll('h3')].find(
      (e) => e.textContent.trim() === heading,
    )
    const panel =
      h?.closest('[class*="card" i]') ?? h?.parentElement?.parentElement
    if (!panel)
      return {
        found: false,
        overlaps: [] as string[],
        escapes: [] as string[],
        boxes: 0,
      }
    const panelRect = panel.getBoundingClientRect()
    const boxes = [...panel.querySelectorAll('*')]
      .filter((el) =>
        [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        ),
      )
      .map((el) => ({
        el,
        r: el.getBoundingClientRect(),
        text: el.textContent.trim().slice(0, 48),
      }))
      .filter((b) => b.r.width > 0 && b.r.height > 0)
    const overlaps: string[] = []
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue
        const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (ix > 2 && iy > 2) overlaps.push(`"${a.text}" over "${b.text}"`)
      }
    const escapes = boxes
      .filter((b) => b.r.right > panelRect.right + 1)
      .map((b) => `"${b.text}"`)
    return { found: true, overlaps, escapes, boxes: boxes.length }
  }, title)
}

const browser = await launch()
const context = await signedIn(browser)
const pageErrors: string[] = []

for (const vp of VIEWPORTS) {
  const page = await context.newPage()
  await page.setViewportSize({ width: vp.width, height: vp.height })
  page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))

  // ---- Related: the event page -------------------------------------------
  await page.goto(`${base}/events/${EVENT}`, { waitUntil: 'domcontentloaded' })
  await requireSession(page, browser)
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    .catch(() => {})
  const heading = page.getByRole('heading', { name: 'Related, last 7 days' })
  await heading.waitFor({ timeout: 60_000 })
  // The groups arrive from the backend after the rest of the page: wait for
  // the panel's own skeletons to go.
  await page
    .waitForFunction(
      () => {
        const h = [...document.querySelectorAll('h3')].find(
          (e) => e.textContent.trim() === 'Related, last 7 days',
        )
        const panel =
          h?.closest('[class*="card" i]') ?? h?.parentElement?.parentElement
        return (
          !!panel &&
          panel.querySelectorAll('[class*="skeleton" i]').length === 0 &&
          panel.textContent.includes('Network flows')
        )
      },
      undefined,
      { timeout: 60_000 },
    )
    .catch(() => {})
  await heading.scrollIntoViewIfNeeded()
  await settle(page)
  const related = await relatedLayout(page, 'Related, last 7 days')
  check(
    related.found && related.boxes > 0,
    `${vp.name}: related panel has text`,
    `${related.boxes} text boxes`,
  )
  check(
    related.overlaps.length === 0,
    `${vp.name}: related panel has no overlapping text`,
    related.overlaps.slice(0, 3).join('; '),
  )
  check(
    related.escapes.length === 0,
    `${vp.name}: related text stays inside its panel`,
    related.escapes.slice(0, 3).join('; '),
  )
  await page.screenshot({ path: shot(`layout-related-${vp.name}`) })

  const scrollsSideways = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  )
  check(!scrollsSideways, `${vp.name}: the event page does not scroll sideways`)

  // ---- Header: the overview ----------------------------------------------
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    .catch(() => {})
  await settle(page)
  // The header's title row arrives after the skeletons are gone: wait until
  // the page's own header has its full height, then let it settle.
  await page
    .waitForFunction(
      () => {
        const crumbs = document.querySelector('nav[aria-label="You are here"]')
        const el = [...document.querySelectorAll('.astryx-layout-header')].find(
          (h) => crumbs !== null && h.contains(crumbs),
        )
        return el !== undefined && el.getBoundingClientRect().height > 60
      },
      undefined,
      { timeout: 30_000 },
    )
    .catch(() => {})
  await page.waitForTimeout(800)
  const header = await page.evaluate(() => {
    // The page's own header: the layout header that holds its trail (the shell has one too).
    const crumbs = document.querySelector('nav[aria-label="You are here"]')
    const el =
      [...document.querySelectorAll('.astryx-layout-header')].find(
        (h) => crumbs && h.contains(crumbs),
      ) ?? null
    const title = document.querySelector('h1, h2')?.textContent.trim() ?? ''
    return {
      height: el ? Math.round(el.getBoundingClientRect().height) : -1,
      crumbs: (crumbs?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      title,
    }
  })
  info(
    `${vp.name}: overview header ${header.height} px, trail "${header.crumbs}", title "${header.title}"`,
  )
  if (vp.name === 'desktop')
    check(
      header.height > 0 && header.height <= HEADER_BUDGET,
      `${vp.name}: the overview header is within ${HEADER_BUDGET} px`,
      `${header.height} px`,
    )
  check(
    !header.crumbs.endsWith(header.title) || header.title === '',
    `${vp.name}: the trail does not repeat the title`,
    header.crumbs,
  )
  await page.screenshot({ path: shot(`layout-header-${vp.name}`) })
  await page.close()
}

info(`page errors=${pageErrors.length}`)
for (const e of pageErrors) fail('uncaught page error', e)
await done(browser)
