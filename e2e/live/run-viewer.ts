// The sandbox run viewer's shell in the payload's run view
// (apiary-dashboard#612, steps 1 to 6).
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
// the Run again button is never pressed, the menu is opened and closed.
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
  check(/Run again/.test(text), `${label}: Run again is shown`)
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
    /DNS requests \(\d/.test(text) && /HTTP requests \(\d/.test(text),
    `${label}: the panel tabs show their counts`,
  )
  check(
    (await region.locator('[data-viewer-region="status"]').count()) === 1,
    `${label}: the status line is shown`,
  )
  await settle(page, 10_000)
  await page.screenshot({ path: shot(`run-viewer-${label}`), fullPage: true })

  // The Processes tab: the tree from payload start (step 2), its search,
  // and the drawer of a picked process (step 2a, ?pid=).
  const tree = region.locator('[data-viewer-processes]')
  await tree
    .getByRole('tree')
    .or(tree.locator('[data-viewer-empty="processes"]'))
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => {})
  const rows = tree.getByRole('treeitem')
  const rowCount = await rows.count()
  check(
    rowCount > 0 ||
      (await tree.locator('[data-viewer-empty="processes"]').count()) === 1,
    `${label}: the Processes tab shows the tree or its "No data" state`,
    `${rowCount} rows`,
  )
  if (label === 'windows' && rowCount > 0) {
    const treeText = await tree.innerText()
    check(
      /rundll32\.exe/.test(treeText) && !/smartscreen\.exe/i.test(treeText),
      'windows: the tree starts at the payload (rundll32, no baseline processes)',
    )
    await tree
      .getByRole('searchbox')
      .or(tree.getByRole('textbox'))
      .first()
      .fill('syswow64')
    await page.waitForTimeout(1_500)
    await settle(page, 10_000)
    const filtered = await rows.count()
    check(
      filtered >= 1 && filtered <= rowCount,
      'windows: the search by image path keeps the matches and their ancestors',
      `${rowCount} -> ${filtered} rows`,
    )
    // The row itself, not the centre of the item (which holds its children).
    await tree.getByText('rundll32.exe').first().click()
    await page.waitForURL(/[?&]pid=\d+/, { timeout: 10_000 }).catch(() => {})
    const pid = new URL(page.url()).searchParams.get('pid')
    check(
      Boolean(pid),
      'windows: picking a process puts it in the URL',
      `pid=${pid}`,
    )
    const drawer = region.locator(`[data-viewer-process="${pid}"]`)
    await drawer.waitFor({ timeout: 30_000 }).catch(() => {})
    const drawerText = await drawer.innerText().catch(() => '')
    check(
      /Command line/.test(drawerText) && /T1218\.011/.test(drawerText),
      'windows: the drawer shows the process record, its score and behaviours',
    )
    await page.screenshot({
      path: shot('run-viewer-process-drawer'),
      fullPage: true,
    })

    // The process detail in the page (step 7, ?detail=; #675), its events
    // tables with the time segment (step 8) and the Behavior activities
    // (step 9). run-details.ts checks the way back.
    await drawer.locator('[data-viewer-more-info]').click()
    await page
      .waitForURL(/[?&]detail=main/, { timeout: 10_000 })
      .catch(() => {})
    const detail = page.locator(`[data-viewer-detail="${pid}"]`)
    await detail
      .locator('[data-viewer-detail-main]')
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    const detailText = await detail.innerText().catch(() => '')
    check(
      new RegExp(`\\[${pid}\\] rundll32\\.exe`).test(
        (await page
          .locator('[data-detail-region]')
          .first()
          .innerText()
          .catch(() => '')) || '',
      ) &&
        /\/ 100/.test(detailText) &&
        /Runs a DLL through rundll32/.test(detailText) &&
        /Process timeline/.test(detailText),
      'windows: "More info" opens the process detail with score, lifetime and behaviours',
    )
    const nav = await detail
      .locator('[data-viewer-detail-nav]')
      .innerText()
      .catch(() => '')
    check(
      /Modified files/.test(nav) && /Code signing/.test(nav),
      'windows: the detail lists its sections with counts',
    )
    await page.screenshot({ path: shot('run-viewer-process-detail') })
    await detail.locator('[data-viewer-behaviour]').first().click()
    await page.waitForURL(/[?&]behaviour=/, { timeout: 10_000 }).catch(() => {})
    const behaviour = page.locator('[data-viewer-behaviour-detail]')
    await behaviour
      .locator('[data-viewer-position]')
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    check(
      /\d+ of \d+/.test(await behaviour.innerText().catch(() => '')),
      'windows: a behaviour opens its activities at "1 of N"',
    )
    await behaviour.getByRole('tab', { name: 'AI Sigma rule' }).click()
    await page.waitForTimeout(500)
    check(
      /Sigma/.test(await behaviour.innerText().catch(() => '')),
      'windows: the AI Sigma rule tab shows the rules or why there are none',
    )
    await page.screenshot({ path: shot('run-viewer-behaviour') })
    await page.getByRole('button', { name: 'Back to the process' }).click()
    await page
      .waitForURL((url) => !url.searchParams.has('behaviour'), {
        timeout: 10_000,
      })
      .catch(() => {})
    await detail
      .locator('[data-viewer-detail-nav]')
      .getByRole('button', { name: /Modified files/ })
      .click()
    const events = detail.locator('[data-viewer-events="files"]')
    await events
      .locator('[data-region]')
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    check(
      (await events.getByRole('slider').count()) >= 1 &&
        (await events.locator('[data-region]').count()) === 1,
      'windows: an events table has the time-segment slider and the table',
    )
    await page.screenshot({ path: shot('run-viewer-process-events') })
    await page.getByRole('button', { name: 'Back to processes' }).click()
    await page
      .waitForURL((url) => !url.searchParams.has('detail'), {
        timeout: 10_000,
      })
      .catch(() => {})
    check(
      !new URL(page.url()).searchParams.has('detail'),
      'windows: closing the detail takes it out of the URL',
    )
  }

  if (label === 'android') {
    // The Files and Debug sections (step 4): the marker file the app wrote,
    // with its preview, and the install lines of the guest's output.
    for (const [view, expected, what] of [
      ['files', /apiary-test-marker\.txt/, 'the marker file the app wrote'],
      ['debug', /Success/, 'the install output'],
    ] as const) {
      await page.goto(
        `${base}/payloads/${target.hash}/sandbox?run=${target.run}&analyzer=${target.analyzer}&view=${view}`,
        { waitUntil: 'load', timeout: 90_000 },
      )
      const table = page.locator(`[data-viewer-table="${view}"]`)
      await table
        .getByRole('table')
        .first()
        .waitFor({ timeout: 30_000 })
        .catch(() => {})
      check(
        expected.test(await table.innerText().catch(() => '')),
        `android: the ${view} section lists ${what}`,
      )
      await page.screenshot({
        path: shot(`run-viewer-${view}`),
        fullPage: true,
      })
    }
  }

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
    // The timeline and replay (step 6): the recording or the frames, placed
    // by the backend.
    const timeline = region.locator('[data-viewer-region="timeline"]')
    await timeline.waitFor({ timeout: 30_000 }).catch(() => {})
    check(
      /screenshot|recording|kept no screen/.test(
        await timeline.innerText().catch(() => ''),
      ),
      'windows: the timeline names the replay the run kept',
    )

    // The Actions tab (step 5): the backend's behaviours table, or the
    // sentence saying per-process detections are not captured yet.
    await page.goto(
      `${base}/payloads/${target.hash}/sandbox?run=${target.run}&analyzer=${target.analyzer}&tab=actions`,
      { waitUntil: 'load', timeout: 90_000 },
    )
    const actions = page.locator('[data-viewer-table="behaviours"]')
    await actions
      .getByRole('table')
      .or(actions.getByText(/not captured|detected no behaviour/))
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    check(
      /Priority|not captured|detected no behaviour/.test(
        await actions.innerText().catch(() => ''),
      ),
      'windows: the Actions tab shows the behaviours or why there are none',
    )
    await page.screenshot({ path: shot('run-viewer-actions'), fullPage: true })

    // The Network section (step 3): the serious network threats, written
    // out by the backend, and the run's capture files.
    await page.goto(
      `${base}/payloads/${target.hash}/sandbox?run=${target.run}&analyzer=${target.analyzer}&view=threats&important=true`,
      { waitUntil: 'load', timeout: 90_000 },
    )
    const threats = page.locator('[data-viewer-table="threats"]')
    await threats
      .getByRole('table')
      .or(threats.getByText(/No row matches|raised no alert|did not run/))
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    const threatText = await threats.innerText().catch(() => '')
    check(
      /Signature/.test(threatText) && /Medium|High/.test(threatText),
      'windows: the threats table lists the serious IDS alerts',
    )
    check(
      !/\bLow\b/.test(threatText),
      'windows: "only important" leaves the low-severity alerts out',
    )
    await threats.getByRole('button', { name: 'Captures' }).click()
    const captures = page.getByRole('menu')
    await captures
      .getByText(/PCAP: full capture/)
      .waitFor({ timeout: 10_000 })
      .catch(() => {})
    check(
      (await captures.getByText(/PCAP: full capture/).count()) > 0 &&
        (await captures.getByText(/TLS key log/).count()) > 0,
      'windows: the Captures menu lists the PCAPs and the TLS key log',
    )
    await page.keyboard.press('Escape')
    await page.screenshot({ path: shot('run-viewer-network'), fullPage: true })

    // The row details (step 3, refs 15-18 and 27): Threat details,
    // whose stream button opens the Network stream; Request details.
    await threats.locator('[data-viewer-row-open]').first().click()
    const threat = page.locator('[data-viewer-row-detail="threats"]')
    await threat
      .getByText(/SID/)
      .first()
      .waitFor({ timeout: 20_000 })
      .catch(() => {})
    const threatDetail = await threat.innerText().catch(() => '')
    check(
      /Src ⇄ Dst/.test(threatDetail) &&
        /Packets to server/.test(threatDetail) &&
        /Rule metadata/.test(threatDetail) &&
        /not exported/.test(threatDetail),
      'windows: Threat details write out the alert, its flow and the rule gap',
    )
    const openStream = threat.getByRole('button', { name: 'Open the stream' })
    if (await openStream.isEnabled().catch(() => false)) {
      await openStream.click()
      const stream = page.locator('[data-viewer-row-detail="connections"]')
      await stream
        .locator('[data-viewer-chunk], [data-viewer-empty="stream"]')
        .first()
        .waitFor({ timeout: 20_000 })
        .catch(() => {})
      const chunks = await stream.locator('[data-viewer-chunk]').count()
      const streamText = await stream.innerText().catch(() => '')
      check(
        (chunks > 0 && /Send ↑|Recv ↓/.test(streamText)) ||
          /Not captured for this run/.test(streamText),
        'windows: the threat opens its Network stream, Send/Recv chunks or why none',
        `${chunks} chunks`,
      )
      if (chunks > 0) {
        await stream
          .getByRole('radio', { name: 'Text' })
          .click({ timeout: 10_000 })
          .catch(() => {})
        check(
          (await stream
            .locator('[data-viewer-chunk] pre, [data-viewer-chunk] code')
            .count()) > 0,
          'windows: the stream switches to its text rendering',
        )
      }
    }
    const toThreat = page.getByRole('button', { name: 'Back to the threat' })
    if (await toThreat.count()) await toThreat.click()
    await page.getByRole('button', { name: 'Back to network threats' }).click()
    await threat.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {})
    check(
      (await page.locator('[data-viewer-row-detail]').count()) === 0,
      'windows: Back closes the row detail',
    )
    await page.goto(
      `${base}/payloads/${target.hash}/sandbox?run=${target.run}&analyzer=${target.analyzer}&view=http`,
      { waitUntil: 'load', timeout: 90_000 },
    )
    const httpTable = page.locator('[data-viewer-table="http"]')
    const openRequest = httpTable.locator('[data-viewer-row-open]').first()
    await openRequest.waitFor({ timeout: 30_000 }).catch(() => {})
    if ((await openRequest.count()) > 0) {
      await openRequest.click()
      const request = page.locator('[data-viewer-row-detail="http"]')
      await request
        .getByText('Headers')
        .first()
        .waitFor({ timeout: 20_000 })
        .catch(() => {})
      const requestText = await request.innerText().catch(() => '')
      check(
        /Request/.test(requestText) &&
          /Response/.test(requestText) &&
          /Method/.test(requestText) &&
          /Headers/.test(requestText),
        'windows: Request details show the request and the response',
      )
      await page.screenshot({
        path: shot('run-viewer-request'),
        fullPage: true,
      })
      await page.getByRole('button', { name: 'Back to HTTP requests' }).click()
    } else {
      check(
        /No row matches|no HTTP|did not/i.test(
          await httpTable.innerText().catch(() => ''),
        ),
        'windows: the HTTP tab has rows to open or says why not',
      )
    }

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
