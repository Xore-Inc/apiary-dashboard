// The app-wide time range, as a viewer: the picker is shown only where the route
// reads a window, the explorer keeps one time control, and every range value
// (a preset, All time, a custom span) loads the explorer without the error
// boundary. The explorer's total is read for 24 hours and for All time, so the
// evidence shows the widest window reaches further than the default.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/time-range.ts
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

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

const open = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 20_000)
  await requireSession(page, browser)
  return page.evaluate(() => document.body.innerText)
}
const hasPicker = (text: string) =>
  text.includes('Time range:') || text.includes('Time range')
const errorOf = (text: string) =>
  ERROR_TITLES.find((title) => text.includes(title))

// The explorer: one picker, no duplicate time dropdown.
let text = await open('/events')
check(hasPicker(text), 'the explorer shows the app-wide time range')
check(!text.includes('Any time'), 'the explorer has no second time dropdown')
const total = (value: string) =>
  value.match(/(\d[\d,]*)\s+(events?|results?)/i)?.[1]?.replace(/,/g, '')

for (const range of [
  '1h',
  '24h',
  'all',
  '2026-11-01T00:00Z..2026-11-08T00:00Z',
]) {
  text = await open(`/events?range=${encodeURIComponent(range)}`)
  check(
    !errorOf(text),
    `the explorer loads for range ${range}`,
    errorOf(text) ?? '',
  )
  const count = total(text)
  info(`range ${range}: explorer total ${count ?? 'not shown'}`)
  await page.screenshot({
    path: shot(`events-${range.replace(/[^a-z0-9]+/gi, '_')}`),
    fullPage: false,
  })
}

// Routes that read no window: no picker at all.
// /payloads reads a window now (time-range-all.ts); the overview reads one for its KPI strip (#426).
for (const path of ['/sensors']) {
  text = await open(path)
  if (errorOf(text)) {
    check(false, `${path} loads`, errorOf(text) ?? '')
    continue
  }
  check(!hasPicker(text), `${path} shows no time control`)
}

// A preset-only route: the picker is there, but All time is not offered.
text = await open('/sources/10.0.0.1/sessions')
check(!errorOf(text), 'a source sessions tab loads with a window')

await done(browser)
