// The redesigned analysis-run dialog, as an administrator (APIARY #4102 addenda 3 to 6).
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     SAMPLE_PE=<sha256 of a runnable PE> SAMPLE_ELF=<sha256 of a runnable ELF> \
//     SAMPLE_TRUNCATED=<sha256 of a truncated ELF> bun e2e/live/run-dialog-redesign.ts
//
// Read-only unless PROOF_CAPE=1, which queues one CAPE run on SAMPLE_PE with the guarded
// network mode and checks the run's own record carries those options. Checks:
//  - the entry screen (both cards, both drop zones) and the dialog's top bar
//  - Auto picks static + Ghidra + CAPE for a PE, static + Ghidra + Linux sandbox for an ELF,
//    static only for a truncated ELF
//  - options follow the analyzers: sandbox options appear only with a sandbox analyzer
//  - the GitHub analysis shows the public-upload warning and needs an explicit yes
//  - a preset stores the analyzers and applies them again after a reload
//  - desktop and phone screenshots of each state
//  SKIP=github,presets leaves those two steps out.
// Skipped without an administrator session.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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
  settle,
  shot,
} from './lib'
import {
  analyzerStates,
  dialogOf,
  openFromEntry,
  pickSample,
  ticked,
  toPro,
  toSimple,
} from './run-dialog-lib'
import type { Page } from 'playwright-core'

if (!adminStatePath) {
  info(
    'run-dialog-redesign: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const need = (name: string): string => {
  const value = process.env[name]?.trim() ?? ''
  if (!/^[0-9a-f]{64}$/.test(value)) {
    console.log(
      `SKIP ${name} must name a captured payload (64 lower-case hex characters)`,
    )
    process.exit(2)
  }
  return value
}
const PE = need('SAMPLE_PE')
const ELF = need('SAMPLE_ELF')
const TRUNCATED = process.env.SAMPLE_TRUNCATED?.trim() ?? ''
// SKIP=github,presets leaves those steps out (a backend that predates them, or a run that must not write).
const skip = new Set((process.env.SKIP ?? '').split(',').map((s) => s.trim()))

const axeSource = readFileSync(
  join(import.meta.dirname, '../../node_modules/axe-core/axe.min.js'),
  'utf8',
)
const browser = await launch()
// axe is injected as an inline script, which the page's CSP refuses.
const context = await adminSignedIn(browser, { bypassCSP: true })
const page: Page = await context.newPage()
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
    await done(browser)
  }
}

const expectTicked = (
  states: Awaited<ReturnType<typeof analyzerStates>>,
  want: string[],
  label: string,
) => {
  const got = ticked(states)
  const missing = want.filter((w) => !got.includes(w))
  const extra = got.filter((g) => !want.includes(g) && g !== 'Static tools')
  if (missing.length || extra.length)
    throw new Error(
      `${label}: ticked [${got.join(', ')}], wanted [${want.join(', ')}]`,
    )
}

async function axeDialog(): Promise<void> {
  await page.addScriptTag({ content: axeSource })
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: {
          run: (
            context: Element,
            options: object,
          ) => Promise<{
            violations: Array<{
              id: string
              impact: string
              help: string
              nodes: Array<{ target: string[]; html: string }>
            }>
          }>
        }
      }
    ).axe
    const root = document.querySelector('dialog[open]')
    if (!root)
      return [
        {
          id: 'no-dialog',
          impact: 'critical',
          help: 'no open dialog',
          nodes: [] as string[],
        },
      ]
    const result = await axe.run(root, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
      },
    })
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.map(
        (n) => `${n.target.join(' ')} ${n.html.slice(0, 100)}`,
      ),
    }))
  })
  for (const v of violations)
    info(
      `axe ${v.id} [${v.impact}] ${v.help}: ${v.nodes.slice(0, 3).join(' | ')}`,
    )
  if (violations.length)
    throw new Error(
      `${violations.length} axe violation(s): ${violations.map((v) => v.id).join(', ')}`,
    )
}

let dialog = await openFromEntry(page, base).catch(async (e) => {
  fail('open the entry screen and the dialog', String(e).split('\n')[0])
  return done(browser)
})
await settle(page)

await step(
  'the entry screen has the Full behavioral analysis and Browser-only check cards with both drop zones',
  async () => {
    await dialog.getByRole('button', { name: 'Close' }).first().click()
    await dialog.waitFor({ state: 'detached', timeout: 10_000 })
    const text = await page.evaluate(() => document.body.innerText)
    for (const needle of [
      'Full behavioral analysis',
      'Analyze a URL',
      'Analyze a file or email (.eml, .msg)',
      'Browser-only check',
      'Any sample',
      'Links only',
    ]) {
      if (!text.includes(needle))
        throw new Error(`the entry screen does not say "${needle}"`)
    }
    await page.screenshot({ path: shot('entry-desktop'), fullPage: true })
  },
)

await step(
  'a URL entered on the entry screen opens the dialog with it prefilled',
  async () => {
    await page
      .getByLabel('Address', { exact: true })
      .first()
      .fill('https://example.test/landing')
    await page.getByRole('button', { name: 'Analyze URL' }).click()
    dialog = dialogOf(page)
    await dialog.waitFor({ timeout: 15_000 })
    const value = await dialog.getByLabel('Address').first().inputValue()
    if (value !== 'https://example.test/landing')
      throw new Error(`the address field holds "${value}"`)
    // Live video follows the picked sandbox routes' capability (APIARY#4220), so a
    // URL target that picks the Windows sandbox may offer it: no expectation here.
    // A URL can run (Auto picks the Windows sandbox). Run turns on once the
    // catalog is read; it is never pressed here.
    const run = dialog.getByRole('button', { name: 'Run analysis' })
    for (let i = 0; i < 20 && (await run.isDisabled()); i++)
      await page.waitForTimeout(500)
    if (await run.isDisabled()) throw new Error('Run stays off for a URL')
    await dialog
      .getByRole('tab', { name: 'Browser-only check' })
      .waitFor({ timeout: 5000 })
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape').catch(() => undefined)
  },
)

dialog = await openFromEntry(page, base)

await step(
  'Simple mode for a PE: Auto picks static, Ghidra and CAPE; the guest is Windows 11',
  async () => {
    await pickSample(page, dialog, PE)
    const text = (await dialog.textContent()) ?? ''
    for (const needle of ['Static analysis', 'Ghidra', 'CAPE', 'Windows 11'])
      if (!text.includes(needle))
        throw new Error(`Simple does not show "${needle}"`)
    if (await dialog.getByRole('button', { name: 'Run analysis' }).isDisabled())
      throw new Error('Run is disabled for a PE with Auto')
    await page.screenshot({ path: shot('simple-pe-desktop') })
  },
)

await step(
  'axe (WCAG 2.1 A/AA) finds no violation in the open dialog, Simple layout',
  axeDialog,
)

await step(
  'Pro mode for a PE: the same state, two columns, Auto ticked static + Ghidra + CAPE, Linux sandbox disabled with its reason',
  async () => {
    await toPro(dialog)
    const states = await analyzerStates(dialog)
    expectTicked(states, ['Static analysis', 'Ghidra', 'CAPE'], 'PE')
    if (!states['Linux sandbox']?.disabled)
      throw new Error('the Linux sandbox is enabled for a PE')
    await dialog
      .getByText(/not compatible with the Linux/)
      .first()
      .waitFor({ timeout: 5000 })
    for (const needle of [
      'Where it starts',
      'Command line',
      'Duration',
      'Network',
      'Guest',
      'Privacy and retention',
    ]) {
      if (!(await dialog.getByRole('heading', { name: needle }).count()))
        throw new Error(`Pro has no "${needle}" heading`)
    }
    await page.screenshot({ path: shot('pro-pe-desktop') })
  },
)

await step(
  'axe (WCAG 2.1 A/AA) finds no violation in the open dialog, Pro layout',
  axeDialog,
)

await step(
  'Pro options follow the analyzers: static only hides the sandbox options, CAPE brings them back',
  async () => {
    await dialog.getByRole('checkbox', { name: /^CAPE/ }).first().uncheck()
    if (await dialog.getByRole('heading', { name: 'Where it starts' }).count())
      throw new Error('sandbox options stay with no sandbox analyzer')
    if (await dialog.getByRole('heading', { name: 'Guest' }).count())
      throw new Error('the guest picker stays with no sandbox analyzer')
    await dialog.getByRole('checkbox', { name: /^CAPE/ }).first().check()
    await dialog
      .getByRole('heading', { name: 'Where it starts' })
      .waitFor({ timeout: 5000 })
  },
)

await step(
  'CAPE scope: network modes are selectable where the host offers them, proxy says why not',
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
    info(
      `network modes: ${modes.map((m) => `${m.name}${m.disabled ? ' (off)' : ''}`).join(' | ')}`,
    )
    if (modes.length < 6)
      throw new Error(`only ${modes.length} network modes listed`)
    const isolated = modes.find((m) => /Isolated/.test(m.name))
    if (!isolated || isolated.disabled)
      throw new Error('Isolated is not selectable')
    // Phase 3 modes are live: each one the host reports ready must be selectable, and each one it does not must say why.
    for (const m of modes)
      if (m.disabled && m.why.trim().split(/\s+/).length < 3)
        throw new Error(`${m.name} is disabled with no reason`)
    const proxy = modes.find((m) => /proxy|VPN/i.test(m.name))
    if (!proxy?.disabled || !/provider/i.test(proxy.why))
      throw new Error(
        `Proxy is not shown disabled for want of a provider: ${proxy?.why}`,
      )
    const open = modes.filter((m) => !m.disabled).map((m) => m.name)
    if (open.length < 2)
      throw new Error(
        `only ${open.join(', ')} selectable: the Phase 3 modes should be`,
      )
  },
)

await step(
  'the disabled options say why, with the capability reason of the route',
  async () => {
    const text = await dialog.innerText()
    for (const reason of [
      /UAC is off in the CAPE golden image/,
      /always run elevated/,
    ]) {
      if (!reason.test(text))
        throw new Error(`the dialog does not show ${reason}`)
    }
    // CAPE takes no extra files: the field is off and says so.
    await dialog.getByRole('tab', { name: 'Tools collection' }).click()
    const upload = dialog.getByLabel('Upload files').first()
    if (
      !(await upload.isDisabled()) &&
      (await upload.getAttribute('aria-disabled')) !== 'true'
    )
      throw new Error('Upload files is enabled for CAPE')
    if (!/no way to place extra files/.test(await dialog.innerText()))
      throw new Error('Upload files does not say why it is off')
  },
)

await step(
  'Auto in the footer re-picks for the sample, and Simple keeps what Pro set',
  async () => {
    await dialog
      .getByRole('checkbox', { name: /^Ghidra/ })
      .first()
      .uncheck()
    await dialog.getByRole('button', { name: 'Auto' }).click()
    expectTicked(
      await analyzerStates(dialog),
      ['Static analysis', 'Ghidra', 'CAPE'],
      'PE after Auto',
    )
    await dialog
      .getByRole('checkbox', { name: /^Ghidra/ })
      .first()
      .uncheck()
    await toSimple(dialog)
    const text = (await dialog.textContent()) ?? ''
    if (
      /Ghidra/.test(
        text.split('What to run')[1]?.split('Choose the operating system')[0] ??
          '',
      ) &&
      !/Choose analyzers/.test(text)
    )
      throw new Error('Simple shows the Auto pick after Pro changed it')
    await toPro(dialog)
    if ((await analyzerStates(dialog)).Ghidra?.checked)
      throw new Error('Ghidra came back after the mode switch')
  },
)

if (!skip.has('github'))
  await step(
    'the GitHub analysis shows the public-upload warning and needs an explicit yes',
    async () => {
      const github = dialog
        .getByRole('checkbox', { name: /^GitHub analysis/ })
        .first()
      if (
        (await github.isDisabled()) ||
        (await github.getAttribute('aria-disabled')) === 'true'
      ) {
        const why =
          (await dialog
            .getByText(/GitHub analysis/)
            .first()
            .textContent()) ?? ''
        throw new Error(
          `the GitHub analysis is disabled on this host: ${why.slice(0, 120)}`,
        )
      }
      await github.check()
      const text = (await dialog.textContent()) ?? ''
      for (const needle of [
        'public repository Xore/Honeypot',
        'password-protected',
        'become public there',
        'removed after the upload succeeds',
        'Only me',
      ]) {
        if (!text.includes(needle))
          throw new Error(`the warning does not say "${needle}"`)
      }
      if (
        !(await dialog
          .getByRole('button', { name: 'Run analysis' })
          .isDisabled())
      )
        throw new Error('Run is enabled before the public upload is confirmed')
      await page.screenshot({ path: shot('pro-github-warning-desktop') })
      await dialog
        .getByRole('checkbox', { name: /Publish this sample/ })
        .check()
      if (
        await dialog.getByRole('button', { name: 'Run analysis' }).isDisabled()
      )
        throw new Error('Run stays disabled after the confirmation')
      await dialog
        .getByRole('checkbox', { name: /Publish this sample/ })
        .uncheck()
      await github.uncheck()
      if (/become public there/.test((await dialog.textContent()) ?? ''))
        throw new Error('the warning stays after GitHub analysis is unticked')
    },
  )

await step(
  'the ELF: Auto picks static, Ghidra and the Linux sandbox, and CAPE is disabled',
  async () => {
    await dialog
      .getByRole('button', { name: 'Close' })
      .first()
      .click()
      .catch(() => page.keyboard.press('Escape'))
    await page.keyboard.press('Escape').catch(() => undefined)
    dialog = await openFromEntry(page, base)
    await pickSample(page, dialog, ELF)
    await toPro(dialog)
    const states = await analyzerStates(dialog)
    expectTicked(states, ['Static analysis', 'Ghidra', 'Linux sandbox'], 'ELF')
    if (!states.CAPE?.disabled) throw new Error('CAPE is enabled for an ELF')
    await page.screenshot({ path: shot('pro-elf-desktop') })
  },
)

if (!skip.has('presets'))
  await step('presets store the analyzers: save, reload, apply', async () => {
    await dialog
      .getByRole('checkbox', { name: /^Ghidra/ })
      .first()
      .uncheck()
    const name = `dialog proof ${new Date().toISOString().slice(0, 16)}`
    await dialog.getByRole('button', { name: 'Save as a new preset' }).click()
    await page.getByLabel('Name for the new preset').fill(name)
    const saved = page.waitForResponse(
      async (r) =>
        r.url().includes('/_serverFn/') &&
        r.request().method() === 'POST' &&
        (await r.text().catch(() => '')).includes(name),
      { timeout: 25_000 },
    )
    await page.getByRole('button', { name: 'Save preset' }).click()
    await saved
    await page.reload({ waitUntil: 'load' })
    await settle(page)
    dialog = await openFromEntry(page, base)
    await pickSample(page, dialog, ELF)
    await toPro(dialog)
    await dialog
      .getByRole('combobox', { name: 'Preset', exact: true })
      .first()
      .click()
    await page.getByRole('option', { name }).first().click()
    await page.waitForTimeout(800)
    expectTicked(
      await analyzerStates(dialog),
      ['Static analysis', 'Linux sandbox'],
      'ELF after the preset',
    )
    await page.screenshot({ path: shot('pro-preset-desktop') })
  })

if (!TRUNCATED)
  info(
    'a truncated ELF: SAMPLE_TRUNCATED is unset (the runner found no ELF the catalog classifies as truncated), so this step did not run',
  )
if (TRUNCATED) {
  await step('a truncated ELF: Auto picks static analysis only', async () => {
    await page.keyboard.press('Escape')
    dialog = await openFromEntry(page, base)
    await pickSample(page, dialog, TRUNCATED)
    await toPro(dialog)
    expectTicked(
      await analyzerStates(dialog),
      ['Static analysis'],
      'truncated ELF',
    )
    if (await dialog.getByRole('heading', { name: 'Where it starts' }).count())
      throw new Error('sandbox options show for a static-only run')
    await dialog
      .getByText(/truncated/)
      .first()
      .waitFor({ timeout: 5000 })
    await page.screenshot({ path: shot('pro-truncated-desktop') })
  })
}

if (process.env.PROOF_CAPE === '1') {
  await step(
    'Pro with CAPE and the guarded network: the options reach the run record',
    async () => {
      await page.keyboard.press('Escape')
      dialog = await openFromEntry(page, base)
      await pickSample(page, dialog, PE)
      await toPro(dialog)
      // Static analysis and CAPE only: no GPU job, one detonation.
      await dialog
        .getByRole('checkbox', { name: /^Ghidra/ })
        .first()
        .uncheck()
      const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
      await slider.focus()
      for (let i = 0; i < 40; i += 1) await page.keyboard.press('ArrowLeft')
      const guarded = dialog
        .getByRole('radio', { name: /Guarded internet/ })
        .first()
      if (await guarded.isDisabled())
        throw new Error('Guarded internet is not selectable on this host')
      await guarded.check()
      await dialog.getByRole('button', { name: 'Run analysis' }).click()
      const banner = page
        .getByText(
          /Run run_[0-9a-f]{64} queued|An identical run is already in flight|An identical run already exists/,
        )
        .first()
      await banner.waitFor({ timeout: 30_000 })
      const id =
        ((await banner.textContent()) ?? '').match(/run_[0-9a-f]{64}/)?.[0] ??
        ''
      info(`RUN_ID=${id}`)
      await page.goto(`${base}/payload-workbench/results`, {
        waitUntil: 'load',
        timeout: 90_000,
      })
      await settle(page)
      const text = await page.evaluate(() => document.body.innerText)
      if (!/network Guarded internet/.test(text))
        throw new Error('the run record shows no guarded network option')
      if (!/30 s run/.test(text))
        throw new Error('the run record shows no 30 s duration')
      check(true, 'the run row lists the options it was queued with')
    },
  )
}

// Phone: the entry screen and both dialog layouts, no sideways scroll.
await context.close()
const phone = await adminSignedIn(browser, {
  viewport: { width: 390, height: 844 },
})
const small = await phone.newPage()
await step(
  'phone: entry screen and both dialog layouts fit the screen',
  async () => {
    dialog = await openFromEntry(small, base)
    await small.screenshot({ path: shot('simple-empty-phone') })
    await pickSample(small, dialog, ELF)
    await small.screenshot({ path: shot('simple-elf-phone') })
    await toPro(dialog)
    await small.screenshot({ path: shot('pro-elf-phone') })
    const overflow = await dialog.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    )
    if (overflow > 1)
      throw new Error(`the dialog scrolls sideways by ${overflow}px on a phone`)
  },
)

info(`page errors=${pageErrors.length}`)
for (const e of pageErrors) fail('uncaught page error', e)
check(pageErrors.length === 0, 'no uncaught page error')
await done(browser)
