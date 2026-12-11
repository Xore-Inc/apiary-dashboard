// Sandbox live view and screen recordings (APIARY#4220), as an administrator,
// end to end against the live dashboard:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     SAMPLE_ELF=<sha256> SAMPLE_PE=<sha256> bun e2e/live/live-view.ts
//
// 1. The dialog's Live video switch follows the route, and analyst control is
//    offered only once live video is on.
// 2. The Windows sandbox offers fake net, HTTPS MITM and Tor (APIARY#4227: their
//    gates passed, so the host's readiness lists them).
// 3. A short Linux sandbox run of SAMPLE_ELF with live video and analyst control:
//    the live page connects through the relay, in interact mode, and one key
//    press reaches the guest console (the screen changes).
// 4. When the run is done, its report plays the recording, and the recording
//    answers a byte range with 206.
// 5. Refusals: a viewer's live page shows the run's data but "Screen: admin only" (no canvas, no
//    live-view socket), and a WebSocket with a forged token is refused.
// WATCH_RUN=<run id> and WATCH_ROUTE skip the queueing and watch that run instead.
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
  signedIn,
} from './lib'
import { dialogOf, openFromEntry, pickSample, toPro } from './run-dialog-lib'
import type { Locator, Page } from 'playwright-core'

const elf = process.env.SAMPLE_ELF?.trim() || process.env.SAMPLE?.trim() || ''
const pe = process.env.SAMPLE_PE?.trim() || ''
const browser = await launch()
if (!adminStatePath) {
  fail(
    'admin session',
    'BETA_ADMIN_STORAGE_STATE is unset: the live view is admin only',
  )
  await done(browser)
}
const context = await adminSignedIn(browser)
const page: Page = await context.newPage()

async function step(
  label: string,
  run: () => Promise<void>,
  fatal = true,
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

async function only(dialog: Locator, route: string) {
  for (const other of [
    'Ghidra',
    'Rev·Deck',
    'Linux sandbox',
    'Windows sandbox',
    'CAPE',
    'GitHub analysis',
    'Static tools',
    'Local-LLM report',
  ]) {
    const box = dialog
      .getByRole('checkbox', { name: new RegExp(`^${other}`) })
      .first()
    if (!(await box.count()) || (await disabled(box))) continue
    const on = other === route
    if ((await box.isChecked()) !== on) await box.setChecked(on)
  }
}

let runId = process.env.WATCH_RUN?.trim() || ''
const route = process.env.WATCH_ROUTE?.trim() || 'linux-sandbox'

if (pe) {
  await step(
    'Windows sandbox offers fake net, HTTPS MITM and Tor (#4227)',
    async () => {
      const dialog = await openFromEntry(page, base)
      await pickSample(page, dialog, pe)
      await toPro(dialog)
      await only(dialog, 'Windows sandbox')
      const group = dialog.getByRole('radiogroup', { name: 'Network mode' })
      await group.waitFor({ timeout: 15_000 })
      const states: string[] = []
      for (const [name, re] of [
        ['fakenet', /Fake net/],
        ['mitm', /HTTPS MITM/],
        ['tor', /^Tor/],
      ] as const) {
        const radio = group.getByRole('radio', { name: re }).first()
        if (await radio.isDisabled())
          throw new Error(`${name} is not offered on the Windows sandbox`)
        states.push(name)
      }
      info(`offered: ${states.join(', ')}`)
      await page.screenshot({ path: shot('windows-network-modes') })
      await page.keyboard.press('Escape')
    },
    false,
  )
} else fail('Windows network modes', 'SAMPLE_PE is unset')

if (!runId) {
  if (!elf) {
    fail('sample', 'SAMPLE_ELF is unset')
    await done(browser)
  }
  const dialog = dialogOf(page)
  await step('open the dialog with the Linux sandbox', async () => {
    await openFromEntry(page, base)
    await pickSample(page, dialog, elf)
    await toPro(dialog)
    await only(dialog, 'Linux sandbox')
  })
  await step(
    'analyst control waits for live video; Live video is selectable on the Linux sandbox',
    async () => {
      const live = dialog.getByRole('switch', { name: 'Live video' }).first()
      await live.waitFor({ timeout: 10_000 })
      if (await disabled(live))
        throw new Error('Live video is disabled with the Linux sandbox picked')
      if (await live.isChecked()) await live.click()
      await dialog
        .getByRole('combobox', { name: 'Interaction' })
        .first()
        .click()
      const control = page
        .getByRole('option', { name: /Analyst control in the live view/ })
        .first()
      await control.waitFor({ timeout: 10_000 })
      if (!(await disabled(control)))
        throw new Error('analyst control is offered while live video is off')
      await page.keyboard.press('Escape')
      await live.click()
      await dialog
        .getByRole('combobox', { name: 'Interaction' })
        .first()
        .click()
      if (
        await disabled(
          page
            .getByRole('option', { name: /Analyst control in the live view/ })
            .first(),
        )
      )
        throw new Error('analyst control stays disabled with live video on')
      await page
        .getByRole('option', { name: /Analyst control in the live view/ })
        .first()
        .click()
    },
  )
  await step('a short run, isolated', async () => {
    const slider = dialog.getByRole('slider', { name: 'Duration' }).first()
    await slider.focus()
    for (let i = 0; i < 40; i += 1) await page.keyboard.press('ArrowLeft')
    // A run's id is a digest of the sample and its options, so the same options
    // name the earlier, finished run again. A one-off argument makes this run new.
    await dialog
      .getByRole('textbox', { name: 'Command line' })
      .first()
      .fill(`--e2e-live-${Date.now()}`)
    await page.screenshot({ path: shot('dialog-live-video') })
    await dialog.getByRole('button', { name: 'Run analysis' }).click()
    const banner = page
      .getByText(
        /Run run_[0-9a-f]{64} queued|An identical run is already in flight|An identical run already exists/,
      )
      .first()
    await banner.waitFor({ timeout: 30_000 })
    const said = (await banner.textContent()) ?? ''
    runId = said.match(/run_[0-9a-f]{64}/)?.[0] ?? ''
    if (!runId) throw new Error('no run id in the banner')
    if (!/queued/.test(said))
      throw new Error(`not a new run: ${said.slice(0, 200)}`)
    info(`RUN_ID=${runId}`)
  })
}

await step(
  'the live page connects through the relay, interactive',
  async () => {
    await page.goto(`${base}/live/${runId}/${route}`, {
      waitUntil: 'load',
      timeout: 60_000,
    })
    const screen = page.locator('[data-vnc-state]').first()
    const deadline = Date.now() + 300_000
    for (;;) {
      const state = await screen
        .getAttribute('data-vnc-state', { timeout: 15_000 })
        .catch(() => null)
      if (state === 'connected') break
      if (Date.now() > deadline) {
        // The app shell has no <main>: read the live page's own status and alerts.
        const said = await page
          .locator('[role="status"], [role="alert"]')
          .allInnerTexts()
          .catch(() => [])
        throw new Error(
          `never connected (last state ${state ?? 'none'}): ${said.join(' | ').slice(0, 300)}`,
        )
      }
      await page.waitForTimeout(5000)
      const again = page.getByRole('button', { name: 'Reconnect' })
      if (
        state !== 'connecting' &&
        (await again.count()) &&
        !(await disabled(again))
      )
        await again.click()
    }
    const mode = await screen.getAttribute('data-vnc-mode')
    if (mode !== 'interact') throw new Error(`mode ${mode}, wanted interact`)
    await page.waitForTimeout(4000)
    await page.screenshot({ path: shot('live-connected') })
  },
)

await step(
  'one interaction reaches the guest (the screen changes)',
  async () => {
    const canvas = page.locator('[data-vnc-state] canvas').first()
    const before = await canvas.screenshot()
    await canvas.click({ position: { x: 40, y: 40 } })
    for (const key of ['r', 'o', 'o', 't', 'Enter'])
      await page.keyboard.press(key)
    await page.waitForTimeout(3000)
    const after = await canvas.screenshot()
    await page.screenshot({ path: shot('live-after-input') })
    check(
      !before.equals(after),
      'the guest screen changed after the key presses',
      `${before.length} -> ${after.length} bytes`,
    )
  },
)

await step('the run ends and its report plays the recording', async () => {
  // The recording is served once the run's export lands beside its result.
  const deadline = Date.now() + 600_000
  for (;;) {
    const status = await page.evaluate(
      async ([id, r]) =>
        (
          await fetch(`/api/run-recording/${id}/${r}`, {
            headers: { range: 'bytes=0-1' },
          })
        ).status,
      [runId, route],
    )
    if (status === 206) break
    if (Date.now() > deadline)
      throw new Error(
        `no recording 10 minutes after the live session (last status ${status})`,
      )
    await page.waitForTimeout(10_000)
  }
  const answer = await page.evaluate(
    async ([id, rt]) => {
      const r = await fetch(`/api/run-recording/${id}/${rt}`, {
        headers: { range: 'bytes=0-1023' },
      })
      return {
        status: r.status,
        range: r.headers.get('content-range'),
        type: r.headers.get('content-type'),
        bytes: (await r.arrayBuffer()).byteLength,
      }
    },
    [runId, route],
  )
  check(
    answer.status === 206 &&
      answer.bytes === 1024 &&
      answer.type === 'video/webm',
    'the recording answers a byte range',
    JSON.stringify(answer),
  )
})

await step('the report shows the recording in a player', async () => {
  // The run's report: the payload's Sandbox tab shows its newest run, and the
  // recording is in that run's Behavior section. The result is indexed a little
  // after the recording is served, so wait until the newest run is this one.
  const video = page
    .locator(`video[data-testid="run-recording"][src*="${runId}"]`)
    .first()
  const deadline = Date.now() + 300_000
  for (;;) {
    await page
      .goto(`${base}/payloads/${elf || ''}/sandbox?section=behavior`, {
        waitUntil: 'load',
        timeout: 60_000,
      })
      .catch(() => undefined)
    if (
      await video.waitFor({ timeout: 20_000 }).then(
        () => true,
        () => false,
      )
    )
      break
    if (Date.now() > deadline)
      throw new Error(
        `no player for ${runId} on the payload's Sandbox › Behavior section`,
      )
    await page.waitForTimeout(10_000)
  }
  const duration = await video.evaluate(async (v: HTMLVideoElement) => {
    if (v.readyState < 1)
      await new Promise((r) =>
        v.addEventListener('loadedmetadata', r, { once: true }),
      )
    return Number.isFinite(v.duration) ? v.duration : -1
  })
  await video.scrollIntoViewIfNeeded()
  await page.screenshot({ path: shot('report-recording') })
  check(duration !== 0, 'the player read the recording', `duration ${duration}`)
})

await step(
  'a forged token is refused by the relay',
  async () => {
    const outcome = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const ws = new WebSocket(
            `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live-view`,
            [
              'apiary-live.v1',
              'eyJ2IjoxfQaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            ],
          )
          ws.onopen = () => resolve('opened')
          ws.onerror = () => resolve('refused')
          ws.onclose = (e) => resolve(`closed ${e.code}`)
          setTimeout(() => resolve('timeout'), 15_000)
        }),
    )
    if (outcome === 'opened')
      throw new Error('a forged token opened a live session')
    info(`forged token: ${outcome}`)
  },
  false,
)

// Since the live workspace (APIARY#4338) the page is the run's data for everyone who may read
// the run; the guest screen is the admin-only part and a viewer sees "Screen: admin only" in its
// place (apiary-dashboard#519: the check still waited for the old page-level refusal text).
await step(
  'a viewer gets no live view',
  async () => {
    const viewer = await signedIn(browser)
    const vp = await viewer.newPage()
    const sockets: string[] = []
    vp.on('websocket', (socket) => sockets.push(socket.url()))
    await vp.goto(`${base}/live/${runId}/${route}`, {
      waitUntil: 'load',
      timeout: 60_000,
    })
    await vp
      .getByText('Screen: admin only')
      .first()
      .waitFor({ timeout: 30_000 })
    if (await vp.locator('canvas').count())
      throw new Error('a viewer got a screen canvas')
    if (sockets.some((url) => url.includes('/api/live-view')))
      throw new Error('a viewer opened a live-view socket')
    await vp.close()
    await viewer.close()
  },
  false,
)

await done(browser)
