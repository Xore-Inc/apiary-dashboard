// Suricata alerts of the sandbox runs (APIARY#4369), against the live dashboard:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     [IDS_LIVE_RUNS=<run id>:<route>,…] [IDS_REPORTS=sandbox:<job>,cape:<sha>,…] \
//     [IDS_EXPECT='APIARY sandbox IDS self-test'] bun e2e/live/sandbox-ids.ts
//
// IDS_LIVE_RUNS: runs started with live video (running, or finished and replayed).
// The workspace's Network threats tab fills with the run's own Suricata alerts,
// one of them matches IDS_EXPECT, and a row opens the alert's whole EVE record
// (the rule and its metadata, the app-layer section, the decoded payload, every
// field).
// IDS_REPORTS: finished runs. The report's Network threats tab names the engine
// and the ruleset release that produced the alerts, lists the alert matching
// IDS_EXPECT, and its Record button opens the same full record.
import {
  adminSignedIn,
  base,
  done,
  fail,
  info,
  launch,
  pass,
  shot,
} from './lib'
import type { Page } from 'playwright-core'

const list = (name: string) =>
  (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
const liveRuns = list('IDS_LIVE_RUNS')
const reports = list('IDS_REPORTS')
const expected =
  process.env.IDS_EXPECT?.trim() || 'APIARY sandbox IDS self-test'
if (!liveRuns.length && !reports.length) {
  console.log('SKIP set IDS_LIVE_RUNS and/or IDS_REPORTS')
  process.exit(2)
}

const browser = await launch()
const context = await adminSignedIn(browser, {
  viewport: { width: 1600, height: 1000 },
})
const page: Page = await context.newPage()

async function step(label: string, body: () => Promise<void>): Promise<void> {
  try {
    await body()
    pass(label)
  } catch (error) {
    fail(
      label,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
    await page
      .screenshot({ path: shot(`fail-${label}`), fullPage: true })
      .catch(() => undefined)
    for (let i = 0; i < 3; i++)
      await page.keyboard.press('Escape').catch(() => undefined)
  }
}

function stopOnSignIn(): void {
  if (new URL(page.url()).pathname.startsWith('/auth/')) {
    console.log(
      'STOP the session was not accepted; refresh BETA_ADMIN_STORAGE_STATE',
    )
    void browser.close().then(() => process.exit(3))
  }
}

/** The drawer shows the whole record: the rule, its metadata, the fields table and the JSON. */
async function checkRecord(label: string): Promise<void> {
  const drawer = page.getByRole('dialog').last()
  await drawer
    .getByText(/^Suricata alert/)
    .first()
    .waitFor({ timeout: 15_000 })
  await drawer.getByText(expected).first().waitFor({ timeout: 5_000 })
  for (const text of [
    /^Rule metadata \(\d+\)$/,
    /^Payload$/,
    /^All fields \(\d+\)$/,
  ])
    await drawer.getByText(text).first().waitFor({ timeout: 5_000 })
  const fieldRow = drawer
    .getByText('alert.signature_id', { exact: true })
    .first()
  if (!(await fieldRow.isVisible().catch(() => false)))
    await drawer
      .getByText(/^All fields \(\d+\)$/)
      .first()
      .click({ force: true })
  await fieldRow.waitFor({ timeout: 5_000 })
  const fields =
    /All fields \((\d+)\)/.exec(await drawer.innerText())?.[1] ?? '0'
  info(`${label}: the record has ${fields} fields`)
  await page.screenshot({ path: shot(`${label}-record`), fullPage: true })
  await page.keyboard.press('Escape')
}

for (const entry of liveRuns) {
  const [run, route = 'windows-sandbox'] = entry.split(':')
  await step(
    `${run} ${route}: live Threats tab lists the run's Suricata alerts`,
    async () => {
      await page.goto(`${base}/live/${encodeURIComponent(run)}/${route}`, {
        waitUntil: 'domcontentloaded',
      })
      stopOnSignIn()
      const tab = page
        .getByRole('button', { name: /^Network threats [\d,]+$/ })
        .first()
      await tab.waitFor({ timeout: 60_000 })
      const deadline = Date.now() + 300_000
      let count = 0
      for (;;) {
        count = Number(
          /([\d,]+)\s*$/
            .exec((await tab.textContent()) ?? '')?.[1]
            ?.replace(/,/g, '') ?? '0',
        )
        if (count > 0) break
        if (Date.now() > deadline)
          throw new Error('the Network threats tab stayed at 0')
        const showAll = page.getByText('Show all', { exact: true }).first()
        if (await showAll.count().catch(() => 0))
          await showAll.click().catch(() => undefined)
        await page.waitForTimeout(3000)
      }
      await tab.click()
      // A Windows run has hundreds of alerts: the filter narrows the table to the expected one.
      await page
        .getByPlaceholder(/^Filter by PID, name or URL/)
        .first()
        .fill(expected)
      const row = page.getByRole('row').filter({ hasText: expected }).first()
      await row.waitFor({ timeout: 30_000 })
      info(`live alerts: ${count}`)
      await page.screenshot({
        path: shot(`${run}-live-threats`),
        fullPage: true,
      })
      await row.click()
      await checkRecord(`${run}-live`)
    },
  )
}

for (const entry of reports) {
  const [kind, id] = entry.split(':')
  await step(
    `${kind} ${id}: report's Network threats tab names the ruleset and opens the record`,
    async () => {
      // The report's network area: its tabs are plain labels, not ARIA tabs.
      await page.goto(
        `${base}/reports/${kind}/${encodeURIComponent(id)}/area/network`,
        { waitUntil: 'domcontentloaded' },
      )
      stopOnSignIn()
      const tab = page.getByText(/^Network threats \([\d,]+\)$/).first()
      await tab.waitFor({ timeout: 60_000 })
      const note = page
        .getByText(
          /^Suricata \d+\.\d+\.\d+ with ruleset \d{8}T\d{6}Z-[0-9a-f]{12} /,
        )
        .first()
      // A click before hydration is lost: click until the tab's note shows.
      for (
        let i = 0;
        i < 10 && !(await note.isVisible().catch(() => false));
        i++
      ) {
        await tab.click()
        await page.waitForTimeout(1500)
      }
      await note.waitFor({ timeout: 15_000 })
      await page
        .getByPlaceholder(/^Filter by PID, name or URL/)
        .first()
        .fill(expected)
      info((await note.textContent())?.slice(0, 220) ?? '')
      const count = Number(
        /\(([\d,]+)\)/
          .exec((await tab.textContent()) ?? '')?.[1]
          ?.replace(/,/g, '') ?? '0',
      )
      if (count === 0) throw new Error('no network threat rows')
      const record = page
        .getByRole('button', {
          name: new RegExp(
            `^Full record of ${expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
          ),
        })
        .first()
      await record.waitFor({ timeout: 15_000 })
      info(`report rows: ${count}`)
      await page.screenshot({
        path: shot(`${id}-report-threats`),
        fullPage: true,
      })
      await record.click()
      await checkRecord(`${id}-report`)
    },
  )
}

await done(browser)
