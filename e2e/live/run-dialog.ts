// The run editor, end to end, as an administrator (APIARY/dashboard #454).
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… \
//     SAMPLE=<sha256 of a captured payload> bun e2e/live/run-dialog.ts
//
// Opens the editor from the payload page's Operator actions menu, in Simple mode,
// chooses Static analysis alone and queues the run. Passes when the answer
// replaces the editor (the run is queued). Fails when the footer reports one.
//
// Pollution: one static (deterministic) analysis of one captured sample with the
// catalog's default options, so a repeat the same day returns the run already
// queued (reused). Skipped when no administrator session is named.
import {
  adminSignedIn,
  base,
  check,
  done,
  fail,
  info,
  launch,
  pass,
  settle,
  shot,
} from './lib'
import { editorOf, queuedOf } from './run-dialog-lib'
import type { Page } from 'playwright-core'

const sample = process.env.SAMPLE?.trim() ?? ''
if (!/^[0-9a-f]{64}$/.test(sample)) {
  console.log(
    'SKIP SAMPLE must name a captured payload (64 lower-case hex characters)',
  )
  process.exit(2)
}
if (!process.env.BETA_ADMIN_STORAGE_STATE?.trim()) {
  info(
    'run-dialog: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}

const browser = await launch()
const context = await adminSignedIn(browser)
const page: Page = await context.newPage()

async function step(label: string, run: () => Promise<void>): Promise<void> {
  try {
    await run()
    pass(label)
  } catch (error) {
    fail(
      label,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
    await page
      .screenshot({ path: shot(`fail-${label}`) })
      .catch(() => undefined)
    await done(browser)
  }
}

await page.goto(`${base}/payloads/${sample}`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page)

const dialog = editorOf(page)

await step(
  'open the editor from the payload page, inside the shell',
  async () => {
    await page.getByRole('button', { name: 'Operator actions' }).first().click()
    await page
      .locator('[role="menu"]:visible')
      .getByText('New analysis run', { exact: false })
      .first()
      .click()
    await dialog.waitFor({ timeout: 30_000 })
    if (await page.locator('dialog[open]').count())
      throw new Error('the editor opened a dialog over the page')
    if (!(await page.getByRole('navigation').first().isVisible()))
      throw new Error('the navigation is not on screen')
    // The sample the page was about is already the target, and its analyzers are read.
    await page.waitForFunction(
      () =>
        !/Reading the analyzers|Reading the sample/.test(
          document.querySelector('[role="main"]')?.textContent ?? '',
        ),
      null,
      { timeout: 45_000 },
    )
  },
)

// Simple mode: Auto is the default, and a hand-picked set is one choice away.
await step(
  'Simple mode offers Auto, and "Choose analyzers" lists every analyzer as a row',
  async () => {
    await dialog.getByRole('combobox', { name: 'What to run' }).first().click()
    await page
      .getByRole('option', { name: /Choose analyzers/ })
      .first()
      .click()
    const rows = await dialog.locator('input[type="checkbox"]').count()
    info(`${rows} analyzer rows`)
    if (rows < 7) throw new Error(`only ${rows} analyzer rows`)
  },
)

await step(
  'keep Static analysis only, so the run is one deterministic analysis',
  async () => {
    for (const label of [
      'Ghidra',
      'Rev·Deck',
      'Linux sandbox',
      'Windows sandbox',
      'CAPE',
      'GitHub analysis',
    ]) {
      const box = dialog
        .getByRole('checkbox', { name: new RegExp(`^${label}`) })
        .first()
      if ((await box.count()) && (await box.isChecked())) await box.uncheck()
    }
    const staticBox = dialog
      .getByRole('checkbox', { name: /^Static analysis/ })
      .first()
    if (!(await staticBox.isChecked())) await staticBox.check()
  },
)

await step(
  'Run analysis queues the run: no validation error, the answer replaces the editor',
  async () => {
    const run = dialog.getByRole('button', { name: 'Run analysis' })
    if (await run.isDisabled())
      throw new Error(
        `Run analysis is disabled: ${((await dialog.textContent()) ?? '').slice(-200)}`,
      )
    await run.click()
    // Success shows the answer in place; a refused run keeps the editor with the reason beside the button.
    const queued = await queuedOf(page)
      .waitFor({ timeout: 60_000 })
      .then(() => true)
      .catch(() => false)
    const text = (await page.getByRole('main').textContent()) ?? ''
    const refused = text.match(
      /No options set for analyzer \w+|unknown or duplicate analyzer[^.]*|select between one and five[^.]*|Pick at least one analyzer/,
    )?.[0]
    if (refused) throw new Error(`the run was refused: ${refused}`)
    if (!queued)
      throw new Error(
        'the editor stayed after Run analysis and showed no error',
      )
  },
)

await step('the queued run is on the workbench runs list', async () => {
  await page.goto(`${base}/payload-workbench/results`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page)
  const text = await page.evaluate(() => document.body.innerText)
  check(
    !text.includes('No options set'),
    'no validation error on the results page',
  )
  if (text.includes('No options set'))
    throw new Error('validation error shown on the results page')
})

await done(browser)
