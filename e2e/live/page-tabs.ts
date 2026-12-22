// Long pages split into tabs (apiary-dashboard#450), as a viewer. Read-only.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [STATIC_SAMPLE=<sha256>] [REVDECK_SAMPLE=<sha256>]
//     bun e2e/live/page-tabs.ts
//
// Per page, on a desktop and on a phone:
// 1. Every address from before the split opens the tab with what it showed.
// 2. Every tab opens from the bar (on the phone from the menu that names the
//    view), shows its own content and nothing of the others', and is in the
//    URL, so a reload keeps it.
// 3. No sideways scrolling, no page error.
import {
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

const STATIC =
  process.env.STATIC_SAMPLE?.trim() ||
  '4293c1d8574dc87c58360d6bac3daa182f64f7785c9d41da5e0741d2b1817fc7'
const REVDECK =
  process.env.REVDECK_SAMPLE?.trim() ||
  '12013662c71da69de977c04cd7021f13a70cf7bed4ca6c82acbc100464d4b0ef'

/** A tab: its name in the bar, its address, and a text only it shows. */
type Tab = { name: string; path: string; shows: string | RegExp }
type Family = {
  id: string
  tabs: Tab[]
  /** Older addresses, and the index of the tab each opens. */
  old?: Array<[string, number]>
  /** The entry in the bar that lists the tabs, when they are its sections. */
  under?: string
}
const FAMILIES: Family[] = [
  {
    id: 'detections',
    tabs: [
      { name: 'Rules', path: '/detections', shows: 'Source, licence' },
      {
        name: 'Hits',
        path: '/detections?view=hits',
        shows: 'Newest detections',
      },
    ],
    old: [
      ['/detections?range=7d', 0],
      ['/detections?level=high', 0],
    ],
  },
  {
    id: 'health',
    tabs: [
      { name: 'Sources', path: '/source-health', shows: 'Per-sensor feeds' },
      {
        name: 'Pipeline',
        path: '/source-health?view=pipeline',
        shows: 'Ingestion freshness',
      },
      {
        name: 'Rule feeds',
        path: '/source-health?view=feeds',
        shows: /Upstream rule and knowledge feeds/,
      },
    ],
  },
  {
    id: 'topology',
    tabs: [
      { name: 'Flow', path: '/topology', shows: 'How a byte flows' },
      {
        name: 'Exposure',
        path: '/topology?view=exposure',
        shows: 'Ports (public → host)',
      },
      {
        name: 'Containers',
        path: '/topology?view=containers',
        shows: 'Runtime containers',
      },
    ],
  },
  {
    id: 'static',
    under: 'Static',
    tabs: [
      {
        name: 'Findings',
        path: `/payloads/${STATIC}/static`,
        shows: /^Rule matches/,
      },
      {
        name: 'Bytes',
        path: `/payloads/${STATIC}/static?section=bytes`,
        shows: 'SHA-1',
      },
      {
        name: 'Strings',
        path: `/payloads/${STATIC}/static?section=strings`,
        shows: /of [\d,]+ strings/,
      },
    ],
    old: [[`/payloads/${STATIC}/static?strings_page=2`, 2]],
  },
  {
    id: 'revdeck',
    under: 'RevDeck',
    tabs: [
      {
        name: 'Verdict',
        path: `/payloads/${REVDECK}/revdeck`,
        shows: 'Workflow verdict',
      },
      {
        name: 'Steps',
        path: `/payloads/${REVDECK}/revdeck?section=steps`,
        shows: /Next steps|This run has no follow-up steps/,
      },
      {
        name: 'Conversation',
        path: `/payloads/${REVDECK}/revdeck?section=conversation`,
        shows: /messages · \d+ tool calls/,
      },
    ],
    old: [[`/revdeck/${REVDECK}`, 0]],
  },
]

const browser = await launch()
for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  const context = await signedIn(browser, { viewport })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  const main = page.getByRole('main')
  const open = async (path: string) => {
    await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
    await requireSession(page, browser)
    await settle(page, 25_000)
  }
  /** Which tabs' own text the page shows. */
  const shown = async (family: Family, wanted: number) => {
    await main
      .getByText(family.tabs[wanted].shows)
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => undefined)
    const counts = await Promise.all(
      family.tabs.map((tab) => main.getByText(tab.shows).count()),
    )
    return family.tabs.filter((_, i) => counts[i] > 0).map((tab) => tab.name)
  }
  const choose = async (family: Family, tab: Tab) => {
    if (device === 'phone') {
      // The button names the current view; its menu lists the others.
      const button = page.locator('[aria-haspopup="menu"]:visible', {
        hasText: new RegExp(
          [...family.tabs.map((t) => t.name), family.under]
            .filter(Boolean)
            .join('|'),
        ),
      })
      await button.first().click()
      if (family.under)
        await page
          .getByRole('menuitem', { name: new RegExp(`^${family.under}`) })
          .first()
          .click()
      await page
        .getByRole('menuitem', { name: new RegExp(`^${tab.name}`) })
        .last()
        .click()
      return
    }
    if (family.under) {
      // Sections open from the tab's own menu.
      await page
        .getByRole('button', { name: family.under, exact: true })
        .first()
        .click()
      await page
        .getByRole('menuitem', { name: new RegExp(`^${tab.name}`) })
        .first()
        .click()
      return
    }
    await page
      .getByRole('navigation')
      .getByRole('link', { name: tab.name, exact: true })
      .first()
      .click()
  }

  for (const family of FAMILIES) {
    const label = `${device}, ${family.id}`
    for (const [path, index] of family.old ?? []) {
      await open(path)
      const names = await shown(family, index)
      check(
        names.join() === family.tabs[index].name,
        `${label}: an older address opens ${family.tabs[index].name}`,
        `${path.replace(/[0-9a-f]{64}/, '<sha>')} shows ${names.join(', ') || 'none'}`,
      )
    }
    await open(family.tabs[0].path)
    const heights: string[] = []
    for (const index of [1, 2, 0].filter((i) => i in family.tabs)) {
      const tab = family.tabs[index]
      const clicked = await choose(family, tab).then(
        () => '',
        (e: unknown) => String(e).split('\n')[0],
      )
      const names = await shown(family, index)
      const want = new URL(`${base}${tab.path}`)
      const now = new URL(page.url())
      check(
        clicked === '' &&
          names.join() === tab.name &&
          ['view', 'section'].every(
            (key) => now.searchParams.get(key) === want.searchParams.get(key),
          ),
        `${label}: ${tab.name} opens and shows only its own content`,
        clicked || `shows ${names.join(', ') || 'none'} at ${now.search}`,
      )
      await settle(page, 15_000)
      const size = await page.evaluate(() => {
        // The page scrolls in a container inside main.
        const inside = document.querySelectorAll('[role=main] *, main *')
        return {
          tall: Math.max(
            document.documentElement.scrollHeight,
            ...[...inside].map((el) =>
              el.clientHeight > 300 &&
              /auto|scroll/.test(getComputedStyle(el).overflowY)
                ? el.scrollHeight
                : 0,
            ),
          ),
          wide: document.documentElement.scrollWidth - window.innerWidth,
        }
      })
      heights.push(`${tab.name} ${(size.tall / viewport.height).toFixed(1)}`)
      check(size.wide <= 0, `${label}: ${tab.name} does not scroll sideways`)
      await page.screenshot({
        path: shot(`tabs-${family.id}-${tab.name.replace(' ', '-')}-${device}`),
      })
    }
    info(`${label}: screens per tab: ${heights.join(', ')}`)
  }
  // One rule's page is its hits, with or without the tab in the address.
  await open('/detections?range=30d')
  const rule = main.locator('a[href*="/detections?rule="]').first()
  const listed = await rule.waitFor({ timeout: 30_000 }).then(
    () => true,
    () => false,
  )
  if (listed) {
    const href = (await rule.getAttribute('href')) ?? ''
    await open(href)
    const hits = main.getByText('Hits of this rule').first()
    check(
      await hits.waitFor({ timeout: 30_000 }).then(
        () => true,
        () => false,
      ),
      `${device}: a link to one rule opens its hits`,
    )
  } else info(`${device}: no rule has hits, so its page was not opened`)
  check(errors.length === 0, `${device}: no page error`, errors.join(' | '))
  await context.close()
}
await done(browser)
