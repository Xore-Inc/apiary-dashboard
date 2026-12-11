// The live sandbox workspace and automation profiles (APIARY#4338), as an
// administrator, end to end against the live dashboard:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     [WORKSPACE_RUN=<run id> WORKSPACE_ROUTE=windows-sandbox|linux-sandbox \
//      WORKSPACE_EXPECT=network,processes WORKSPACE_CONTROL=1] bun e2e/live/workspace.ts
//
// Always:
// 1. /automation-profiles lists the built-in profiles with their type defaults,
//    and a viewer cannot change one.
// 2. The run dialog offers who drives (automatic, manual, hybrid) and the
//    automation profile.
// 3. The live feed refuses a run that is not live with a reason, and an
//    anonymous caller with 401.
// With WORKSPACE_RUN (a running run with live video, e.g. queued by the proof):
// 4. The workspace streams: the status pill, the session timer and the tabs
//    fill with live counts; WORKSPACE_EXPECT names which must be non-zero
//    (network = HTTP, connections and DNS; processes = the process tree).
// 5. A request opens its details (every header) and a connection its network
//    stream (message 1 of N, hex and text).
// 6. WORKSPACE_CONTROL=1: Add time moves the session end, take control and
//    hand back switch who drives (the Actions tab logs both), Stop stops.
import {
  adminSignedIn,
  anonymous,
  base,
  done,
  fail,
  info,
  launch,
  pass,
  shot,
  signedIn,
} from './lib'
import { openFromEntry, pickSample, toPro } from './run-dialog-lib'
import type { Page } from 'playwright-core'

const browser = await launch()
const admin = await adminSignedIn(browser)
const page: Page = await admin.newPage()
const run = process.env.WORKSPACE_RUN?.trim() ?? ''
const route = process.env.WORKSPACE_ROUTE?.trim() || 'linux-sandbox'
const expect = new Set(
  (process.env.WORKSPACE_EXPECT ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)
const control = process.env.WORKSPACE_CONTROL === '1'

async function step(
  label: string,
  body: () => Promise<void>,
  fatal = false,
): Promise<void> {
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
    // A dialog left open would block every later step.
    for (let i = 0; i < 3; i++)
      await page.keyboard.press('Escape').catch(() => undefined)
    if (fatal) await done(browser)
  }
}

// Tabs read "HTTP requests 12" (APIARY#4338 addendum 2) and are buttons in Astryx's TabList.
const tabOf = (name: RegExp) =>
  page
    .getByRole('button', { name: new RegExp(`${name.source} [\\d,]+$`) })
    .first()
const count = async (name: RegExp): Promise<number> => {
  const tab = tabOf(name)
  if (!(await tab.count())) return 0
  const label = (await tab.textContent({ timeout: 5_000 })) ?? ''
  return Number(/([\d,]+)\s*$/.exec(label)?.[1]?.replace(/,/g, '') ?? '0')
}
const openTab = (name: RegExp) => tabOf(name).click()

await step(
  'automation profiles list the built-ins with their defaults',
  async () => {
    await page.goto(`${base}/automation-profiles`)
    await page
      .getByText('Installer click-through')
      .first()
      .waitFor({ timeout: 30_000 })
    for (const name of ['Document reader', 'Web user', 'Present user'])
      await page.getByText(name).first().waitFor({ timeout: 5_000 })
    await page.getByText('built-in').first().waitFor()
    await page
      .getByRole('button', { name: /^Copy Installer click-through/ })
      .first()
      .waitFor()
    await page.screenshot({ path: shot('automation-profiles'), fullPage: true })
  },
)

await step('a viewer cannot change a profile', async () => {
  const viewer = await signedIn(browser)
  const v = await viewer.newPage()
  await v.goto(`${base}/automation-profiles`)
  await v
    .waitForLoadState('networkidle', { timeout: 30_000 })
    .catch(() => undefined)
  const edit = await v.getByRole('button', { name: /^Edit / }).count()
  await v.screenshot({
    path: shot('automation-profiles-viewer'),
    fullPage: true,
  })
  await viewer.close()
  if (edit) throw new Error(`the viewer sees ${edit} Edit buttons`)
})

await step(
  'the run dialog offers who drives and the automation profile',
  async () => {
    const d = await openFromEntry(page, base)
    await pickSample(
      page,
      d,
      process.env.SAMPLE_PE?.trim() ||
        'ca076102fad87da50fd422d479fd2c8f0ed5ec8466b6d4282a36c99b236b7354',
    )
    await toPro(d)
    await d
      .getByText('Who drives')
      .first()
      .scrollIntoViewIfNeeded({ timeout: 20_000 })
    await d.getByText('Who drives').first().waitFor({ timeout: 20_000 })
    await d.getByText('Automation profile').first().waitFor({ timeout: 5_000 })
    await page.screenshot({ path: shot('run-dialog-control'), fullPage: true })
    await page.keyboard.press('Escape')
  },
)

await step(
  'the live feed refuses a run that is not live, and strangers',
  async () => {
    const fake = await page.request.get(
      `${base}/api/live-feed/run_${'0'.repeat(64)}/linux-sandbox`,
    )
    if (fake.ok())
      throw new Error(`a nonexistent run answered ${fake.status()}`)
    info(
      `nonexistent run: ${fake.status()} ${(await fake.text()).slice(0, 120)}`,
    )
    const stranger = await anonymous(browser)
    const r = await stranger.request.get(
      `${base}/api/live-feed/run_${'0'.repeat(64)}/linux-sandbox`,
    )
    await stranger.close()
    if (r.status() !== 401) throw new Error(`anonymous answered ${r.status()}`)
  },
)

if (run) {
  await step(
    'the workspace streams the live run',
    async () => {
      await page.goto(`${base}/live/${run}/${route}`)
      await page
        .getByText(/Automated|Interactive|Starting|Stopping/)
        .first()
        .waitFor({ timeout: 30_000 })
      await page
        .getByText(/^Remaining \d+:\d\d$|^Starting$/)
        .first()
        .waitFor({ timeout: 60_000 })
      const deadline = Date.now() + 180_000
      for (;;) {
        const http = await count(/^HTTP requests/)
        const conns = await count(/^Connections/)
        const dns = await count(/^DNS requests/)
        const procs = await count(/^Processes/)
        const ok =
          (!expect.has('network') || (http > 0 && conns > 0 && dns > 0)) &&
          (!expect.has('processes') || procs > 0)
        if (ok) {
          info(
            `live counts: HTTP ${http}, connections ${conns}, DNS ${dns}, processes ${procs}`,
          )
          break
        }
        if (Date.now() > deadline)
          throw new Error(
            `counts stayed HTTP ${http}, connections ${conns}, DNS ${dns}, processes ${procs}`,
          )
        await page.waitForTimeout(3000)
      }
      await page.screenshot({ path: shot('workspace-live'), fullPage: true })
    },
    true,
  )

  if (expect.has('network')) {
    await step(
      'a request opens its details and a connection its stream',
      async () => {
        await openTab(/^HTTP requests/)
        await page.locator('table tbody tr').first().click()
        await page
          .locator('dialog[open]')
          .last()
          .getByText('Request details')
          .first()
          .waitFor({ timeout: 15_000 })
        await page
          .locator('dialog[open]')
          .last()
          .getByText('Response', { exact: true })
          .first()
          .waitFor()
        await page.screenshot({
          path: shot('workspace-request-details'),
          fullPage: true,
        })
        await page
          .getByRole('button', { name: "Open the connection's stream" })
          .first()
          .click()
        await page
          .getByText(/^\d+ of \d+$/)
          .first()
          .waitFor({ timeout: 30_000 })
        await page
          .locator('dialog[open]')
          .last()
          .getByText('Hex', { exact: true })
          .first()
          .click()
        await page.screenshot({
          path: shot('workspace-network-stream'),
          fullPage: true,
        })
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
      },
    )
  }

  if (expect.has('processes')) {
    await step(
      'the process tree opens a process with its details',
      async () => {
        await openTab(/^Processes/)
        const item = page.getByRole('treeitem').first()
        await item.waitFor({ timeout: 30_000 })
        await item.click()
        await page
          .getByText('Command line')
          .first()
          .waitFor({ timeout: 10_000 })
        await page.screenshot({
          path: shot('workspace-process-details'),
          fullPage: true,
        })
        await page.keyboard.press('Escape')
      },
    )
  }

  if (control) {
    await step('add time moves the session end', async () => {
      const before =
        (await page
          .getByText(/^Remaining \d+:\d\d$/)
          .first()
          .textContent()) ?? ''
      await page.getByRole('button', { name: 'Add time' }).click()
      await openTab(/^Actions/)
      await page
        .getByText(/^Added \d+ s$/)
        .first()
        .waitFor({ timeout: 20_000 })
      info(
        `timer before ${before}, after ${
          (await page
            .getByText(/^Remaining \d+:\d\d$/)
            .first()
            .textContent()) ?? ''
        }`,
      )
    })
    await step('take control and hand it back to the automation', async () => {
      await page.getByRole('button', { name: 'Take control' }).click()
      await page
        .getByText('You control this VM. Click and type inside it.')
        .first()
        .waitFor({ timeout: 20_000 })
      await page.screenshot({
        path: shot('workspace-analyst-drives'),
        fullPage: true,
      })
      await page.getByRole('button', { name: 'Hand back' }).click()
      await page.getByText('Automated').first().waitFor({ timeout: 20_000 })
      await page
        .getByText('Handed control back to the automation')
        .first()
        .waitFor({ timeout: 20_000 })
      await page.screenshot({
        path: shot('workspace-hand-back'),
        fullPage: true,
      })
    })
    await step('stop ends the session', async () => {
      await page.getByRole('button', { name: 'Stop' }).click()
      await page
        .getByText(/Stopping|The live session is over|Recorded/)
        .first()
        .waitFor({ timeout: 60_000 })
      await page
        .getByText(/^Stop \(stopped by the analyst\)$/)
        .first()
        .waitFor({ timeout: 20_000 })
      await page.screenshot({ path: shot('workspace-stopped'), fullPage: true })
    })
  }
} else {
  info('WORKSPACE_RUN unset: the live run steps are not run')
}

await done(browser)
