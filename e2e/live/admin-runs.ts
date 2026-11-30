// Analysis runs across accounts (APIARY#426): an administrator sees every
// account's workbench runs, the number of run cards equals the runs on record,
// and each card names who started it; a viewer sees only the viewer's own runs.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… EXPECTED_RUNS=<count of runs on record>
//     bun e2e/live/admin-runs.ts
import { adminSignedIn, adminStatePath, base, check, done, info, launch, requireSession, settle, shot, signedIn } from './lib'

const expected = Number(process.env.EXPECTED_RUNS ?? '')
if (!Number.isInteger(expected) || expected < 0) {
  console.log('EXPECTED_RUNS must be the number of workbench runs on record (the index count)')
  process.exit(2)
}

// Each run card reads "<kind> · started by <owner> · <time>".
const startersOf = (text: string) => [...text.matchAll(/started by ([^·\n]+?) ·/g)].map((match) => match[1].trim())

const browser = await launch()

// The administrator: every run on record, each with its starter.
if (!adminStatePath) {
  console.log('SKIP BETA_ADMIN_STORAGE_STATE is unset: the administrator count check is skipped')
} else {
  const context = await adminSignedIn(browser)
  const page = await context.newPage()
  await page.goto(`${base}/payload-workbench/results?range=all`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 30_000)
  await requireSession(page, browser)
  const text = await page.evaluate(() => document.body.innerText)
  check(text.includes('New analysis run'), 'the administrator session sees the administrator controls', '"New analysis run" is shown')
  const starters = startersOf(text)
  const owners = [...new Set(starters)]
  check(starters.length === expected, 'the administrator sees every run on record', `run cards ${starters.length} on record ${expected}`)
  info(`starters seen: ${owners.map((owner) => `${owner} (${starters.filter((s) => s === owner).length})`).join(', ')}`)
  check(owners.length >= 2 || expected === 0, "the administrator sees more than one account's runs", owners.join(', '))
  await page.screenshot({ path: shot('admin-results-runs'), fullPage: false })
  await context.close()
}

// The viewer: the viewer's own runs and nothing else (#3976 unchanged).
const viewer = await signedIn(browser)
const viewerPage = await viewer.newPage()
await viewerPage.goto(`${base}/payload-workbench/results?range=all`, { waitUntil: 'load', timeout: 90_000 })
await settle(viewerPage, 30_000)
await requireSession(viewerPage, browser)
const viewed = await viewerPage.evaluate(() => document.body.innerText)
const viewerStarters = startersOf(viewed)
check(viewerStarters.length === 0 || viewed.includes('No runs of yours yet'), "the viewer sees no run of another account", viewerStarters.length ? `${viewerStarters.length} cards: ${[...new Set(viewerStarters)].join(', ')}` : 'no run cards; the own-runs message is shown')
await viewerPage.screenshot({ path: shot('viewer-results-runs'), fullPage: false })
await viewer.close()

await done(browser)
