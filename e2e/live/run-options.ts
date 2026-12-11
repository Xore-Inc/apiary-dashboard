// Run options through the analysis-run dialog, as an administrator (APIARY #4102).
//
//   BETA_URL=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… PROOF=linux SAMPLE=<sha256> \
//     bun e2e/live/run-options.ts
//
// PROOF=linux (or cape, or windows: APIARY#4227) queues a run of that route with a non-default duration, start
// location and command line (Pro mode), and prints the run id. The preset and
// disabled-option checks run in every mode, and so do the Network section checks
// (#4164): six modes, a reason on each disabled one, the MITM switch only in guarded
// mode and the exit country only for Tor. NET_MODE=<isolated|fakenet|mitm|tor|guarded>
// (NET_TLS=1 for guarded, NET_TOR=<cc> for tor) sets the proof run's mode. WIN_UAC=1 and WIN_ELEVATE=1
// turn on auto-confirm UAC and elevate (Windows); LIVE=1 adds live video, LIVE=control analyst
// control too (APIARY#4220). Without an
// administrator session the check says SKIPPED.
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
import {
  analyzerStates,
  dialogOf,
  openFromEntry,
  pickSample,
  toPro,
} from './run-dialog-lib'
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

if (!sample) {
  fail('sample', 'SAMPLE is unset')
  await done(browser)
}

const route =
  mode === 'cape'
    ? 'CAPE'
    : mode === 'windows'
      ? 'Windows sandbox'
      : 'Linux sandbox'
let dialog = dialogOf(page)

await step('open the dialog and pick the sample', async () => {
  dialog = await openFromEntry(page, base)
  await pickSample(page, dialog, sample)
})

await step(`Pro mode with the ${route}`, async () => {
  await toPro(dialog)
  const states = await analyzerStates(dialog)
  const wanted = states[route]
  if (!wanted || wanted.disabled)
    throw new Error(`${route} cannot be chosen for this sample`)
  // One detonation and no GPU job: static analysis plus the route, nothing else.
  for (const other of [
    'Ghidra',
    'Rev·Deck',
    'Linux sandbox',
    'Windows sandbox',
    'CAPE',
    'GitHub analysis',
  ]) {
    const box = dialog
      .getByRole('checkbox', { name: new RegExp(`^${other}`) })
      .first()
    if (!(await box.count())) continue
    const on = other === route
    if ((await box.isChecked()) !== on) await box.setChecked(on)
  }
})

if (mode === 'windows') {
  await step(
    'Windows sandbox: duration, start location, extension fix, interaction',
    async () => {
      const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
      await slider.focus()
      for (let i = 0; i < Number(process.env.PROOF_STEPS || 6); i += 1)
        await page.keyboard.press('ArrowLeft')
      await dialog
        .getByRole('combobox', { name: 'Start location' })
        .first()
        .click()
      await page
        .getByRole('option', { name: /Downloads/ })
        .first()
        .click()
    },
  )
} else if (mode === 'cape') {
  await step('CAPE: duration, extension fix', async () => {
    const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
    await slider.focus()
    for (let i = 0; i < Number(process.env.PROOF_STEPS || 6); i += 1)
      await page.keyboard.press('ArrowLeft')
    await dialog
      .getByRole('switch', { name: 'Change extension to valid' })
      .first()
      .click()
  })
} else {
  await step('set duration, start location and command line', async () => {
    const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
    await slider.focus()
    for (let i = 0; i < Number(process.env.PROOF_STEPS || 12); i += 1)
      await page.keyboard.press('ArrowLeft')
    await dialog
      .getByRole('combobox', { name: 'Start location' })
      .first()
      .click()
    await page
      .getByRole('option', { name: /Downloads/ })
      .first()
      .click()
    await dialog
      .getByRole('textbox', { name: 'Command line' })
      .first()
      .fill('--version')
  })
}

// Phase 3 (#4164): the Network section. Which modes the host offers is the host's answer, so the check
// asserts the shape (six modes; each disabled one says why; the MITM switch and the exit country follow the mode).
const modeRadio = (name: RegExp) =>
  dialog
    .getByRole('radiogroup', { name: 'Network mode' })
    .getByRole('radio', { name })

await step(
  'Network: six modes, each disabled one with its reason',
  async () => {
    const group = dialog.getByRole('radiogroup', { name: 'Network mode' })
    await group.waitFor({ timeout: 10_000 })
    const modes = await group.getByRole('radio').evaluateAll((els) => {
      const text = (id: string | null) =>
        id ? (document.getElementById(id.split(' ')[0])?.textContent ?? '') : ''
      return els.map((e) => ({
        name: text(e.getAttribute('aria-labelledby')),
        why: text(e.getAttribute('aria-describedby')),
        disabled: (e as HTMLInputElement).disabled,
      }))
    })
    if (modes.length < 6) throw new Error(`only ${modes.length} network modes`)
    for (const m of modes)
      if (m.disabled && m.why.trim().split(/\s+/).length < 3)
        throw new Error(`a disabled mode shows no reason: ${m.name}`)
    info(
      `network modes ${modes.length}, disabled ${modes.filter((m) => m.disabled).length}`,
    )
    await page.screenshot({ path: shot('run-options-network') })
  },
)

await step(
  'Network: Decrypt HTTPS is off and disabled in the isolated default, and no exit country is shown',
  async () => {
    const toggle = dialog
      .getByRole('switch', { name: 'Decrypt HTTPS (MITM)' })
      .first()
    await toggle.waitFor({ timeout: 10_000 })
    if (
      !(await toggle.isDisabled()) &&
      (await toggle.getAttribute('aria-disabled')) !== 'true'
    )
      throw new Error('Decrypt HTTPS is enabled while the mode is isolated')
    if (
      await dialog.getByRole('combobox', { name: 'Tor exit country' }).count()
    )
      throw new Error('the exit country is shown while the mode is isolated')
  },
)

await step(
  'Network: guarded enables Decrypt HTTPS, and Tor shows the exit country (when the host offers them)',
  async () => {
    const choose = async (name: RegExp) => {
      const radio = modeRadio(name).first()
      if (await radio.isDisabled()) {
        info(`SKIPPED: ${name} is not offered on this host`)
        return false
      }
      await radio.check()
      return true
    }
    if (await choose(/Guarded/)) {
      const toggle = dialog
        .getByRole('switch', { name: 'Decrypt HTTPS (MITM)' })
        .first()
      if (
        (await toggle.isDisabled()) ||
        (await toggle.getAttribute('aria-disabled')) === 'true'
      )
        throw new Error('Decrypt HTTPS stays disabled in the guarded mode')
    }
    if (await choose(/^Tor/))
      await dialog
        .getByRole('combobox', { name: 'Tor exit country' })
        .first()
        .waitFor({ timeout: 10_000 })
    await choose(/Isolated/)
  },
)

const wanted = process.env.NET_MODE?.trim()
if (wanted) {
  const labels: Record<string, RegExp> = {
    isolated: /Isolated/,
    fakenet: /Fake net/,
    mitm: /HTTPS MITM/,
    tor: /^Tor/,
    guarded: /Guarded/,
  }
  await step(`Network: use ${wanted}`, async () => {
    const radio = modeRadio(labels[wanted] ?? /$^/).first()
    if (await radio.isDisabled())
      throw new Error(`${wanted} is not offered on this host`)
    await radio.check()
    if (wanted === 'guarded' && process.env.NET_TLS === '1')
      await dialog
        .getByRole('switch', { name: 'Decrypt HTTPS (MITM)' })
        .first()
        .click()
    if (wanted === 'tor' && process.env.NET_TOR) {
      await dialog
        .getByRole('combobox', { name: 'Tor exit country' })
        .first()
        .click()
      await page
        .getByRole('option', {
          name: new RegExp(`^${process.env.NET_TOR}$`, 'i'),
        })
        .first()
        .click()
    }
  })
}

if (process.env.PRESET !== '0') {
  await step('save the configuration as a preset', async () => {
    await dialog.getByRole('button', { name: 'Save as a new preset' }).click()
    const box = page.getByLabel('Name for the new preset').first()
    await box.click()
    await box.pressSequentially(presetName, { delay: 10 })
    if ((await box.inputValue()) !== presetName)
      throw new Error('the preset name did not take')
    const listed = page.waitForResponse(
      async (r) =>
        r.url().includes('/_serverFn/') &&
        r.request().method() === 'POST' &&
        (await r.text().catch(() => '')).includes(presetName),
      { timeout: 25_000 },
    )
    await page.getByRole('button', { name: 'Save preset' }).click()
    await listed
    check(true, 'the server lists the saved preset', presetName)
  })
}

await page.screenshot({ path: shot('run-options-pro') })

await step('disabled options show their reason', async () => {
  const expected =
    mode === 'cape'
      ? 'UAC is off in the CAPE golden image'
      : mode === 'windows'
        ? 'pick the guest OS instead'
        : 'Linux guests have no UAC prompt'
  await dialog
    .getByText(expected)
    .first()
    .waitFor({ state: 'attached', timeout: 10_000 })
  check(
    (await dialog.innerText()).includes(expected),
    'the reason of a disabled option is visible',
    expected,
  )
  if (mode === 'windows') {
    // APIARY#4227: what the Windows sandbox honours is selectable.
    for (const name of ['Auto-confirm UAC', 'Elevate privileges']) {
      const sw = dialog.getByRole('switch', { name }).first()
      check(
        !(await sw.isDisabled()) &&
          (await sw.getAttribute('aria-disabled')) !== 'true',
        `${name} is selectable on the Windows sandbox`,
      )
    }
  }
})
if (mode === 'cape') {
  await step('CAPE: interaction off (nohuman)', async () => {
    await dialog.getByRole('combobox', { name: 'Interaction' }).first().click()
    await page
      .getByRole('option', { name: /No interaction/ })
      .first()
      .click()
  })
}

if (process.env.PRESET !== '0') {
  await step('preset survives a reload', async () => {
    await page.reload({ waitUntil: 'load' })
    await settle(page)
    dialog = await openFromEntry(page, base)
    await pickSample(page, dialog, sample)
    await toPro(dialog)
    await dialog
      .getByRole('combobox', { name: 'Preset', exact: true })
      .first()
      .click()
    await page
      .getByRole('option', { name: presetName })
      .first()
      .waitFor({ timeout: 15_000 })
    check(true, 'preset listed after reload', presetName)
    await page.keyboard.press('Escape')
    // Back to the proof's own setup for the run below.
    await page.keyboard.press('Escape')
    dialog = await openFromEntry(page, base)
    await pickSample(page, dialog, sample)
    await toPro(dialog)
  })
}

if (mode === 'linux' || mode === 'cape' || mode === 'windows') {
  await step('configure the proof run again after the reload', async () => {
    for (const other of [
      'Ghidra',
      'Rev·Deck',
      'Linux sandbox',
      'Windows sandbox',
      'CAPE',
      'GitHub analysis',
    ]) {
      const box = dialog
        .getByRole('checkbox', { name: new RegExp(`^${other}`) })
        .first()
      if (!(await box.count())) continue
      const on = other === route
      if ((await box.isChecked()) !== on) await box.setChecked(on)
    }
    const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
    await slider.focus()
    for (
      let i = 0;
      i < Number(process.env.PROOF_STEPS || (mode === 'linux' ? 12 : 6));
      i += 1
    )
      await page.keyboard.press('ArrowLeft')
    if (mode === 'linux') {
      await dialog
        .getByRole('combobox', { name: 'Start location' })
        .first()
        .click()
      await page
        .getByRole('option', { name: /Downloads/ })
        .first()
        .click()
      await dialog
        .getByRole('textbox', { name: 'Command line' })
        .first()
        .fill('--version')
    } else if (mode === 'windows') {
      await dialog
        .getByRole('combobox', { name: 'Start location' })
        .first()
        .click()
      await page
        .getByRole('option', { name: /Downloads/ })
        .first()
        .click()
    } else
      await dialog
        .getByRole('switch', { name: 'Change extension to valid' })
        .first()
        .click()
    if (wanted) {
      const labels: Record<string, RegExp> = {
        isolated: /Isolated/,
        fakenet: /Fake net/,
        mitm: /HTTPS MITM/,
        tor: /^Tor/,
        guarded: /Guarded/,
      }
      await modeRadio(labels[wanted] ?? /$^/)
        .first()
        .check()
      if (wanted === 'guarded' && process.env.NET_TLS === '1')
        await dialog
          .getByRole('switch', { name: 'Decrypt HTTPS (MITM)' })
          .first()
          .click()
      if (wanted === 'tor' && process.env.NET_TOR) {
        await dialog
          .getByRole('combobox', { name: 'Tor exit country' })
          .first()
          .click()
        await page
          .getByRole('option', {
            name: new RegExp(`^${process.env.NET_TOR}$`, 'i'),
          })
          .first()
          .click()
      }
    }
    if (mode === 'cape') {
      await dialog
        .getByRole('combobox', { name: 'Interaction' })
        .first()
        .click()
      await page
        .getByRole('option', { name: /No interaction/ })
        .first()
        .click()
    }
    // APIARY#4227: auto-confirm UAC and elevate in a real Windows run (WIN_UAC=1, WIN_ELEVATE=1).
    if (mode === 'windows' && process.env.WIN_UAC === '1')
      await dialog
        .getByRole('switch', { name: 'Auto-confirm UAC' })
        .first()
        .click()
    if (mode === 'windows' && process.env.WIN_ELEVATE === '1')
      await dialog
        .getByRole('switch', { name: 'Elevate privileges' })
        .first()
        .click()
    // APIARY#4220: live video (LIVE=1), and analyst control with it (LIVE=control).
    if (process.env.LIVE === '1' || process.env.LIVE === 'control') {
      await dialog.getByRole('switch', { name: 'Live video' }).first().click()
      if (process.env.LIVE === 'control') {
        await dialog
          .getByRole('combobox', { name: 'Interaction' })
          .first()
          .click()
        await page
          .getByRole('option', { name: /Analyst control in the live view/ })
          .first()
          .click()
      }
    }
    if (process.env.AUTO_DELETE) {
      const box = dialog
        .getByRole('spinbutton', { name: 'Auto-delete after (days)' })
        .first()
      await box.click()
      await box.fill(process.env.AUTO_DELETE)
    }
  })
  await step('queue the run', async () => {
    await dialog.getByRole('button', { name: 'Run analysis' }).click()
  })
  const banner = page
    .getByText(
      /Run run_[0-9a-f]{64} queued|An identical run is already in flight|An identical run already exists/,
    )
    .first()
  await banner.waitFor({ timeout: 30_000 })
  const text = (await banner.textContent()) ?? ''
  const id = text.match(/run_[0-9a-f]{64}/)?.[0] ?? ''
  info(`RUN_ID=${id}`)
  await page.screenshot({ path: shot('run-queued') })
}

await done(browser)
