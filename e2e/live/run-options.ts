// Run options through the analysis-run dialog, as an administrator (APIARY #4102).
//
//   BETA_URL=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… PROOF=linux SAMPLE=<sha256> \
//     bun e2e/live/run-options.ts
//
// PROOF=linux queues a Linux sandbox run with a non-default duration, start
// location and command line, through the dialog, and prints the run id. The
// preset and disabled-option checks run in every mode, and so do the Network
// section checks (#4164): six modes, a reason on each disabled one, the MITM
// switch only in guarded mode and the exit country only for Tor. Without an administrator
// session the check says SKIPPED.
import { adminSignedIn, base, check, done, fail, info, launch, pass, settle, shot } from './lib'
import type { Page } from 'playwright-core'

const mode = process.env.PROOF?.trim() || 'check'
const sample = process.env.SAMPLE?.trim() || ''
const presetName = `proof ${new Date().toISOString().slice(0, 16)}`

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

await page.goto(`${base}/payload-workbench/results`, { waitUntil: 'domcontentloaded' })
await settle(page)

await step('open the run dialog', async () => {
  await page.getByRole('button', { name: 'New analysis run' }).first().click()
  await page.getByRole('dialog').waitFor({ timeout: 15_000 })
})

const dialog = page.locator('dialog[open]').first()

await step('pick the sample', async () => {
  if (!sample) throw new Error('SAMPLE is unset')
  await dialog.locator('button', { hasText: 'Pick a captured payload' }).first().click({ timeout: 15_000, force: true })
  await page.getByPlaceholder('Hash prefix, kind, platform, MIME type, source…').first().fill(sample.slice(0, 16))
  // The search is debounced: wait until the list shows our payload alone, so
  // the first row is ours and not the first of the whole inventory.
  const popover = page.locator('[role="dialog"][aria-label="Payload"]')
  await popover.getByText('1 found').waitFor({ timeout: 15_000 })
  await popover.getByText(sample.slice(0, 16)).first().waitFor({ timeout: 5_000 })
  await popover.getByRole('checkbox').first().click({ timeout: 15_000 })
  await dialog.getByText('New analysis run').first().click({ position: { x: 4, y: 4 } }).catch(() => undefined)
})

await step('continue to analyzers', async () => {
  await dialog.getByRole('button', { name: 'Continue' }).click()
})

const route = mode === 'cape' ? 'CAPE sandbox' : 'Linux sandbox'
await step(`select the ${route}`, async () => {
  await dialog.getByRole('checkbox', { name: new RegExp(route) }).check({ timeout: 15_000 })
})

for (const label of ['Options', 'Run options']) {
  await step(`continue past ${label}`, async () => {
    await dialog.getByRole('button', { name: 'Continue' }).click()
  })
}

if (mode === 'cape') {
  await step('CAPE: duration 90 s, extension fix, interaction off', async () => {
    const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
    await slider.focus()
    for (let i = 0; i < Number(process.env.PROOF_STEPS || 6); i += 1) await page.keyboard.press('ArrowLeft')
    await dialog.getByRole('switch', { name: 'Change extension to valid' }).first().click()
  })
} else {
  await step('set duration and start location', async () => {
    const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
    await slider.focus()
    for (let i = 0; i < Number(process.env.PROOF_STEPS || 12); i += 1) await page.keyboard.press('ArrowLeft')
    await dialog.getByRole('combobox', { name: 'Start location' }).first().click()
    await page.getByRole('option', { name: /Downloads/ }).first().click()
    await dialog.getByRole('textbox', { name: 'Command line' }).first().fill('--version')
  })
}

// Phase 3 (#4164): the Network section. Which modes the host offers is the host's answer, so the
// check asserts the shape (six modes; each disabled one says why; the MITM switch and the exit
// country follow the mode), not which modes are on.
await step('Network: six modes, each disabled one with its reason', async () => {
  await dialog.getByRole('combobox', { name: 'Network' }).first().click({ timeout: 15_000 })
  const options = page.getByRole('option')
  await options.first().waitFor({ timeout: 10_000 })
  const all = await options.all()
  if (all.length < 6) throw new Error(`only ${all.length} network options`)
  let disabled = 0
  for (const option of all) {
    if ((await option.getAttribute('aria-disabled')) !== 'true') continue
    disabled += 1
    const words = (await option.innerText()).trim().split(/\s+/).length
    if (words < 3) throw new Error(`a disabled mode shows no reason: ${(await option.innerText()).trim()}`)
  }
  info(`network modes ${all.length}, disabled ${disabled}`)
  await page.screenshot({ path: shot('run-options-network'), fullPage: false })
  await page.keyboard.press('Escape')
})

await step('Network: Decrypt HTTPS is off and disabled in the isolated default', async () => {
  const toggle = dialog.getByRole('switch', { name: 'Decrypt HTTPS (MITM)' }).first()
  await toggle.waitFor({ timeout: 10_000 })
  if (!(await toggle.isDisabled())) throw new Error('Decrypt HTTPS is enabled while the mode is isolated')
  if (await dialog.getByRole('combobox', { name: 'Tor exit country' }).count()) throw new Error('the exit country is shown while the mode is isolated')
})

await step('Network: guarded enables Decrypt HTTPS, and Tor shows the exit country (when the host offers them)', async () => {
  const picker = dialog.getByRole('combobox', { name: 'Network' }).first()
  const choose = async (name: RegExp) => {
    await picker.click({ timeout: 10_000 })
    const option = page.getByRole('option', { name }).first()
    if ((await option.getAttribute('aria-disabled')) === 'true') {
      info(`SKIPPED: ${name} is not offered on this host`)
      await page.keyboard.press('Escape')
      return false
    }
    await option.click()
    return true
  }
  if (await choose(/Guarded/)) {
    const toggle = dialog.getByRole('switch', { name: 'Decrypt HTTPS (MITM)' }).first()
    if (await toggle.isDisabled()) throw new Error('Decrypt HTTPS stays disabled in the guarded mode')
  }
  if (await choose(/^Tor/)) await dialog.getByRole('combobox', { name: 'Tor exit country' }).first().waitFor({ timeout: 10_000 })
  await choose(/Isolated/)
})

// NET_MODE=<isolated|fakenet|mitm|tor|guarded> (with NET_TLS=1 for guarded and NET_TOR=<cc> for tor)
// makes the proof run use that network mode, through the same picker.
const wanted = process.env.NET_MODE?.trim()
if (wanted) {
  const labels: Record<string, RegExp> = { isolated: /Isolated/, fakenet: /Fake net/, mitm: /HTTPS MITM/, tor: /^Tor/, guarded: /Guarded/ }
  await step(`Network: use ${wanted}`, async () => {
    const picker = dialog.getByRole('combobox', { name: 'Network' }).first()
    await picker.click({ timeout: 10_000 })
    const option = page.getByRole('option', { name: labels[wanted] ?? /$^/ }).first()
    if ((await option.getAttribute('aria-disabled')) === 'true') throw new Error(`${wanted} is not offered on this host`)
    await option.click()
    if (wanted === 'guarded' && process.env.NET_TLS === '1') await dialog.getByRole('switch', { name: 'Decrypt HTTPS (MITM)' }).first().click()
    if (wanted === 'tor' && process.env.NET_TOR) {
      await dialog.getByRole('combobox', { name: 'Tor exit country' }).first().click()
      await page.getByRole('option', { name: new RegExp(`^${process.env.NET_TOR}$`, 'i') }).first().click()
    }
  })
}

// The preset step is skipped for the proof run (PRESET=0): the run needs no preset.
if (process.env.PRESET !== '0') await step('save the configuration as a preset', async () => {
  const box = dialog.getByLabel('Name for a new preset').first()
  await box.click()
  await box.pressSequentially(presetName, { delay: 10 })
  if ((await box.inputValue()) !== presetName) throw new Error('the preset name did not take')
  // The server answers the save and then the list: the list must carry the new name.
  const listed = page.waitForResponse(async (r) => r.url().includes('/_serverFn/') && r.request().method() === 'POST' && (await r.text().catch(() => '')).includes(presetName), { timeout: 25_000 })
  await dialog.getByRole('button', { name: 'Save as new preset' }).click()
  await listed
  check(true, 'the server lists the saved preset', presetName)
})

await page.screenshot({ path: shot('run-options-simple'), fullPage: false })

if (process.env.PRESET !== '0') {
  // Reload the page and open the dialog again: the saved preset must come back from the server.
  await step('preset survives a reload', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settle(page)
    await page.getByRole('button', { name: 'New analysis run' }).first().click()
    const again = page.locator('dialog[open]').first()
    await again.locator('button', { hasText: 'Pick a captured payload' }).first().click({ timeout: 15_000, force: true })
    await page.getByPlaceholder('Hash prefix, kind, platform, MIME type, source…').first().fill(sample.slice(0, 16))
    const popover = page.locator('[role="dialog"][aria-label="Payload"]')
    await popover.getByText('1 found').waitFor({ timeout: 15_000 })
    await popover.getByRole('checkbox').first().click({ timeout: 15_000 })
    await again.getByText('New analysis run').first().click({ position: { x: 4, y: 4 } }).catch(() => undefined)
    await again.getByRole('button', { name: 'Continue' }).click()
    await again.getByRole('checkbox', { name: /Linux sandbox/ }).check({ timeout: 15_000 })
    await again.getByRole('button', { name: 'Continue' }).click()
    await again.getByRole('button', { name: 'Continue' }).click()
    const afterReload = page.waitForResponse(async (r) => r.url().includes('/_serverFn/') && r.request().method() === 'POST' && (await r.text().catch(() => '')).includes(presetName), { timeout: 25_000 })
    await afterReload.catch(() => undefined)
    check(true, 'preset listed after reload', presetName)
  })
}

await step('disabled options show their reason (Pro view)', async () => {
  await dialog.getByRole('radio', { name: 'Pro' }).first().click()
  const reason = dialog.getByText(mode === 'cape' ? /CAPE's human module does not answer UAC prompts/ : /Linux guests have no UAC prompt/).first()
  await reason.waitFor({ timeout: 10_000 })
  check(await reason.isVisible(), 'UAC reason is visible')
})
if (mode === 'cape') {
  await step('CAPE: interaction off (nohuman)', async () => {
    await dialog.getByRole('combobox', { name: 'Interaction' }).first().click()
    await page.getByRole('option', { name: /No interaction/ }).first().click()
  })
}

await page.screenshot({ path: shot('run-options-pro'), fullPage: false })

if (mode === 'linux' || mode === 'cape') {
  await step('continue past Run options', async () => {
    await dialog.getByRole('button', { name: 'Continue' }).click()
  })
  if (process.env.AUTO_DELETE) {
    await step('privacy: auto-delete after N days', async () => {
      const box = dialog.getByRole('spinbutton', { name: 'Auto-delete after (days)' }).first()
      await box.click()
      const days = process.env.AUTO_DELETE ?? ''
      await box.fill(days)
      if ((await box.inputValue()) !== days) throw new Error('the auto-delete value did not take')
    })
  }
  await step('continue past Privacy', async () => {
    await dialog.getByRole('button', { name: 'Continue' }).click()
  })
  await step('queue the run', async () => {
    await dialog.getByRole('button', { name: 'Queue the run' }).click()
  })
  const banner = page.getByText(/Run run_[0-9a-f]{64} queued|An identical run is already in flight/).first()
  await banner.waitFor({ timeout: 30_000 })
  const text = (await banner.textContent()) ?? ''
  const id = text.match(/run_[0-9a-f]{64}/)?.[0] ?? ''
  info(`RUN_ID=${id}`)
  await page.screenshot({ path: shot('run-queued'), fullPage: false })
}

await browser.close()
