// A run's details open inside the page (apiary-dashboard#675, #689), as an
// administrator. Read-only.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… \
//     bun e2e/live/run-details.ts
//
// A finished Windows run (HASH, RUN, ANALYZER; the default is the one
// run-viewer.ts reads): the process detail from a filtered tree, a behaviour
// in it, a reload of its link, Back twice to the tree as it was with the
// focus where it left; a threat, its stream and Back; a row's own link; a row
// that does not exist; another run (OTHER_RUN, the payload's next one by
// default) shows nothing of the first; with TWO_RUNS=<payload> the same while
// the server's answers are slowed by three seconds. At a desktop, a narrow, a phone and a
// zoomed size: no dialog over the page, the navigation usable, no sideways
// scroll.
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
} from './lib'
import type { Page } from 'playwright-core'

if (!adminStatePath) {
  info(
    'run-details: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const HASH =
  process.env.HASH ??
  '70ec257976f345ab22642cd147ddb499eb076683017de81bfd45c8917e769559'
const RUN =
  process.env.RUN ??
  'run_6de0247332be0f786b33891ba15bfb862ed3dbd95f38fa0fb06045eeabe610e1'
const ANALYZER = process.env.ANALYZER ?? 'windows-sandbox'
const FILTER = process.env.FILTER ?? 'system32'

const browser = await launch()
const context = await adminSignedIn(browser)
const page = await context.newPage()
const pageErrors: string[] = []
page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 200)))
const param = (name: string) => new URL(page.url()).searchParams.get(name)
const link = (rest: string) =>
  `${base}/payloads/${HASH}/sandbox?run=${RUN}&analyzer=${ANALYZER}${rest}`
const go = async (rest: string) => {
  await page.goto(link(rest), { waitUntil: 'load', timeout: 90_000 })
  await requireSession(page, browser)
  await settle(page, 15_000)
}
const seen = (selector: string) =>
  page
    .locator(selector)
    .first()
    .waitFor({ timeout: 20_000 })
    .then(
      () => true,
      () => false,
    )
/** Nothing covers the page and nothing hangs over its edge. */
async function inShell(at: Page, label: string) {
  check(
    (await at.locator('dialog[open]').count()) === 0,
    `${label}: no dialog covers the page`,
  )
  const over = await at.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  check(over <= 1, `${label}: no sideways scroll`, `${over}px`)
}
const focused = (selector: string) =>
  page
    .waitForFunction(
      (s) => document.activeElement?.closest(s) !== null,
      selector,
      { timeout: 5000 },
    )
    .then(
      () => true,
      () => false,
    )
const TREE = '[data-viewer-processes]'
const DETAIL = '[data-viewer-detail]'
const BEHAVIOUR = '[data-viewer-behaviour-detail]'

// ---- a process, from a filtered tree ----------------------------------------
await go('')
await seen(`${TREE} [role="treeitem"]`)
await page.locator(TREE).getByPlaceholder('Search by PID').fill(FILTER)
await page.waitForURL(/[?&]tq=/, { timeout: 10_000 }).catch(() => {})
await settle(page, 10_000)
check(param('tq') === FILTER, 'the tree search is in the URL')
await page
  .locator(`${TREE} [role="treeitem"]`)
  .nth(1)
  .getByText(/\.exe/)
  .first()
  .click()
await seen('[data-viewer-more-info]')
const pid = param('pid')
const scrolled = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('*')].reduce(
      (most, el) => Math.max(most, el.scrollTop),
      window.scrollY,
    ),
  )
await page.locator('[data-viewer-more-info]').scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
const before = await scrolled()
await page.locator('[data-viewer-more-info]').click()
check(await seen(DETAIL), 'a process opens in the page', `pid=${pid}`)
await seen('[data-viewer-detail-main]')
check(
  await focused('[data-detail-region]'),
  'the focus is on the opened process',
)
await inShell(page, 'process, desktop')
check(
  await page.getByRole('navigation').first().isVisible(),
  'the navigation stays on screen',
)
check(
  (await page.locator('[data-viewer-region="header"]').count()) >= 1,
  "the run's header stays",
)
await settle(page, 10_000)
await page.screenshot({ path: shot('run-details-process') })

await page.locator('[data-viewer-behaviour]').first().click()
check(
  await seen(`${BEHAVIOUR} [data-viewer-position]`),
  'a behaviour opens in the page',
)
await inShell(page, 'behaviour, desktop')
await page.screenshot({ path: shot('run-details-behaviour') })
await page.reload({ waitUntil: 'load' })
check(
  await seen(`${BEHAVIOUR} [data-viewer-position]`),
  'its link opens it again after a reload',
)
await page.goBack()
check(
  await seen('[data-viewer-detail-main]'),
  'Back: the process',
  page.url().replace(/run=[^&]+/, 'run=…'),
)
check(param('behaviour') === null, 'and the behaviour is closed')
await page.goBack()
check(await seen(`${TREE} [role="treeitem"]`), 'Back again: the process list')
check(
  param('tq') === FILTER &&
    (await page
      .locator(TREE)
      .getByPlaceholder('Search by PID')
      .inputValue()) === FILTER,
  'with its filter',
)
check(param('pid') === pid, 'and its selection')
check(await focused('[data-viewer-more-info]'), 'and the focus where it was')
await page.waitForTimeout(500)
const after = await scrolled()
check(
  Math.abs(after - before) < 120,
  'and the scroll position',
  `${before} -> ${after}`,
)

// Another process drops what belonged to the first.
await go(`&pid=${pid}&detail=main&behaviour=not-there`)
check(
  await page
    .getByText('The behaviour did not load')
    .waitFor({ timeout: 20_000 })
    .then(
      () => true,
      () => false,
    ),
  'a behaviour that does not exist says so in its place',
)
await page
  .locator(`${DETAIL} [role="treeitem"]`)
  .first()
  .getByText(/\.exe/)
  .first()
  .click()
await seen('[data-viewer-detail-main]')
check(
  param('behaviour') === null && param('pid') !== pid,
  'another process in the index closes the behaviour of the first',
)
await page.getByRole('button', { name: 'Back to processes' }).click()
check(await seen(TREE), 'the way back works on a link opened directly')
check(param('detail') === null, 'and leaves the detail out of the URL')

// ---- a threat, its stream, and back -----------------------------------------
await go('&view=threats')
const threats = page.locator('[data-viewer-table="threats"]')
await threats
  .locator('[data-viewer-row-open]')
  .first()
  .waitFor({ timeout: 20_000 })
await threats.locator('[data-viewer-row-open]').first().click()
const threat = page.locator('[data-viewer-row-detail="threats"]')
check(
  await threat
    .getByText('SID')
    .first()
    .waitFor({ timeout: 20_000 })
    .then(
      () => true,
      () => false,
    ),
  'a threat opens in the page',
)
const row = param('row')
await inShell(page, 'threat, desktop')
await page.screenshot({ path: shot('run-details-threat') })
const stream = threat.getByRole('button', { name: 'Open the stream' })
if (await stream.isEnabled()) {
  await stream.click()
  check(
    await seen('[data-viewer-row-detail="connections"]'),
    'the threat opens its stream',
  )
  check(param('via') === row, 'the way back to the threat is in the URL')
  await page.reload({ waitUntil: 'load' })
  await seen('[data-viewer-row-detail="connections"]')
  await page.getByRole('button', { name: 'Back to the threat' }).click()
  check(
    (await seen('[data-viewer-row-detail="threats"]')) && param('row') === row,
    'and it leads back to the threat',
  )
} else info('the threat names no stream, so the pivot did not run')
await page.getByRole('button', { name: 'Back to network threats' }).click()
await page
  .locator('[data-viewer-row-detail]')
  .waitFor({ state: 'detached', timeout: 10_000 })
  .catch(() => {})
check(param('row') === null, 'Back closes the threat')
check(
  await focused(`[data-viewer-row-open="${row}"]`),
  'and the focus is on its row',
)

// ---- a row's link after the table is filtered, and one that is not there ----
await go(`&view=threats&row=${row}&vq=nothing-matches-this`)
check(
  await seen('[data-viewer-row-detail="threats"]'),
  "a row's link opens it whatever the table is filtered to",
)
await go('&view=threats&row=999999')
check(
  await page
    .getByText('The details did not load')
    .waitFor({ timeout: 20_000 })
    .then(
      () => true,
      () => false,
    ),
  'a row that does not exist says so in its place',
)

// ---- another run --------------------------------------------------------------
await go(`&view=threats&row=${row}&pid=${pid}&detail=main`)
await seen(DETAIL)
await page.getByRole('combobox', { name: 'Run', exact: true }).click()
const others = page.getByRole('option')
if ((await others.count()) > 1) {
  await page.locator('[role="option"][aria-selected="false"]').first().click()
  await page.waitForURL((url) => url.searchParams.get('run') !== RUN, {
    timeout: 10_000,
  })
  await page.waitForTimeout(300)
  check(
    ['pid', 'detail', 'row', 'view', 'analyzer'].every((k) => !param(k)) &&
      (await page.locator(`${DETAIL}, [data-viewer-row-detail]`).count()) === 0,
    'another run shows nothing opened in the first',
    new URL(page.url()).search.replace(/run=[^&]+/, 'run=…'),
  )
} else info('the payload has one run, so switching runs did not run')

// ---- another run while the server is slow (TWO_RUNS=<payload with two runs>) --
const two = process.env.TWO_RUNS
if (!two) info('TWO_RUNS is unset, so the slow switch of runs did not run')
else {
  let slow = false
  await page.route('**/_serverFn/**', async (route) => {
    if (slow) await new Promise((r) => setTimeout(r, 3000))
    await route.continue().catch(() => {})
  })
  await page.goto(`${base}/payloads/${two}/sandbox`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await page.waitForURL((url) => url.searchParams.has('run'))
  const first = param('run') ?? ''
  await page.getByRole('main').getByText(first).first().waitFor()
  await page.getByRole('combobox', { name: 'Run', exact: true }).click()
  slow = true
  await page.locator('[role="option"][aria-selected="false"]').first().click()
  await page.waitForURL((url) => url.searchParams.get('run') !== first)
  const second = param('run') ?? ''
  let left = 0
  let loaded = false
  for (let i = 0; i < 100 && !loaded; i += 1) {
    const text = await page.getByRole('main').innerText()
    if (text.includes(first)) left += 1
    loaded = text.includes(second)
    await page.waitForTimeout(100)
  }
  check(loaded, 'the chosen run opens')
  check(left === 0, 'nothing of the last run shows while it loads', `${left}`)
  await page.unroute('**/_serverFn/**')
}

// ---- other sizes ---------------------------------------------------------------
for (const [label, viewport] of [
  ['narrow', { width: 900, height: 900 }],
  ['phone', { width: 390, height: 844 }],
  ['zoom', { width: 640, height: 400 }],
] as const) {
  await page.setViewportSize(viewport)
  await go(`&pid=${pid}&detail=main`)
  await seen('[data-viewer-detail-main]')
  await inShell(page, `process, ${label}`)
  check(
    (await page.locator(`${DETAIL} [data-viewer-detail-nav]`).count()) === 0 &&
      (await page.getByRole('combobox', { name: 'Section' }).isVisible()),
    `${label}: one pane, its sections in a drop-down`,
  )
  await page.screenshot({ path: shot(`run-details-process-${label}`) })
  await go(`&view=threats&row=${row}`)
  await seen('[data-viewer-row-detail="threats"]')
  await inShell(page, `threat, ${label}`)
  check(
    (await page.locator('[data-viewer-table="threats"]').count()) === 0,
    `${label}: the threat takes the table's place`,
  )
  await page.screenshot({ path: shot(`run-details-threat-${label}`) })
  await page.getByRole('button', { name: 'Back to network threats' }).click()
  check(
    await seen('[data-viewer-table="threats"]'),
    `${label}: Back shows the table again`,
  )
}
// ---- a web page's request (WEB_REQUESTS=<run id>/<page>) --------------------------
const web = process.env.WEB_REQUESTS
if (!web) info('WEB_REQUESTS is unset, so the web page requests did not run')
for (const [label, viewport] of web
  ? ([
      ['desktop', { width: 1440, height: 900 }],
      ['phone', { width: 390, height: 844 }],
    ] as const)
  : []) {
  await page.setViewportSize(viewport)
  await page.goto(`${base}/analysis/web/${web}?tab=http`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await requireSession(page, browser)
  await seen('[data-web-request]')
  const rows = page.locator('[data-web-request]')
  const pick = rows.nth(Math.min(20, (await rows.count()) - 1))
  const id = await pick.getAttribute('data-web-request')
  await pick.scrollIntoViewIfNeeded()
  await pick.click()
  const request = page.getByRole('region', { name: 'Request details' })
  check(
    await request
      .getByText('Response')
      .first()
      .waitFor({ timeout: 20_000 })
      .then(
        () => true,
        () => false,
      ),
    `web request, ${label}: opens in the page`,
  )
  check(param('request') === id, `web request, ${label}: is in the URL`)
  await inShell(page, `web request, ${label}`)
  await page.screenshot({ path: shot(`run-details-web-${label}`) })
  await page.goBack()
  check(
    await focused(`tr:has([data-web-request="${id}"])`),
    `web request, ${label}: Back returns to its row`,
  )
}
if (web) {
  await page.goto(`${base}/analysis/web/${web}?request=99999999`, {
    waitUntil: 'load',
  })
  check(
    await page
      .getByText('No such request')
      .waitFor({ timeout: 20_000 })
      .then(
        () => true,
        () => false,
      ),
    'a web request that does not exist says so',
  )
}

await page.setViewportSize({ width: 1920, height: 1000 })
await go(`&view=threats&row=${row}`)
await seen('[data-viewer-row-detail="threats"]')
await inShell(page, 'threat, wide')
check(
  await page.locator(`[data-viewer-row-open="${row}"]`).isVisible(),
  'wide: the table stays beside the threat, with its row in view',
)
await page.screenshot({ path: shot('run-details-threat-wide') })
check(pageErrors.length === 0, 'no uncaught page error', pageErrors.join(' | '))
await done(browser)
