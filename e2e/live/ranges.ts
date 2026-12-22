// The range control on the overview and the alert list, as a viewer (APIARY#426):
// the overview's event count grows with the window (24 hours, 7 days, All time),
// a custom span gives a count between them and is captioned with its span, and
// the alert list pages to the oldest alert of a window of a few pages.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [SPAN=2026-11-01T00:00Z..2026-11-08T00:00Z] bun e2e/live/ranges.ts
//     SPAN defaults to the day ending an hour ago, so it always has events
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

/** The `hours` up to an hour ago, as the range control writes a custom span. */
const spanOf = (hours: number) => {
  const minute = (at: number) => `${new Date(at).toISOString().slice(0, 16)}Z`
  const end = Date.now() - 3_600_000
  return `${minute(end - hours * 3_600_000)}..${minute(end)}`
}
const span = process.env.SPAN?.trim() || spanOf(24)

// "29.1M", "40.4K", "3,321": the tile's compact figure as a number.
const parseCompact = (value: string): number => {
  const match = value.trim().match(/^([\d,]*\.?\d+)\s*([KMB]?)$/)
  if (!match) return NaN
  const magnitude = Number(match[1].replace(/,/g, ''))
  return (
    magnitude *
    ({ '': 1, K: 1e3, M: 1e6, B: 1e9 } as Record<string, number>)[match[2]]
  )
}
// The Events tile: its value, and the caption on the line after its change.
const eventsTile = (
  text: string,
): { value: number; caption: string } | undefined => {
  const match = text.match(
    /\nEvents\n([\d.,]+[KMB]?)\n(?:[-+]?[\d.]+%\n)?([^\n]+)/,
  )
  return match
    ? { value: parseCompact(match[1]), caption: match[2].trim() }
    : undefined
}

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

const open = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 30_000)
  await requireSession(page, browser)
  return page.evaluate(() => document.body.innerText)
}

// 1. The overview's events over three windows: they grow with the window.
const day = eventsTile(await open('/?range=24h'))
const week = eventsTile(await open('/?range=7d'))
const everything = eventsTile(await open('/?range=all'))
check(
  day !== undefined && week !== undefined && everything !== undefined,
  'the overview shows its events tile for each window',
  `${day?.value} ${week?.value} ${everything?.value}`,
)
info(
  `events: 24h ${day?.value} (${day?.caption}); 7d ${week?.value} (${week?.caption}); all ${everything?.value} (${everything?.caption})`,
)
if (day && week && everything) {
  check(
    day.value <= week.value && week.value <= everything.value,
    'the event count grows from 24 hours to 7 days to All time',
    `${day.value} <= ${week.value} <= ${everything.value}`,
  )
  check(
    week.caption.startsWith('Last 7 days'),
    'the 7-day tile says it is the last 7 days',
    week.caption,
  )
  check(
    everything.caption.startsWith('All time'),
    'the All time tile says so',
    everything.caption,
  )
}

// 2. A custom span: its own count, captioned with the span.
const custom = eventsTile(await open(`/?range=${encodeURIComponent(span)}`))
check(
  custom !== undefined && custom.value > 0,
  'a custom span shows its events count',
  custom ? `${custom.value} (${custom.caption})` : 'no tile',
)
check(
  custom !== undefined && custom.caption.includes(' to '),
  'the custom span is captioned with its two ends',
  custom?.caption ?? '',
)
if (custom && week && everything) {
  check(
    custom.value <= everything.value,
    'the custom span is within All time',
    `${custom.value} <= ${everything.value}`,
  )
}
await page.screenshot({ path: shot('overview-custom-span'), fullPage: false })

// 3. The alert list. All time says how many there are; paging to the oldest is
// proved on a window of a few pages (All time had about 92,000 in December).
const shownOf = (value: string) => {
  const match = value.match(/Showing ([\d,]+) of ([\d,]+) alerts/)
  return match
    ? {
        shown: Number(match[1].replace(/,/g, '')),
        total: Number(match[2].replace(/,/g, '')),
      }
    : undefined
}
const allTime = shownOf(await open('/alerts?range=all'))
check(
  allTime !== undefined,
  'the alert list shows its count (All time)',
  allTime ? `${allTime.shown} of ${allTime.total}` : 'no count line',
)
let first: ReturnType<typeof shownOf>
for (const hours of [1, 3, 6, 12, 24, 72, 168]) {
  first = shownOf(
    await open(`/alerts?range=${encodeURIComponent(spanOf(hours))}`),
  )
  if (first && first.total > first.shown) break
}
check(
  first !== undefined && first.total > first.shown,
  'a window has more alerts than one page',
  first ? `first page ${first.shown} of ${first.total}` : 'no count line',
)
const countNow = () =>
  page.evaluate(() => {
    const match = document.body.innerText.match(
      /Showing ([\d,]+) of [\d,]+ alerts/,
    )
    return match ? Number(match[1].replace(/,/g, '')) : -1
  })
let clicks = 0
for (; clicks < 400; clicks++) {
  // Wait out an older page in flight, so the button's label is the idle one.
  await page.waitForFunction(
    () => !document.body.innerText.includes('Loading older alerts'),
    undefined,
    { timeout: 120_000 },
  )
  const more = page.getByRole('button', { name: 'Load older alerts' })
  if ((await more.count()) === 0) break
  const before = await countNow()
  await more.first().click()
  // Done when the list has grown: each page adds up to 100 alerts.
  await page.waitForFunction(
    (n) => {
      const match = document.body.innerText.match(
        /Showing ([\d,]+) of [\d,]+ alerts/,
      )
      return !!match && Number(match[1].replace(/,/g, '')) > n
    },
    before,
    { timeout: 120_000 },
  )
}
const end = shownOf(await page.evaluate(() => document.body.innerText))
check(
  end !== undefined &&
    end.shown === end.total &&
    first !== undefined &&
    end.total === first.total,
  'paging reaches the oldest alert: every alert of the window is listed',
  `shown ${end?.shown} of ${end?.total} after ${clicks} pages`,
)
await page.screenshot({ path: shot('alerts-window-oldest'), fullPage: false })

await done(browser)
