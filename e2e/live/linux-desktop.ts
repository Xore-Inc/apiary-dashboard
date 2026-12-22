// The Linux sandbox's desktop guest (APIARY#4182), as an administrator:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/linux-desktop.ts
//
// Read-only unless asked:
// 1. A URL run offers the Linux sandbox; with it picked, the browser select offers
//    the desktop image's browsers (Mozilla Firefox, Google Chrome) and not Edge,
//    and the Applications tab lists the image's LibreOffice, Thunderbird and
//    Firefox (the build-time inventory, #4224).
// 2. The guest OS picker names the Ubuntu desktop.
// DOC=<path to an .odt/.docx/.xlsx/.ods> uploads the document (when it is not a
//    captured sample yet) and checks Auto sends it to the Linux sandbox.
// PROOF=doc (with DOC) or PROOF=url (URL=<address>, BROWSER=firefox|chrome) queues
//    the run with live video, watches it on the live page (screenshots while it
//    runs), then waits for the report and checks its process tree (LibreOffice,
//    and the macro's shell for a document; the browser for a URL), its flows and
//    the recording. NET_MODE=isolated|guarded (default isolated).
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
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
    'linux-desktop: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const DOC = process.env.DOC?.trim() ?? ''
const PROOF = process.env.PROOF?.trim() ?? ''
const URL_TARGET = process.env.URL?.trim() || 'https://example.com/'
const BROWSER = process.env.BROWSER?.trim() || 'firefox'
const NET = process.env.NET_MODE?.trim() || 'isolated'
// JOB=<sandbox job> reads the process tree from that run's report (/reports/sandbox/<job>)
// instead of the payload's newest result (a URL's key can have runs of several routes).
const JOB = process.env.JOB?.trim() ?? ''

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

const disabled = async (l: Locator) =>
  (await l.isDisabled()) || (await l.getAttribute('aria-disabled')) === 'true'
const settle = (dialog: Locator) =>
  page
    .waitForFunction(
      () =>
        !/Checking the address|Reading the analyzers|Reading the sample|Uploading the file/.test(
          document.querySelector('[role="main"]')?.textContent ?? '',
        ),
      null,
      { timeout: 60_000 },
    )
    .then(() => dialog)

async function entry(): Promise<void> {
  await page.goto(`${base}/analysis/new`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await page
    .waitForLoadState('networkidle', { timeout: 30_000 })
    .catch(() => undefined)
}

async function openUrl(url: string): Promise<Locator> {
  await entry()
  const dialog = editorOf(page)
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.getByLabel('Address', { exact: true }).first().fill(url)
    await page.getByRole('button', { name: 'Analyze URL' }).click()
    if (
      await dialog.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      )
    )
      break
  }
  return settle(dialog)
}

async function only(dialog: Locator, route: string): Promise<void> {
  for (const other of [
    'Ghidra',
    'Rev·Deck',
    'Linux sandbox',
    'Windows sandbox',
    'CAPE',
    'Browser-only check',
    'GitHub analysis',
    'Static tools',
    'Static analysis',
  ]) {
    const box = dialog
      .getByRole('checkbox', { name: new RegExp(`^${other}`) })
      .first()
    if (!(await box.count()) || (await disabled(box))) continue
    const on = other === route
    if ((await box.isChecked()) !== on) await box.setChecked(on)
  }
}

const close = async () => {
  await page.keyboard.press('Escape')
  const discard = page.getByRole('button', { name: /Discard|Close without/ })
  if (await discard.isVisible().catch(() => false)) await discard.click()
}

let dialog: Locator = editorOf(page)

await step('a-url-run-offers-the-linux-desktop-and-its-browsers', async () => {
  dialog = await openUrl(URL_TARGET)
  await toPro(dialog)
  const linux = dialog.getByRole('checkbox', { name: /^Linux sandbox/ }).first()
  if (await disabled(linux))
    throw new Error('the Linux sandbox cannot be picked for a link')
  await only(dialog, 'Linux sandbox')
  const select = dialog.getByRole('combobox', { name: 'Browser', exact: true })
  await select.waitFor({ timeout: 15_000 })
  if (await select.isDisabled())
    throw new Error('the browser select is disabled for a Linux URL run')
  await select.click()
  const listbox = page.getByRole('listbox').last()
  for (const name of ['Mozilla Firefox', 'Google Chrome']) {
    const option = listbox.getByRole('option', { name: new RegExp(name) })
    if ((await option.getAttribute('aria-disabled')) === 'true')
      throw new Error(`${name} is not offered on the Linux desktop`)
  }
  const edge = listbox.getByRole('option', { name: /Microsoft Edge/ })
  if (
    (await edge.count()) &&
    (await edge.getAttribute('aria-disabled')) !== 'true'
  )
    throw new Error('Edge is offered on the Linux desktop')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: shot('url-linux') })
})

await step('the-applications-tab-lists-the-desktop-image', async () => {
  const apps = dialog.getByRole('tab', { name: /^Applications \((\d+)\)/ })
  const label = (await apps.textContent()) ?? ''
  const count = Number(/\((\d+)\)/.exec(label)?.[1] ?? '0')
  if (count < 10) throw new Error(`Applications lists ${count}`)
  await apps.click()
  for (const name of [/LibreOffice Writer/, /Thunderbird/, /Firefox/])
    await dialog
      .getByRole('cell', { name })
      .first()
      .waitFor({ timeout: 10_000 })
  await page.screenshot({ path: shot('applications') })
})

await step('the-guest-os-picker-names-the-ubuntu-desktop', async () => {
  const text = (await dialog.textContent()) ?? ''
  if (!/Ubuntu 26\.04 LTS desktop/.test(text))
    throw new Error('the dialog does not name the Ubuntu desktop')
  await close()
})

let docSha = ''
if (DOC) {
  await step(
    'a-document-goes-to-the-linux-desktop',
    async () => {
      const bytes = readFileSync(DOC)
      docSha = createHash('sha256').update(bytes).digest('hex')
      await entry()
      await page.locator('input[type="file"]').first().setInputFiles(DOC)
      dialog = await settle(editorOf(page))
      const upload = dialog.getByRole('button', { name: 'Upload and analyze' })
      if (await upload.isVisible().catch(() => false)) await upload.click()
      // A new file shows its SHA-256 after the upload; one that is already stored
      // (an earlier upload or capture) shows its classification instead.
      await dialog
        .getByText(
          new RegExp(
            `${docSha.slice(0, 16)}|OpenDocument file|Office Open XML document`,
          ),
        )
        .first()
        .waitFor({ timeout: 60_000 })
      await toPro(dialog)
      const states = await analyzerStates(dialog)
      if (!states['Linux sandbox']?.checked)
        throw new Error(
          `Auto did not pick the Linux sandbox for a document: ${JSON.stringify(states)}`,
        )
      await page.screenshot({ path: shot('document-auto') })
    },
    PROOF === 'doc',
  )
}

// RUN_ID=<run id> skips queueing and watching and checks that run's report.
let runId = process.env.RUN_ID?.trim() ?? ''
const queue = runId === ''
if ((PROOF === 'doc' || PROOF === 'url') && queue) {
  await step(
    'queue the proof run with live video',
    async () => {
      if (PROOF === 'url') {
        dialog = await openUrl(URL_TARGET)
        await toPro(dialog)
      }
      await only(dialog, 'Linux sandbox')
      if (PROOF === 'url') {
        await dialog
          .getByRole('combobox', { name: 'Browser', exact: true })
          .click()
        await page
          .getByRole('option', {
            name: BROWSER === 'chrome' ? /Google Chrome/ : /Mozilla Firefox/,
          })
          .first()
          .click()
      }
      const labels: Record<string, RegExp> = {
        isolated: /Isolated/,
        guarded: /Guarded/,
      }
      await dialog
        .getByRole('radiogroup', { name: 'Network mode' })
        .getByRole('radio', { name: labels[NET] ?? /Isolated/ })
        .first()
        .check()
      await dialog.getByRole('switch', { name: 'Live video' }).first().click()
      // A run's id is a digest of its target and options: COMMAND_LINE makes a
      // repeat proof a new run (LibreOffice takes e.g. --nologo).
      if (process.env.COMMAND_LINE)
        await dialog
          .getByRole('textbox', { name: 'Command line' })
          .first()
          .fill(process.env.COMMAND_LINE)
      await page.screenshot({ path: shot(`dialog-${PROOF}`) })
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
      if (!runId) throw new Error('no run id in the banner')
      info(`RUN_ID=${runId}`)
    },
    true,
  )

  await step('the run is watched live on the desktop', async () => {
    await page.goto(`${base}/live/${runId}/linux-sandbox`, {
      waitUntil: 'load',
      timeout: 60_000,
    })
    const screen = page.locator('[data-vnc-state]').first()
    const deadline = Date.now() + 420_000
    for (;;) {
      const state = await screen
        .getAttribute('data-vnc-state', { timeout: 15_000 })
        .catch(() => null)
      if (state === 'connected') break
      if (Date.now() > deadline)
        throw new Error(`never connected (last state ${state ?? 'none'})`)
      await page.waitForTimeout(5000)
      const again = page.getByRole('button', { name: 'Reconnect' })
      if (
        state !== 'connecting' &&
        (await again.count()) &&
        !(await disabled(again))
      )
        await again.click()
    }
    for (let i = 0; i < 6; i += 1) {
      await page.waitForTimeout(15_000)
      await page.screenshot({ path: shot(`live-${PROOF}-${i}`) })
    }
  })
}
if (PROOF === 'doc' || PROOF === 'url') {
  await step(
    'the report shows the process tree, flows and recording',
    async () => {
      const deadline = Date.now() + 900_000
      let tree = ''
      for (;;) {
        const status = await page.evaluate(
          async (id) =>
            (
              await fetch(`/api/run-recording/${id}/linux-sandbox`, {
                headers: { range: 'bytes=0-1' },
              })
            ).status,
          runId,
        )
        if (status === 206) break
        if (Date.now() > deadline)
          throw new Error(
            `no recording 15 minutes after the run started (last status ${status})`,
          )
        await page.waitForTimeout(15_000)
      }
      // A URL run's result is keyed by the URL's SHA-256 (the backend's url_key).
      const target =
        PROOF === 'doc'
          ? docSha
          : createHash('sha256').update(new URL(URL_TARGET).href).digest('hex')
      for (;;) {
        await page
          .goto(
            // The process tree is in the Sandbox tab's Behavior section.
            JOB
              ? `${base}/reports/sandbox/${JOB}`
              : `${base}/payloads/${target}/sandbox?section=behavior`,
            { waitUntil: 'load', timeout: 60_000 },
          )
          .catch(() => undefined)
        const panel = page
          .getByText(JOB ? /^Processes \(\d+\)/ : /^Process tree \(\d+\)/)
          .first()
        if (
          await panel.waitFor({ timeout: 20_000 }).then(
            () => true,
            () => false,
          )
        ) {
          // The panel's rows follow its heading; the page text holds them all.
          tree = await page.evaluate(() => {
            const text = document.body.innerText
            return text.slice(
              Math.max(0, text.search(/Process(es| tree) \(\d+\)/)),
            )
          })
          await panel.scrollIntoViewIfNeeded().catch(() => undefined)
          break
        }
        if (Date.now() > deadline)
          throw new Error('the report never showed a process tree')
        await page.waitForTimeout(15_000)
      }
      await page.screenshot({ path: shot(`report-${PROOF}`) })
      const want =
        PROOF === 'doc'
          ? [/soffice/, /\bsh\b|\/bin\/sh/]
          : [BROWSER === 'chrome' ? /chrome/ : /firefox/]
      for (const re of want)
        check(re.test(tree), `process tree has ${re}`, tree.slice(0, 200))
    },
  )
}

if (pageErrors.length) fail('no-page-errors', pageErrors.join(' | '))
else pass('no-page-errors')
await done(browser)
