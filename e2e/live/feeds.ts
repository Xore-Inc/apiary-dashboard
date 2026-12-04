// Upstream rule feeds (APIARY#4339), on the live dashboard:
//
// - Source & pipeline health: the upstream feeds panel lists every source the
//   backend reports (rows equal the data), each with a state, and names the
//   knowledge, YARA and Sigma sources.
// - Sigma detections: the page loads the backend's detections; the rules
//   table has one row per rule with hits and the newest-detections table one
//   row per detection returned; a rule link narrows the page to that rule.
// - Session and event pages: the session of a detection shows it on its
//   Detections tab, and so does the matched event.
// - Exploits: the CVE table has the EPSS column.
//
// Screenshots land in SHOTS_DIR as feeds-<step>.png.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/feeds.ts
//   ONLY=feeds bun e2e/live/run.ts
import type { Page } from 'playwright-core'
import { SKELETON, base, check, done, info, launch, queryData, requireSession, settle, shot, signedIn } from './lib'

type Feeds = { available: boolean; stale: string[]; sources: Array<{ source: string; kind: string; state: string; version: string }> }
type Detections = { total: number; rules: Array<{ id: string; title: string }>; detections: Array<{ id: string; ruleId: string; eventId: string; sessionId: string }> }

async function open(page: Page, path: string) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 0, SKELETON, { timeout: 90_000 }).catch(() => {})
  await settle(page)
}

const rowCount = (page: Page, label: string) => page.getByRole('table', { name: label }).getByRole('row').count().then((n) => Math.max(0, n - 1))

const browser = await launch()
const context = await signedIn(browser, { viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
let pageErrors = 0
page.on('pageerror', (error) => {
  pageErrors += 1
  info(`page error: ${error.message}`)
})

// ---- Source & pipeline health: upstream feeds ---------------------------------
await open(page, '/source-health')
await requireSession(page, browser)
await page.screenshot({ path: shot('feeds-source-health'), fullPage: true })
const feeds = (await queryData(page, 'getFeeds')) as Feeds | null
check(!!feeds?.available, 'the feed freshness rows were read')
if (feeds) {
  info(feeds.sources.map((f) => `${f.source}=${f.state}`).join(', '))
  const panel = page.getByText(/Upstream rule and knowledge feeds/).first()
  check((await panel.count()) > 0, 'the upstream feeds panel is shown')
  const rendered = await page.locator('table').filter({ hasText: 'Age / window' }).locator('tbody tr').count()
  check(rendered === feeds.sources.length, 'every feed is a row', `${rendered} rows, ${feeds.sources.length} sources`)
  const names = new Set(feeds.sources.map((f) => f.source))
  check(['cisa-kev', 'epss', 'mitre-attack', 'yara-forge', 'yara-active', 'sigmahq', 'sigma-active'].every((s) => names.has(s)), 'knowledge, YARA and Sigma sources are listed', [...names].join(', '))
}

// ---- Sigma detections -----------------------------------------------------------
await open(page, '/detections?range=7d')
await page.screenshot({ path: shot('feeds-detections'), fullPage: true })
const data = (await queryData(page, 'getDetections')) as Detections | null
check(!!data, 'the detections page loaded getDetections data')
if (data) {
  info(`${data.total} detections, ${data.rules.length} rules`)
  check(data.total > 0, 'upstream Sigma rules have hits in the last 7 days', String(data.total))
  const ruleRows = await rowCount(page, 'Sigma rules with hits, most hits first')
  check(ruleRows === data.rules.length, 'every rule with hits is a row', `${ruleRows} rows, ${data.rules.length} rules`)
  const hitRows = await rowCount(page, 'Sigma detections, newest first')
  check(hitRows === data.detections.length, 'every detection returned is a row', `${hitRows} rows, ${data.detections.length} returned`)
  const first: Detections['detections'][number] | undefined = data.detections.find((d) => d.sessionId) ?? data.detections.at(0)
  if (data.rules[0]) {
    await open(page, `/detections?range=7d&rule=${encodeURIComponent(data.rules[0].id)}`)
    const narrowed = (await queryData(page, 'getDetections')) as Detections | null
    check(!!narrowed && narrowed.detections.every((d) => d.ruleId === data.rules[0].id), 'a rule link narrows the page to that rule', data.rules[0].title)
  }
  if (first?.sessionId) {
    await open(page, `/sessions/${encodeURIComponent(first.sessionId)}/detections`)
    await page.screenshot({ path: shot('feeds-session-detections'), fullPage: true })
    const rows = await rowCount(page, 'Sigma detections of this session')
    check(rows > 0, 'the session shows its detections', `${rows} rows for ${first.sessionId}`)
  }
  if (first?.eventId) {
    await open(page, `/events/${encodeURIComponent(first.eventId)}/detections`)
    await page.screenshot({ path: shot('feeds-event-detections'), fullPage: true })
    const rows = await rowCount(page, 'Sigma detections of this event')
    check(rows > 0, 'the event shows the rule that matched it', `${rows} rows for ${first.eventId}`)
  }
}

// ---- Exploits: EPSS ---------------------------------------------------------------
await open(page, '/?view=threats&section=exploits&range=30d')
await page.screenshot({ path: shot('feeds-exploits-epss'), fullPage: true })
const header = await page.getByRole('table', { name: 'Every CVE seen, busiest first' }).getByRole('columnheader', { name: 'EPSS' }).count()
check(header > 0, 'the CVE table has the EPSS column')

check(pageErrors === 0, 'no page errors', String(pageErrors))
await done(browser)
