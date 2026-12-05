// Every stored field is on the event page (APIARY#4373), against the live
// dashboard. For one recent event of each sensor family (found through the
// event explorer's sensor filter), the check reads the event's own stored
// record (getEventDetail, the document exactly as indexed) and requires every
// leaf of it, under its raw field name, in the Overview's "Every field"
// panel. A sensor that starts writing a new field therefore shows up here
// the day it does, decoded or through the generic formatter, or the check
// fails. One desktop screenshot per event goes to SHOTS_DIR.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/all-fields.ts
//   ONLY=all-fields bun e2e/live/run.ts
//   ALL_FIELDS_EVENTS=id1,id2 … checks those events instead of discovering them
//   ALL_FIELDS_SENSORS=cowrie,zeek … narrows the discovery
import { flatten } from '../../src/lib/recordFields'
import {
  base,
  check,
  discover,
  done,
  fail,
  info,
  launch,
  queryData,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const SENSORS = (
  process.env.ALL_FIELDS_SENSORS?.trim() ||
  'cowrie,dionaea,multipot,conpot,conpot-s7-1200,conpot-iec104,dnp3,sentrypeer,rdp-honeypot,http-honeypot,cisco-asa-honeypot,citrix-honeypot,endlessh,hellpot,beelzebub,galah,dicompot,elasticpot,suricata,zeek,huginn,portbridge,traefik'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const browser = await launch()
const context = await signedIn(browser, {
  viewport: { width: 1440, height: 1000 },
})
const page = await context.newPage()
await page.goto(`${base}/`, { waitUntil: 'load', timeout: 90_000 })
await requireSession(page, browser)

const targets: Array<{ label: string; id: string }> = []
const given =
  process.env.ALL_FIELDS_EVENTS?.split(',')
    .map((s) => s.trim())
    .filter(Boolean) ?? []
if (given.length)
  given.forEach((id, i) => targets.push({ label: `event-${i + 1}`, id }))
else {
  for (const sensor of SENSORS) {
    const links = await discover(
      page,
      `/events?sensor=${encodeURIComponent(sensor)}`,
      /^\/events\/[^/?#]+$/,
      1,
    ).catch(() => [])
    if (links[0])
      targets.push({
        label: sensor,
        id: decodeURIComponent(links[0].split('/')[2]),
      })
    else info(`${sensor}: no event in the explorer's window; skipped`)
  }
}
check(targets.length > 0, 'events to check', `${targets.length}`)

for (const { label, id } of targets) {
  await page.goto(`${base}/events/${encodeURIComponent(id)}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 30_000)
  const panel = page.getByRole('heading', { name: 'Every field' })
  const visible = await panel.waitFor({ timeout: 45_000 }).then(
    () => true,
    () => false,
  )
  if (!visible) {
    fail(`${label}: Every field panel`, `no panel on /events/${id}`)
    continue
  }
  const detail = (await queryData(page, 'getEventDetail')) as {
    record?: Record<string, unknown>
  } | null
  if (!detail?.record) {
    fail(`${label}: stored record`, 'the page has no getEventDetail record')
    continue
  }
  const paths = flatten(detail.record).map((r) => r.path)
  // The panel's own text: every raw field name sits under its value.
  const text = await page.evaluate(() => {
    const heading = [...document.querySelectorAll('h2,h3')].find(
      (h) => h.textContent.trim() === 'Every field',
    )
    let node: Element | null | undefined = heading
    // The Panel wraps heading and body in one stack: climb to the block that holds both.
    while (
      node &&
      !node.textContent.includes('Every field the stored record has')
    )
      node = node.parentElement
    return node?.parentElement?.textContent ?? ''
  })
  const missing = paths.filter((p) => !text.includes(p))
  check(
    missing.length === 0,
    `${label}: every stored field shown`,
    missing.length
      ? `${missing.length} of ${paths.length} missing: ${missing.slice(0, 8).join(', ')}`
      : `${paths.length} fields`,
  )
  await page.screenshot({ path: shot(`all-fields-${label}`), fullPage: true })
}

await done(browser)
