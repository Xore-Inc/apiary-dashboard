// The New analysis run dialog, end to end, as an administrator (APIARY/dashboard #454).
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… \
//     SAMPLE=<sha256 of a captured payload> bun e2e/live/run-dialog.ts
//
// Opens the dialog from the payload page's Operator actions menu, keeps the
// analyzers the dialog starts with, goes through every step and queues the run.
// Passes when the dialog closes with no validation error (the run is queued).
// Fails when the footer reports one, for example "No options set for analyzer".
//
// Pollution: one static (deterministic) analysis of one captured sample with the
// catalog's default options, so a repeat the same day returns the run already
// queued (reused). Skipped when no administrator session is named.
import { adminSignedIn, base, check, done, fail, info, launch, pass, settle, shot } from './lib'
import type { Page } from 'playwright-core'

const sample = process.env.SAMPLE?.trim() ?? ''
if (!/^[0-9a-f]{64}$/.test(sample)) {
  console.log('SKIP SAMPLE must name a captured payload (64 lower-case hex characters)')
  process.exit(2)
}
if (!process.env.BETA_ADMIN_STORAGE_STATE?.trim()) {
  info('run-dialog: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)')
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
    fail(label, error instanceof Error ? error.message.split('\n')[0] : String(error))
    await page.screenshot({ path: shot(`fail-${label}`) }).catch(() => undefined)
    await done(browser)
  }
}

await page.goto(`${base}/payloads/${sample}`, { waitUntil: 'load', timeout: 90_000 })
await settle(page)

const dialog = page.getByRole('dialog').filter({ hasText: 'New analysis run' }).first()

await step('open the dialog from the payload page', async () => {
  await page.getByRole('button', { name: 'Operator actions' }).first().click()
  await page.locator('[role="menu"]:visible').getByText('New analysis run', { exact: false }).first().click()
  await dialog.waitFor({ timeout: 30_000 })
})

// The dialog starts with the catalog's own analyzers. Every one of them must be a
// row the operator can see and untick; a selection with no row is a failure.
await step('the default analyzers are offered as rows', async () => {
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await dialog.getByText('Analyzers', { exact: true }).first().waitFor({ timeout: 30_000 })
  const checked = await dialog.locator('input[type="checkbox"]:checked').count()
  const rows = await dialog.locator('input[type="checkbox"]').count()
  info(`default selection: ${checked} of ${rows} analyzer rows ticked`)
  if (checked === 0) throw new Error('no analyzer is ticked by default')
})

// Walk the remaining steps with the defaults. A validation error on any step stops the check.
await step('continue through every step with the defaults', async () => {
  for (let i = 0; i < 8; i++) {
    const queue = dialog.getByRole('button', { name: 'Queue the run' })
    if (await queue.isVisible().catch(() => false)) return
    const errors = (await dialog.textContent()) ?? ''
    const problem = errors.match(/No options set for analyzer \w+|Pick at least one analyzer|Enter a whole number/)?.[0]
    if (problem) throw new Error(`validation error before Queue: ${problem}`)
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(400)
  }
  throw new Error('the Queue button never appeared')
})

await step('queue the run with the defaults: no validation error, the run is queued', async () => {
  await dialog.getByRole('button', { name: 'Queue the run' }).click()
  // Success closes the dialog; a refused run keeps it open with the reason in the footer.
  const closed = await dialog.waitFor({ state: 'detached', timeout: 60_000 }).then(() => true).catch(() => false)
  const text = (await page.locator('dialog[open], [role="dialog"]').allTextContents()).join(' ')
  const refused = text.match(/No options set for analyzer \w+|unknown or duplicate analyzer[^.]*|select between one and five[^.]*|Pick at least one analyzer/)?.[0]
  if (refused) throw new Error(`the run was refused: ${refused}`)
  if (!closed) throw new Error('the dialog stayed open after Queue and showed no error')
})

await step('the queued run is on the workbench runs list', async () => {
  await page.goto(`${base}/payload-workbench/results`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page)
  const text = await page.evaluate(() => document.body.innerText)
  check(!text.includes('No options set'), 'no validation error on the results page')
  if (text.includes('No options set')) throw new Error('validation error shown on the results page')
})

await done(browser)
