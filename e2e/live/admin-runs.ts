// Analysis runs across accounts (APIARY#426): an administrator sees every
// account's workbench runs, one run card for each run the backend returned
// (the page's own read of the run list, in its query cache), and each card
// names who started it; a viewer sees only the viewer's own runs.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… [EXPECTED_RUNS=<count>]
//     bun e2e/live/admin-runs.ts
//
// EXPECTED_RUNS, when set, is the number of runs on record (the index count in
// Elasticsearch) and must be the run list's total (the backend counts it).
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  queryData,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const expectedEnv = process.env.EXPECTED_RUNS?.trim()
const expected = expectedEnv ? Number(expectedEnv) : undefined
if (expected !== undefined && (!Number.isInteger(expected) || expected < 0)) {
  console.log(
    'EXPECTED_RUNS, when set, must be the number of workbench runs on record (the index count)',
  )
  process.exit(2)
}

// Each run card reads "<kind> · started by <owner> · <time>".
const startersOf = (text: string) =>
  [...text.matchAll(/started by ([^·\n]+?) ·/g)].map((match) => match[1].trim())

const browser = await launch()

// The administrator: every run on record, each with its starter.
if (!adminStatePath) {
  console.log(
    'SKIP BETA_ADMIN_STORAGE_STATE is unset: the administrator count check is skipped',
  )
} else {
  const context = await adminSignedIn(browser)
  const page = await context.newPage()
  // The operator's run list is the results' first page (apiary-dashboard#579),
  // read by getRecentWorkbenchRuns alone; 100 is the most one page lists.
  await page.goto(`${base}/payload-workbench/results?range=all&count=100`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 30_000)
  await requireSession(page, browser)
  const data = (await queryData(page, 'getRecentWorkbenchRuns')) as {
    runs?: Array<{ owner: string; id: string }>
    total?: number
  } | null
  const text = await page.evaluate(() => document.body.innerText)
  check(
    text.includes('New analysis run'),
    'the administrator session sees the administrator controls',
    '"New analysis run" is shown',
  )
  const starters = startersOf(text)
  const owners = [...new Set(starters)]
  const listed = data?.runs?.length
  check(
    listed !== undefined,
    "the page's run list is in its query cache",
    listed === undefined ? 'missing' : `${listed} of ${data?.total} run(s)`,
  )
  check(
    new Set((data?.runs ?? []).map((run) => run.id)).size === listed,
    'no run is listed twice',
    `${listed} run(s)`,
  )
  check(
    starters.length === listed,
    'the administrator sees a card for every run listed',
    `run cards ${starters.length}, runs returned ${listed}`,
  )
  if (expected !== undefined)
    check(
      data?.total === expected,
      'the run list counts every run on record (EXPECTED_RUNS)',
      `counted ${data?.total}, on record ${expected}`,
    )
  const listedOwners = [...new Set((data?.runs ?? []).map((run) => run.owner))]
  info(
    `starters seen: ${owners.map((owner) => `${owner} (${starters.filter((s) => s === owner).length})`).join(', ')}`,
  )
  check(
    owners.length >= 2 || listedOwners.length < 2,
    "the administrator sees more than one account's runs",
    `${owners.join(', ')} (accounts with runs: ${listedOwners.join(', ')})`,
  )
  check(
    listedOwners.length >= 2,
    'runs of more than one account are on record (the cross-account view is exercised)',
    listedOwners.join(', '),
  )
  await page.screenshot({ path: shot('admin-results-runs'), fullPage: false })
  await context.close()
}

// The viewer: the viewer's own runs and nothing else (#3976 unchanged).
const viewer = await signedIn(browser)
const viewerPage = await viewer.newPage()
await viewerPage.goto(`${base}/payload-workbench/results?range=all`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(viewerPage, 30_000)
await requireSession(viewerPage, browser)
const viewed = await viewerPage.evaluate(() => document.body.innerText)
const viewerStarters = startersOf(viewed)
check(
  viewerStarters.length === 0 || viewed.includes('No runs of yours yet'),
  'the viewer sees no run of another account',
  viewerStarters.length
    ? `${viewerStarters.length} cards: ${[...new Set(viewerStarters)].join(', ')}`
    : 'no run cards; the own-runs message is shown',
)
await viewerPage.screenshot({
  path: shot('viewer-results-runs'),
  fullPage: false,
})
await viewer.close()

await done(browser)
