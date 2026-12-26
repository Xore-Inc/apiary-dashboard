// From a finding to its source and back (APIARY#5328), against the live
// dashboard: one live alert of each kind that exists and one record of each
// kind of the trail. Every link a finding's page draws into its content must
// open a page that shows something, and no alert page may link a bare list or
// show one of our ids as a file checksum.
//
// Pictures of each alert page and record land in SHOTS_DIR, at desktop and
// phone width, light and dark.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/trail.ts
//   ONLY=trail bun e2e/live/run.ts
import type { Page } from 'playwright-core'
import {
  ERROR_TITLES,
  SKELETON,
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

/** The first part of an alert key names its kind (worker.rs). */
const ALERT_KINDS = [
  'llm-analysis:',
  'yara:',
  'sandbox:',
  'stale:',
  'log-stream-size:',
  'pipeline:',
  'ghidra:',
  'payload-capture:',
  'activity:',
  'cape:',
  'github-analysis:',
  'campaign:',
  'ot-command:',
]

/** A record of each trail kind: the list to take it from and its address. */
const RECORDS: Array<[string, string, RegExp]> = [
  ['llm-analysis', '/llm-analysis', /^\/llm-analysis\/[^/?]+$/],
  ['ml-anomaly', '/ml-anomalies', /^\/ml-anomalies\/[^/?]+$/],
  ['agent-campaign', '/agent-campaigns', /^\/agent-campaigns\/[^/?]+$/],
  ['campaign', '/campaigns', /^\/campaigns\/[^/?]+$/],
  ['attacker', '/attackers', /^\/identities\/[^/?]+$/],
  ['file', '/payloads', /^\/payloads\/[0-9a-f]{32,64}$/],
  ['event', '/events', /^\/events\/[^/?]+$/],
  ['session', '/recordings', /^\/sessions\/[^/?]+$/],
  ['source', '/sources', /^\/sources\/[^/?]+$/],
]

/** A page that is one thing by itself; every other one-part path is a list. */
const WHOLE_PAGES = ['/source-health', '/dead-letters']
const isBareList = (href: string) => {
  const [path, query] = href.split('?')
  return (
    !WHOLE_PAGES.includes(path) &&
    path.split('/').filter(Boolean).length < 2 &&
    !query
  )
}

/** How many links of one page are followed. */
const FOLLOW = 8

const open = async (page: Page, href: string) => {
  // The test machine's own network changes under a page load now and then.
  for (let tries = 1; ; tries++)
    try {
      await page.goto(base + href, { waitUntil: 'load', timeout: 90_000 })
      break
    } catch (error) {
      if (tries >= 5 || !String(error).includes('ERR_NETWORK_CHANGED'))
        throw error
      await page.waitForTimeout(3_000)
    }
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    .catch(() => {})
  await settle(page)
}

/** The links of the page's content: the menu and the trail of crumbs above
 * the title are the app's, not the finding's. */
const contentLinks = (page: Page) =>
  page.evaluate(() => {
    const region =
      document.querySelector('[role="main"], main') ?? document.body
    return [
      ...new Set(
        [...region.querySelectorAll('a[href^="/"]')]
          .filter((a) => !a.closest('nav'))
          .map((a) => a.getAttribute('href') ?? ''),
      ),
    ]
  })

/** Why the page shows nothing, or '' when it does show something. */
const emptiness = async (page: Page): Promise<string> => {
  const text = await page
    .locator('[role="main"], main')
    .first()
    .innerText()
    .catch(() => '')
  const error = ERROR_TITLES.find((title) => text.includes(title))
  if (error) return error
  if (text.includes('Nothing to show')) return 'not found'
  if (text.includes('has no record for this')) return 'no record'
  return ''
}

/** The alert list's filter, which a slow read shows late. */
async function filterAlerts(page: Page, text: string) {
  const box = page.getByRole('textbox', { name: 'Filter alerts' })
  await box.waitFor({ timeout: 90_000 })
  await box.fill(text)
  await page.waitForTimeout(8_000)
  await settle(page)
}

async function follow(page: Page, from: string, links: string[]) {
  for (const href of links.slice(0, FOLLOW)) {
    await open(page, href)
    const why = await emptiness(page)
    check(
      why === '',
      `${from} -> a link opens a page`,
      why && `${href}: ${why}`,
    )
  }
}

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()
await open(page, '/alerts')
await requireSession(page, browser)

for (const kind of ALERT_KINDS) {
  let href = ''
  for (const view of ['', '?view=acknowledged']) {
    await open(page, `/alerts${view}`)
    await filterAlerts(page, kind)
    href =
      (await contentLinks(page)).find((h) =>
        h.startsWith(`/alerts/${encodeURIComponent(kind)}`),
      ) ?? ''
    if (href) break
  }
  if (!href) {
    info(`no live alert of kind ${kind}`)
    continue
  }
  await open(page, href)
  const why = await emptiness(page)
  check(why === '', `alert ${kind} opens`, why)
  await page.screenshot({ path: shot(`alert-${kind}`), fullPage: true })
  const links = await contentLinks(page)
  check(
    !links.some(isBareList),
    `alert ${kind} links no bare list`,
    links.filter(isBareList).join(' '),
  )
  // A file's page is a file's: our analysis ids are not checksums.
  const key = decodeURIComponent(href.slice('/alerts/'.length))
  if (key.startsWith('llm-analysis:')) {
    const id = key.slice(key.lastIndexOf(':') + 1)
    check(
      !links.some((h) => h.startsWith(`/payloads/${id}`)),
      `alert ${kind} shows no analysis id as a file`,
    )
  }
  // A result's page names what it rests on and leads back to the alert.
  const finding = links.find((h) =>
    /^\/(llm-analysis|payload-analysis|payloads)\//.test(h),
  )
  const named = page.getByRole('link', { name: /Open the finding/ })
  await open(page, href)
  const result = (await named.count())
    ? await named.first().getAttribute('href')
    : finding
  if (result && /^\/(llm-analysis|payload-analysis|payloads)\//.test(result)) {
    await open(page, result)
    check(
      (await contentLinks(page)).includes(href),
      `alert ${kind} is linked back by its result page`,
      result,
    )
  }
  await follow(
    page,
    `alert ${kind}`,
    links.filter((h) => !h.startsWith('/alerts/')),
  )
}

for (const [kind, list, pattern] of RECORDS) {
  await open(page, list)
  const href = (await contentLinks(page)).find((h) => pattern.test(h))
  if (!href) {
    info(`no live record of kind ${kind}`)
    continue
  }
  await open(page, href)
  const why = await emptiness(page)
  check(why === '', `${kind} opens with its trail`, why)
  const text = await page.locator('[role="main"], main').first().innerText()
  check(
    text.includes('Findings that name this') ||
      text.includes('has no trail for this record'),
    `${kind} says what names it`,
  )
  await page.screenshot({ path: shot(`record-${kind}`), fullPage: true })
  await follow(
    page,
    kind,
    (await contentLinks(page)).filter((h) => h !== href),
  )
}

// The first screen of the model's alert at both widths, light and dark.
await open(page, '/alerts')
await filterAlerts(page, 'llm-analysis:')
const sample = (await contentLinks(page)).find((h) =>
  h.startsWith('/alerts/llm-analysis'),
)
if (sample)
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ])
    for (const colorScheme of ['light', 'dark'] as const) {
      const look = await signedIn(browser, {
        viewport: { width, height },
        colorScheme,
      })
      const view = await look.newPage()
      await open(view, sample)
      await view.screenshot({
        path: shot(`first-screen-${width}-${colorScheme}`),
      })
      await look.close()
    }

await done(browser)
