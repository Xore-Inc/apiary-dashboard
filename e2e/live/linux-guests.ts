// The Linux sandbox's Debian ARM and Android 14 guests (APIARY#4182), as an administrator:
//
//   BETA_URL=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… FILE=<sample> OS=debian-arm|android14 bun e2e/live/linux-guests.ts
//
// Read-only unless asked:
// 1. FILE (an arm64 ELF for Debian ARM, an APK for Android) is uploaded when it is
//    not a stored sample yet; the Linux sandbox can be picked for it.
// 2. The Operating system picker offers "Debian 13 server · ARM64" and
//    "Android 14 · 64-bit" (enabled while the host reports the image ready), and
//    choosing OS keeps the Linux sandbox picked.
// PROOF=1 queues the run in the isolated mode on that guest (FRESH=1: a new run even
//    when an identical one exists) and waits for its
//    report on the payload's Sandbox tab (up to 20 minutes; the arm64 guest is
//    emulated). RUN_ID=<run id> skips queueing and only checks the report.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
  adminSignedIn,
  adminStatePath,
  base,
  done,
  fail,
  info,
  launch,
  pass,
  shot,
} from './lib'
import { analyzerStates, editorOf, toPro } from './run-dialog-lib'
import type { Locator, Page } from 'playwright-core'

if (!adminStatePath) {
  info(
    'linux-guests: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const FILE = process.env.FILE?.trim() ?? ''
const OS = process.env.OS?.trim() || 'debian-arm'
const PROOF = process.env.PROOF?.trim() === '1'
const LABEL: Partial<Record<string, RegExp>> = {
  'debian-arm': /Debian 13 server · ARM64/,
  android14: /Android 14 · 64-bit/,
}
const WANT = LABEL[OS]
if (!FILE || !WANT) {
  info('linux-guests: SKIPPED, set FILE=<sample> and OS=debian-arm|android14')
  process.exit(0)
}

const sha = createHash('sha256').update(readFileSync(FILE)).digest('hex')
const browser = await launch()
const context = await adminSignedIn(browser)
const page: Page = await context.newPage()
await page.setViewportSize({ width: 1440, height: 1000 })
const pageErrors: string[] = []
page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))

async function step(
  label: string,
  run: () => Promise<void>,
  fatal = false,
): Promise<void> {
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
    if (fatal) await done(browser)
  }
}

let dialog: Locator = editorOf(page)
let runId = process.env.RUN_ID?.trim() ?? ''

if (!runId) {
  await step(
    'the sample opens the run dialog with the Linux sandbox',
    async () => {
      await page.goto(`${base}/analysis/new`, {
        waitUntil: 'load',
        timeout: 90_000,
      })
      await page
        .waitForLoadState('networkidle', { timeout: 30_000 })
        .catch(() => undefined)
      await page.locator('input[type="file"]').first().setInputFiles(FILE)
      dialog = editorOf(page)
      await dialog.waitFor({ timeout: 30_000 })
      const upload = dialog.getByRole('button', { name: 'Upload and analyze' })
      // A new file offers the upload; a stored one shows its classification straight away.
      if (
        await upload.waitFor({ timeout: 20_000 }).then(
          () => true,
          () => false,
        )
      ) {
        await upload.click()
        await dialog
          .getByText(new RegExp(`${sha.slice(0, 16)}|ELF|Android|APK|Zip`))
          .first()
          .waitFor({ timeout: 90_000 })
      }
      await page.waitForFunction(
        () =>
          !/Reading the analyzers|Reading the sample|Uploading the file/.test(
            document.querySelector('[role="main"]')?.textContent ?? '',
          ),
        null,
        { timeout: 90_000 },
      )
      await toPro(dialog)
      const states = await analyzerStates(dialog)
      info(`analyzers: ${JSON.stringify(states)}`)
      const linux = dialog
        .getByRole('checkbox', { name: /^Linux sandbox/ })
        .first()
      if (
        (await linux.isDisabled()) ||
        (await linux.getAttribute('aria-disabled')) === 'true'
      )
        throw new Error('the Linux sandbox cannot be picked for this sample')
      for (const other of [
        'Windows sandbox',
        'CAPE',
        'Ghidra',
        'Rev·Deck',
        'GitHub analysis',
      ]) {
        const box = dialog
          .getByRole('checkbox', { name: new RegExp(`^${other}`) })
          .first()
        if (
          (await box.count()) &&
          !(await box.isDisabled()) &&
          (await box.isChecked())
        )
          await box.setChecked(false)
      }
      if (!(await linux.isChecked())) await linux.setChecked(true)
      await page.screenshot({ path: shot('dialog') })
    },
    true,
  )

  await step(
    `the operating system picker offers the guest (${OS})`,
    async () => {
      await dialog
        .getByRole('combobox', { name: 'Operating system' })
        .first()
        .click()
      const listbox = page.getByRole('listbox').last()
      const texts = await listbox.getByRole('option').allTextContents()
      info(`picker: ${texts.join(' | ')}`)
      for (const re of Object.values(LABEL))
        if (re && !texts.some((t) => re.test(t)))
          throw new Error(`the picker does not offer ${String(re)}`)
      const option = listbox.getByRole('option', { name: WANT }).first()
      if ((await option.getAttribute('aria-disabled')) === 'true')
        throw new Error(
          `${OS} is disabled: ${(await option.textContent()) ?? ''}`,
        )
      await page.screenshot({ path: shot('picker') })
      await option.click()
      const linux = dialog
        .getByRole('checkbox', { name: /^Linux sandbox/ })
        .first()
      if (!(await linux.isChecked()))
        throw new Error('choosing the guest dropped the Linux sandbox')
      const text = (await dialog.textContent()) ?? ''
      if (!WANT.test(text.replace(/\s+/g, ' ')))
        info('the chosen guest label is not repeated in the dialog text')
      await page.screenshot({ path: shot(`chosen-${OS}`) })
    },
    PROOF,
  )

  if (PROOF) {
    await step(
      'queue the proof run (isolated)',
      async () => {
        const isolated = dialog
          .getByRole('radiogroup', { name: 'Network mode' })
          .getByRole('radio', { name: /Isolated/ })
          .first()
        if (await isolated.count()) await isolated.check()
        // A run's id is a digest of the sample and its options: FRESH=1 shortens the
        // duration by a few steps so the proof is a new run, not the earlier one again.
        if (process.env.FRESH === '1') {
          const slider = dialog
            .getByRole('slider', { name: 'Duration' })
            .first()
          await slider.focus()
          for (let i = 0; i < (Date.now() % 7) + 1; i += 1)
            await page.keyboard.press('ArrowLeft')
        }
        await page.screenshot({ path: shot('before-run') })
        await dialog.getByRole('button', { name: 'Run analysis' }).click()
        const banner = page
          .getByText(
            /Run run_[0-9a-f]{64} queued|An identical run is already in flight|An identical run already exists/,
          )
          .first()
        await banner.waitFor({ timeout: 30_000 })
        runId =
          ((await banner.textContent()) ?? '').match(/run_[0-9a-f]{64}/)?.[0] ??
          ''
        if (!runId)
          throw new Error(
            `no run id in the banner: ${(await banner.textContent()) ?? ''}`,
          )
        info(`RUN_ID=${runId}`)
      },
      true,
    )
  }
}

if (PROOF || runId) {
  await step('the report shows the guest run', async () => {
    const deadline = Date.now() + 1_200_000
    for (;;) {
      await page
        .goto(`${base}/payloads/${sha}/sandbox`, {
          waitUntil: 'load',
          timeout: 60_000,
        })
        .catch(() => undefined)
      await page.waitForTimeout(5000)
      const text = await page.evaluate(() => document.body.innerText)
      const want =
        OS === 'android14'
          ? /android14|Android 14/i
          : /debian-arm64|Debian 13|aarch64/i
      if (want.test(text) && /Sandbox result/.test(text)) {
        await page.screenshot({ path: shot(`report-${OS}`), fullPage: true })
        info(text.slice(0, 600).replace(/\s+/g, ' '))
        break
      }
      if (Date.now() > deadline) {
        await page.screenshot({
          path: shot(`report-missing-${OS}`),
          fullPage: true,
        })
        throw new Error('no report of the guest run within 20 minutes')
      }
      await page.waitForTimeout(30_000)
    }
  })
}

if (pageErrors.length) fail('no-page-errors', pageErrors.join(' | '))
else pass('no-page-errors')
await done(browser)
