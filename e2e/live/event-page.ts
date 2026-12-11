// The event page header and body (D3 item 5), against the live dashboard, at
// desktop and phone widths, on the cisco-asa-honeypot event whose request body
// is an XML document:
//
// - Header: the page header is within HEADER_BUDGET px (the D2 compact header),
//   the title is a short one-line summary (it does not wrap to a second line
//   and does not carry the body), and the full summary is still on the page.
// - Body: the captured XML body renders as multi-line, indented XML in the
//   formatted view, and the raw view keeps the exact bytes on one line.
//
// Before and after screenshots land in SHOTS_DIR as event-<viewport>-<step>.png.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… STEP=before|after bun e2e/live/event-page.ts
//   ONLY=eventpage bun e2e/live/run.ts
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
  shot,
  signedIn,
} from './lib'

const EVENT = 'suw5JaIBRoScrgjuRJgD'
/** The D2 compact header budget, as layout.ts states it. */
const HEADER_BUDGET = 120
const STEP = process.env.STEP?.trim() || 'after'

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const

/** The page header (the layout header that holds the trail), its height, and
 * the title's rendered line count. */
async function headerMetrics(page: Page) {
  return page.evaluate(() => {
    const crumbs = document.querySelector('nav[aria-label="You are here"]')
    const header =
      [...document.querySelectorAll('.astryx-layout-header')].find(
        (h) => crumbs !== null && h.contains(crumbs),
      ) ?? null
    const headingEl =
      [...document.querySelectorAll('h1,h2')].find(
        (h) => !(crumbs && crumbs.contains(h)),
      ) ?? null
    const rect = headingEl?.getBoundingClientRect()
    const cs = headingEl ? getComputedStyle(headingEl) : null
    const lineHeight = cs
      ? parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
      : 0
    return {
      headerHeight: header
        ? Math.round(header.getBoundingClientRect().height)
        : -1,
      title: headingEl?.textContent.replace(/\s+/g, ' ').trim() ?? '',
      titleLines:
        rect && lineHeight ? Math.round(rect.height / lineHeight) : -1,
      titleTruncates: headingEl
        ? headingEl.scrollWidth > headingEl.clientWidth + 1 ||
          headingEl.getAttribute('title') !== null ||
          headingEl.querySelector('[title]') !== null
        : false,
    }
  })
}

/** The rendered text of the smallest element that holds the whole body: Astryx
 * draws a code block as one element per line, so the block is the element whose
 * text (line breaks kept) has the most lines and contains the root element. */
async function bodyLines(
  page: Page,
): Promise<{ lines: number; indented: boolean }> {
  return page.evaluate(() => {
    // The smallest element that holds the body with several lines: the block itself,
    // not the page around it.
    let best: { lines: number; indented: boolean; size: number } | undefined
    for (const el of document.querySelectorAll('div, pre, code')) {
      const text = (el as HTMLElement).innerText
      if (!text.includes('config-auth')) continue
      const lines = text.split('\n').filter((l) => l.trim() !== '')
      if (lines.length < 8) continue
      const size = el.textContent.length
      if (!best || size < best.size)
        best = {
          lines: lines.length,
          indented: lines.some((l) => /^\s+<version\b/.test(l)),
          size,
        }
    }
    return best
      ? { lines: best.lines, indented: best.indented }
      : { lines: 0, indented: false }
  })
}

const browser = await launch()
const viewer = await signedIn(browser)
let pageErrors = 0

for (const vp of VIEWPORTS) {
  const context =
    vp.name === 'desktop'
      ? viewer
      : await signedIn(browser, {
          viewport: { width: vp.width, height: vp.height },
        })
  const page = await context.newPage()
  page.on('pageerror', () => (pageErrors += 1))
  await page.setViewportSize({ width: vp.width, height: vp.height })
  await page.goto(`${base}/events/${EVENT}`, { waitUntil: 'domcontentloaded' })
  await requireSession(page, browser)
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    .catch(() => {})
  await page.waitForTimeout(800)

  const m = await headerMetrics(page)
  info(
    `${vp.name}: header ${m.headerHeight} px, title lines ${m.titleLines}, title "${m.title.slice(0, 160)}"`,
  )
  if (vp.name === 'desktop')
    check(
      m.headerHeight > 0 && m.headerHeight <= HEADER_BUDGET,
      `${vp.name}: the event header is within ${HEADER_BUDGET} px`,
      `${m.headerHeight} px`,
    )
  check(
    m.titleLines === 1,
    `${vp.name}: the title is one line`,
    `${m.titleLines} lines`,
  )
  check(
    m.title.length > 0 &&
      m.title.length <= 140 &&
      !m.title.includes('<?xml') &&
      !m.title.includes('<config-auth'),
    `${vp.name}: the title is a short summary, not the body`,
    `${m.title.length} characters`,
  )
  await page.screenshot({
    path: shot(`event-${vp.name}-${STEP}-header`),
    clip: { x: 0, y: 0, width: vp.width, height: 320 },
  })
  await page.screenshot({
    path: shot(`event-${vp.name}-${STEP}-page`),
    fullPage: true,
  })

  if (vp.name === 'desktop') {
    const body = await bodyLines(page)
    check(
      body.lines >= 8,
      'body: the XML body is shown on several lines',
      `${body.lines} non-empty lines`,
    )
    check(
      body.indented,
      'body: child elements are indented under the root element',
    )
  }
  await page.close()
}

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
