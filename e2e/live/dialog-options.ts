// The run dialog's options that used to be disabled, as an administrator
// (APIARY #4221 URL targets and the Browser-only check, #4222 uploads, #4223 tools
// collection, #4224 image inventory, #4225 statictools, #4226 auto-delete text,
// #4228 share links at queue time).
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     SAMPLE_PE=<sha256 of a runnable PE> bun e2e/live/dialog-options.ts
//
// Read-only unless asked:
//   UPLOAD=1      uploads one random text file, one email and one tools file
//                 (stored as uploaded payloads / tools; nothing runs)
//   PROOF_LINK=1  queues one static-analysis run of SAMPLE_PE with privacy "Link"
//                 and checks the link and its code are shown once (no detonation)
// Skipped without an administrator session.
import { createHash, randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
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
  shots,
} from './lib'
import {
  analyzerStates,
  editorOf,
  pickSample,
  queuedOf,
  toPro,
} from './run-dialog-lib'
import type { Locator, Page } from 'playwright-core'

if (!adminStatePath) {
  info(
    'dialog-options: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const PE = process.env.SAMPLE_PE?.trim() ?? ''
if (!/^[0-9a-f]{64}$/.test(PE)) {
  console.log(
    'SKIP SAMPLE_PE must name a captured PE (64 lower-case hex characters)',
  )
  process.exit(2)
}
const UPLOAD = process.env.UPLOAD === '1'
const PROOF_LINK = process.env.PROOF_LINK === '1'

const browser = await launch()
const context = await adminSignedIn(browser)
const page: Page = await context.newPage()
await page.setViewportSize({ width: 1440, height: 1000 })
const pageErrors: string[] = []
page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))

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
  }
}

const settleDialog = (dialog: Locator) =>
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

async function openUrl(url: string, browserOnly = false): Promise<Locator> {
  await entry()
  const dialog = editorOf(page)
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (browserOnly) {
      await page.getByLabel('Address to check').fill(url)
      await page.getByRole('button', { name: 'Check link' }).click()
    } else {
      await page.getByLabel('Address', { exact: true }).first().fill(url)
      await page.getByRole('button', { name: 'Analyze URL' }).click()
    }
    if (
      await dialog.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      )
    )
      break
  }
  return settleDialog(dialog)
}

const runButton = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Run analysis' })
const close = async () => {
  await page.keyboard.press('Escape')
  const discard = page.getByRole('button', { name: /Discard|Close without/ })
  if (await discard.isVisible().catch(() => false)) await discard.click()
}

await step('url-run-offers-the-images-browsers', async () => {
  const dialog = await openUrl('https://example.com/')
  const text = await dialog.textContent()
  if (/arrives with URL mode|#4221/.test(text ?? ''))
    throw new Error('the dialog still says URL mode arrives later')
  await toPro(dialog)
  const states = await analyzerStates(dialog)
  if (!states['Windows sandbox']?.checked)
    throw new Error(
      `Auto did not pick the Windows sandbox for a link: ${JSON.stringify(states)}`,
    )
  if (states['Static analysis']?.checked)
    throw new Error('static analysis was picked for a link')
  const select = dialog.getByRole('combobox', { name: 'Browser', exact: true })
  if (await select.isDisabled())
    throw new Error('the browser select is disabled for a URL run')
  await select.click()
  const listbox = page.getByRole('listbox').last()
  for (const name of ['Microsoft Edge', 'Mozilla Firefox']) {
    const option = listbox.getByRole('option', { name: new RegExp(name) })
    if ((await option.getAttribute('aria-disabled')) === 'true')
      throw new Error(`${name} is not offered on win11`)
  }
  await page.keyboard.press('Escape')
  if (await runButton(dialog).isDisabled())
    throw new Error('Run is disabled for a valid URL run')
  await page.screenshot({ path: shot('url-pro') })
})

await step('image-inventory-tabs-list-the-golden-image', async () => {
  const dialog = editorOf(page)
  const apps = dialog.getByRole('tab', { name: /^Applications \((\d+)\)/ })
  const label = (await apps.textContent()) ?? ''
  const count = Number(/\((\d+)\)/.exec(label)?.[1] ?? '0')
  if (count < 5) throw new Error(`Applications lists ${count}`)
  await apps.click()
  await dialog
    .getByRole('cell', { name: 'Microsoft Edge', exact: true })
    .waitFor({ timeout: 10_000 })
  await dialog.getByRole('tab', { name: /^Hot fixes \(\d+\)/ }).click()
  await dialog
    .getByRole('tabpanel')
    .getByText(/Cumulative update|KB\d+/)
    .first()
    .waitFor({ timeout: 10_000 })
  await page.screenshot({ path: shot('image-tabs') })
  await close()
})

await step('browser-only-check-is-runnable', async () => {
  const dialog = await openUrl('https://example.com/', true)
  await dialog
    .getByRole('heading', { name: 'Network' })
    .waitFor({ timeout: 15_000 })
  const guarded = dialog.getByRole('radio', { name: /Guarded internet/ })
  if (!(await guarded.isChecked()))
    throw new Error(
      'the Browser-only check does not default to the guarded network',
    )
  if (await runButton(dialog).isDisabled()) {
    const status = await dialog
      .locator('[role="status"], [data-status]')
      .allTextContents()
    throw new Error(`Run is disabled: ${status.join(' | ')}`)
  }
  await page.screenshot({ path: shot('browser-only') })
  await close()
})

await step(
  'statictools-is-selectable-alone-and-auto-delete-covers-every-analyzer',
  async () => {
    await entry()
    const dialog = editorOf(page)
    await page
      .getByRole('button', { name: 'Choose a captured sample' })
      .click({ timeout: 30_000 })
    await dialog.waitFor({ timeout: 15_000 })
    await pickSample(page, dialog, PE)
    await toPro(dialog)
    const box = dialog.getByRole('checkbox', { name: /^Static tools/ }).first()
    if (
      (await box.isDisabled()) ||
      (await box.getAttribute('aria-disabled')) === 'true'
    )
      throw new Error('Static tools cannot be ticked on its own')
    const text = (await dialog.textContent()) ?? ''
    if (!/every artifact of every analyzer/.test(text))
      throw new Error(
        'the auto-delete text does not say it covers every analyzer',
      )
    await dialog.getByRole('radio', { name: /^Link/ }).click()
    await dialog.getByLabel('Label for link 1').waitFor({ timeout: 5000 })
    await page.screenshot({ path: shot('statictools-link') })
    await close()
  },
)

if (UPLOAD) {
  const dir = shots
  const token = randomBytes(12).toString('hex')
  const sampleFile = join(dir, `upload-${token}.txt`)
  writeFileSync(sampleFile, `APIARY dialog-options live check ${token}\n`)
  const sampleSha = createHash('sha256')
    .update(`APIARY dialog-options live check ${token}\n`)
    .digest('hex')
  const eml = join(dir, `mail-${token}.eml`)
  const attachment = Buffer.from(`attachment ${token}\n`).toString('base64')
  writeFileSync(
    eml,
    [
      'From: Test <test@example.com>',
      'To: soc@example.com',
      `Subject: dialog-options ${token}`,
      'Date: Wed, 2 Dec 2026 10:00:00 +0000',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="b1"',
      '',
      '--b1',
      'Content-Type: text/plain',
      '',
      `See https://example.com/${token} please`,
      '--b1',
      'Content-Type: text/plain',
      `Content-Disposition: attachment; filename="note-${token}.txt"`,
      'Content-Transfer-Encoding: base64',
      '',
      attachment,
      '--b1--',
      '',
    ].join('\r\n'),
  )

  await step('an-unknown-file-is-uploaded-under-its-sha256', async () => {
    await entry()
    await page.locator('input[type="file"]').first().setInputFiles(sampleFile)
    const dialog = await settleDialog(editorOf(page))
    await dialog
      .getByText('Not among the captured samples', { exact: true })
      .waitFor({ timeout: 30_000 })
    await dialog.getByRole('button', { name: 'Upload and analyze' }).click()
    await dialog.getByText(sampleSha).waitFor({ timeout: 60_000 })
    await page.screenshot({ path: shot('upload') })
    await close()
  })

  await step('an-email-gives-its-attachment-and-link', async () => {
    await entry()
    await page.locator('input[type="file"]').first().setInputFiles(eml)
    const dialog = await settleDialog(editorOf(page))
    await dialog.getByRole('button', { name: 'Upload and analyze' }).click()
    await dialog
      .getByText(/EML · .*1 attachment\(s\), 1 link\(s\)/)
      .waitFor({ timeout: 60_000 })
    await dialog
      .getByRole('combobox', { name: /Analyze a part of the email/ })
      .click()
    await page
      .getByRole('option', {
        name: new RegExp(`Link https://example.com/${token}`),
      })
      .click()
    await dialog.getByLabel('Address').first().waitFor({ timeout: 10_000 })
    const value = await dialog.getByLabel('Address').first().inputValue()
    if (value !== `https://example.com/${token}`)
      throw new Error(`the link target is ${value}`)
    await page.screenshot({ path: shot('email') })
    await close()
  })

  await step('a-tools-collection-file-is-uploaded', async () => {
    const dialog = await openUrl('https://example.com/')
    await toPro(dialog)
    // URL runs take no tools; a Windows file run does.
    await dialog.getByText('Sample', { exact: true }).first().click()
    await pickSample(page, dialog, PE)
    const windows = dialog
      .getByRole('checkbox', { name: /^Windows sandbox/ })
      .first()
    if (!(await windows.isChecked())) await windows.click()
    // CAPE places no files in its guest, so it would (rightly) disable the tools tab.
    const cape = dialog.getByRole('checkbox', { name: /^CAPE/ }).first()
    if ((await cape.count()) && (await cape.isChecked())) await cape.click()
    await dialog.getByRole('tab', { name: /^Tools collection/ }).click()
    const tool = join(dir, `tool-${token}.txt`)
    writeFileSync(tool, `tool ${token}\n`)
    await dialog
      .locator('#run-image-panel input[type="file"]')
      .setInputFiles(tool)
    await dialog
      .getByText(`tool-${token}.txt`)
      .first()
      .waitFor({ timeout: 60_000 })
    await page.screenshot({ path: shot('tools') })
    await close()
  })
}

if (PROOF_LINK) {
  await step('a-link-run-shows-its-share-link-and-code-once', async () => {
    await entry()
    const dialog = editorOf(page)
    await page
      .getByRole('button', { name: 'Choose a captured sample' })
      .click({ timeout: 30_000 })
    await pickSample(page, dialog, PE)
    await toPro(dialog)
    for (const name of [
      'Ghidra',
      'CAPE',
      'Windows sandbox',
      'Rev·Deck',
      'Static tools',
    ]) {
      const box = dialog
        .getByRole('checkbox', { name: new RegExp(`^${name}`) })
        .first()
      if ((await box.count()) && (await box.isChecked())) await box.click()
    }
    await dialog.getByRole('radio', { name: /^Link/ }).click()
    await dialog
      .getByLabel('Label for link 1')
      .fill('dialog-options live check')
    await runButton(dialog).click()
    // The heading, not the Link option's "share links made now" (getByText is case-insensitive).
    const queued = queuedOf(page)
    await queued
      .getByRole('heading', { name: 'Share links made', exact: true })
      .waitFor({ timeout: 60_000 })
    const code = await queued.locator('code, [class*="code"]').allTextContents()
    if (!code.some((c) => /\/shared\//.test(c)))
      throw new Error('no share link shown')
    // No screenshot here: the page shows the link's access code.
    await queued.getByRole('link', { name: 'Analysis results' }).click()
    await page.getByText('Leave without the codes?').waitFor({ timeout: 5000 })
    await page.getByRole('button', { name: 'Stay' }).click()
    await queued
      .getByRole('button', { name: 'I have copied the codes' })
      .click()
    await queued.getByRole('link', { name: 'Analysis results' }).click()
    await queued.waitFor({ state: 'detached', timeout: 15_000 })
  })
}

if (pageErrors.length) fail('no-page-errors', pageErrors.join(' | '))
else pass('no-page-errors')
await done(browser)
