// The sandbox run viewer's shell in the payload's run view
// (apiary-dashboard#612, steps 1, 1a and 1b).
//
// 70ec2579… is a Windows DLL; run_6de02473… is its Windows sandbox run (the
// capture tagged its processes by origin). The viewer shows the header (the
// sample's name, its hashes, the guest system, the start and the run time),
// the verdict banner, the actions, the Key findings, the tabs and the bottom
// panel's sections with their counts, and the status line. A click on a Key
// findings count puts its filter in the URL; the Results menu lists its
// entries when it opens. The Android evidence run (run_cc89ea25…) shows the
// same shell for a Linux sandbox analyzer. Everything shown is the backend's
// answer.
//
// Run as the administrator (BETA_ADMIN_STORAGE_STATE). Nothing is written:
// the Restart run button is never pressed, the menu is opened and closed.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… bun e2e/live/run-viewer.ts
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

const WINDOWS = {
  hash:
    process.env.VIEWER_HASH ??
    '70ec257976f345ab22642cd147ddb499eb076683017de81bfd45c8917e769559',
  run:
    process.env.VIEWER_RUN ??
    'run_6de0247332be0f786b33891ba15bfb862ed3dbd95f38fa0fb06045eeabe610e1',
  analyzer: 'windows-sandbox',
}
const ANDROID = {
  hash: '779efbb89e2bdb3e90cd810911ae3ac70e0bbaebdab125601f4b97f607e888ea',
  run: 'run_cc89ea255abcdcd60a7118ceb7e74efa5c9386b50f209890835525494b743aa5',
  analyzer: 'linux-sandbox',
}

const browser = await launch()
check(Boolean(adminStatePath), 'an administrator session is given')
if (!adminStatePath) await done(browser)
const context = await adminSignedIn(browser)
const page = await context.newPage()

for (const [label, target] of [
  ['windows', WINDOWS],
  ['android', ANDROID],
] as const) {
  const started = Date.now()
  await page.goto(`${base}/payloads/${target.hash}/sandbox?run=${target.run}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await requireSession(page, browser)
  const region = page.locator(`[data-run-viewer="${target.analyzer}"]`)
  await region
    .locator('[data-viewer-region="header"]')
    .waitFor({ timeout: 60_000 })
    .catch(() => {})
  info(`${label}: viewer header after ${Date.now() - started} ms`)
  check(
    (await region.locator('[data-viewer-region="header"]').count()) === 1,
    `${label}: the viewer shows its header`,
  )
  const text = await region.innerText().catch(() => '')
  check(/SHA-256|URL/.test(text), `${label}: the hashes or the URL are shown`)
  check(/Guest system/.test(text), `${label}: the guest system is shown`)
  check(/Run time/.test(text), `${label}: the run time is shown`)
  check(
    (await region.locator('[data-verdict]').count()) === 1,
    `${label}: the verdict banner is shown`,
  )
  check(/Results/.test(text), `${label}: the Results action is shown`)
  check(/Download sample/.test(text), `${label}: Download sample is shown`)
  check(/Restart run/.test(text), `${label}: Restart run is shown`)
  check(
    /Key findings/.test(text) && /Network threats/.test(text),
    `${label}: the Key findings are shown`,
  )
  check(
    /Processes \(\d[\d,]*\)/.test(text),
    `${label}: the Processes tab shows its count`,
    text.match(/Processes \([^)]*\)/)?.[0] ?? '',
  )
  check(
    /DNS requests \(\d/.test(text) && /File modifications \(\d/.test(text),
    `${label}: the panel tabs show their counts`,
  )
  check(
    (await region.locator('[data-viewer-region="status"]').count()) === 1,
    `${label}: the status line is shown`,
  )
  await settle(page, 10_000)
  await page.screenshot({ path: shot(`run-viewer-${label}`), fullPage: true })

  if (label === 'windows') {
    // A Key findings count puts its filter in the URL.
    const cell = region
      .locator(
        '[data-viewer-region="key-findings"] [role="button"], [data-viewer-region="key-findings"] button',
      )
      .first()
    if ((await cell.count()) > 0) {
      await cell.click()
      await page
        .waitForURL(/[?&](view|tab)=/, { timeout: 10_000 })
        .catch(() => {})
      const url = new URL(page.url())
      check(
        url.searchParams.get('analyzer') === target.analyzer &&
          Boolean(url.searchParams.get('view') ?? url.searchParams.get('tab')),
        'windows: a Key findings count puts its filter in the URL',
        url.search.replace(/run=[^&]+/, 'run=…'),
      )
    } else info('windows: no non-zero Key findings count to click')
    // The Results menu lists its entries when it opens, then closes.
    await region.getByRole('button', { name: 'Results' }).click()
    const menu = page.getByRole('menu')
    await menu
      .getByText('Download all data (zip)')
      .waitFor({ timeout: 20_000 })
      .catch(() => {})
    const items = await menu.getByRole('menuitem').count()
    check(
      items >= 10,
      'windows: the Results menu lists its entries',
      `${items} entries`,
    )
    check(
      (await menu.getByText(/APIARY#4560/).count()) > 0,
      'windows: an unavailable entry says why',
    )
    await page.screenshot({ path: shot('run-viewer-results-menu') })
    await page.keyboard.press('Escape')
  }
}
await done(browser)
