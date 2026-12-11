// The time range beyond 24 hours, as a viewer (APIARY#4091, dashboard #417):
// All time lists payloads older than 24 hours, and the oldest one in the
// inventory is reachable through "Load older payloads"; a custom span limits the
// count; the analysis results show a run older than 24 hours under All time and
// not under the default window.
//
//   BETA_URL=… BETA_STORAGE_STATE=… OLDEST_PAYLOAD=<sha256 prefix> OLD_RUN_HASH=<sha256 prefix>
//     [CUSTOM_RANGE=2026-10-18T00:00Z..2026-10-19T00:00Z] bun e2e/live/time-range-all.ts
import {
  ERROR_TITLES,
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

const oldest = process.env.OLDEST_PAYLOAD?.trim()
const oldRun = process.env.OLD_RUN_HASH?.trim()
// An hour around the oldest payload (2026-10-18 18:36Z): few rows, so it sits on the first page.
const custom =
  process.env.CUSTOM_RANGE?.trim() || '2026-10-18T18:00Z..2026-10-18T19:00Z'
if (!oldest || !oldRun) {
  console.log(
    'OLDEST_PAYLOAD and OLD_RUN_HASH must be set (hash prefixes; see the evidence folder)',
  )
  process.exit(2)
}

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

const open = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 20_000)
  await requireSession(page, browser)
  return page.evaluate(() => document.body.innerText)
}
// "Showing 100 of 3,321 payloads": the shown and the matching counts.
const shownOf = (text: string) => {
  const match = text.match(/Showing ([\d,]+) of ([\d,]+) payloads/)
  return match
    ? {
        shown: Number(match[1].replace(/,/g, '')),
        total: Number(match[2].replace(/,/g, '')),
      }
    : undefined
}

// Payloads, the default 24-hour window.
let text = await open('/payloads')
const day = shownOf(text)
check(
  day !== undefined,
  'the payloads list shows its count (24 hours)',
  day ? '' : 'no "Showing … of … payloads" line',
)
const errorTitle = ERROR_TITLES.find((title) => text.includes(title))
check(!errorTitle, 'the payloads list loads', errorTitle ?? '')

// All time: more payloads than the day, and paging reaches the oldest one.
text = await open('/payloads?range=all')
const all = shownOf(text)
check(
  all !== undefined && day !== undefined && all.total > day.total,
  'All time lists more payloads than the last 24 hours',
  `all=${all?.total} day=${day?.total}`,
)
info(`payloads: last 24 hours ${day?.total}, all time ${all?.total}`)
let clicks = 0
for (; clicks < 200; clicks++) {
  const more = page.getByRole('button', { name: 'Load older payloads' })
  if ((await more.count()) === 0) break
  await more.first().click()
  await page.waitForFunction(
    () => !document.body.innerText.includes('Loading older payloads'),
    undefined,
    { timeout: 60_000 },
  )
  await settle(page, 5_000)
}
text = await page.evaluate(() => document.body.innerText)
const reached = shownOf(text)
check(
  reached !== undefined && reached.shown === reached.total,
  'paging loads every payload in the inventory',
  `shown=${reached?.shown} total=${reached?.total} after ${clicks} pages`,
)
await page.screenshot({
  path: shot('payloads-all-time-oldest'),
  fullPage: false,
})

// A custom span: a count inside the span, below the whole inventory.
text = await open(`/payloads?range=${encodeURIComponent(custom)}`)
const span = shownOf(text)
check(
  span !== undefined && span.total > 0 && span.total < (all?.total ?? 0),
  `a custom span limits the count (${custom})`,
  `span=${span?.total} all=${all?.total}`,
)
info(`payloads in ${custom}: ${span?.total}`)
// The oldest payload is on the span's first page (few rows: no paging needed to see it).
check(
  text.includes(oldest.slice(0, 16)),
  'the oldest payload is listed, reachable on its page',
  `no row for ${oldest.slice(0, 16)}`,
)
await page.screenshot({ path: shot('payloads-custom-span'), fullPage: false })

// Analysis results: the default is All time, so a run from two days ago shows;
// an explicit last 24 hours does not.
text = await open('/payload-workbench/results?tab=ghidra')
check(
  !ERROR_TITLES.find((title) => text.includes(title)),
  'the results page loads on its default (All time)',
)
check(
  text.includes(oldRun.slice(0, 16)),
  'the default (All time) shows the run older than 24 hours',
  `no row for ${oldRun.slice(0, 16)}`,
)
text = await open('/payload-workbench/results?tab=ghidra&range=24h')
check(
  !ERROR_TITLES.find((title) => text.includes(title)),
  'the results page loads for the last 24 hours',
)
check(
  !text.includes(oldRun.slice(0, 16)),
  'the last 24 hours does not show the run from two days ago',
)
text = await open('/payload-workbench/results?tab=ghidra&range=all')
check(
  text.includes(oldRun.slice(0, 16)),
  'All time shows the run older than 24 hours',
  `no row for ${oldRun.slice(0, 16)}`,
)
await page.screenshot({ path: shot('results-all-time'), fullPage: true })

await done(browser)
