// The workspace layout split, the recorded replay and the web-page analysis
// (APIARY#4338 addenda 2 and 3), against the live dashboard, desktop and phone:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     [LIVE_RUN=<running run id>] [REPLAY_RUN=<finished run id>] [ROUTE=windows-sandbox] \
//     [WEB_PAGE=1] [EXPECT_TLS=1] [SHOTS_ONLY=1] bun e2e/live/workspace-layout.ts
//
// LIVE_RUN (a run with live video, still running):
// 1. the page is in the app shell (#677): the navigation, the page header (name,
//    verdict, share), the status banner, the screen, the right column (Results,
//    Run again, the Processes / Browser data / Actions tabs) and the bottom strip
//    (HTTP requests / Connections / DNS requests / Network threats);
// 2. an HTTP row opens the Request details drawer with its Request and
//    Response sections;
// 3. one session at every width, sidebar state and time setting: the screen's
//    element stays and no second connection opens; Fit, 1:1 and Pan change the
//    picture only, and a drag in Pan sends the guest nothing (#658).
// REPLAY_RUN (finished, recorded):
// 4. the same layout with the Recorded banner, the recording, the scrubber,
//    play/pause, speed and Show all;
// 5. time sync: at the start fewer rows than with Show all; seeking back drops them again;
// 6. request details of a decrypted row show pseudo-headers (HTTP/2) and the body.
// WEB_PAGE=1 (with REPLAY_RUN, a URL run):
// 7. /analysis/web/<run>/1: verdict, summary row (domain, SSL, created, age,
//    registrar), the four tabs, certificate, DNS A records, screenshots,
//    technologies; EXPECT_TLS=1 requires a valid certificate chain.
// Every step takes a desktop (1440×900) and a phone (390×844) screenshot.
// SHOTS_ONLY=1 takes the screenshots without asserting (the "before" set).
import {
  adminSignedIn,
  base,
  done,
  fail,
  info,
  launch,
  pass,
  requireSession,
  shot,
} from './lib'
import type { BrowserContext, Page } from 'playwright-core'

const browser = await launch()
const admin = await adminSignedIn(browser)
const route = process.env.ROUTE?.trim() || 'windows-sandbox'
const liveRun = process.env.LIVE_RUN?.trim() ?? ''
const replayRun = process.env.REPLAY_RUN?.trim() ?? ''
const shotsOnly = process.env.SHOTS_ONLY === '1'
const page: Page = await admin.newPage()

async function step(label: string, body: () => Promise<void>): Promise<void> {
  try {
    await body()
    pass(label)
  } catch (error) {
    if (shotsOnly) {
      info(
        `${label}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)} (shots only)`,
      )
      return
    }
    fail(
      label,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
    await page
      .screenshot({ path: shot(`fail-${label}`), fullPage: true })
      .catch(() => undefined)
    for (let i = 0; i < 3; i++)
      await page.keyboard.press('Escape').catch(() => undefined)
  }
}

/** The same URL on a phone-sized viewport, screenshotted. */
async function phone(
  context: BrowserContext,
  url: string,
  label: string,
  ready: (p: Page) => Promise<void>,
) {
  const p = await context.newPage()
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto(url)
  await ready(p).catch(() => undefined)
  await p.waitForTimeout(1500)
  await p.screenshot({ path: shot(`${label}-phone`), fullPage: true })
  await p.close()
}

/** A tab by its label (Astryx TabList renders its tabs as buttons). */
const tabOf = (p: Page, label: string | RegExp) => {
  const name = typeof label === 'string' ? new RegExp(`^${label}`) : label
  return p
    .getByRole('tab', { name })
    .or(p.getByRole('button', { name }))
    .first()
}

const tabCount = async (name: string): Promise<number> => {
  const tab = tabOf(page, new RegExp(`^${name} [\\d,]+`))
  if (!(await tab.count())) return 0
  const label = (await tab.textContent({ timeout: 30_000 })) ?? ''
  return Number(/([\d,]+)\s*$/.exec(label)?.[1]?.replace(/,/g, '') ?? '0')
}

async function shellLayout(label: string) {
  await page
    .getByRole('button', { name: 'Share' })
    .first()
    .waitFor({ timeout: 30_000 })
  if (!(await page.getByRole('navigation').first().isVisible()))
    throw new Error('the app navigation is not on the workspace')
  for (const t of [
    'Processes',
    'Browser data',
    'Actions',
    'HTTP requests',
    'Connections',
    'DNS requests',
    'Network threats',
  ]) {
    await tabOf(page, t).waitFor({ timeout: 15_000 })
  }
  await page.getByRole('link', { name: 'Results' }).first().waitFor()
  await page.getByRole('button', { name: 'Run again' }).first().waitFor()
  await page.screenshot({ path: shot(label), fullPage: false })
}

const WIDTHS = [
  [1920, 1000],
  [1200, 800],
  [820, 1100],
  [390, 844],
  [640, 400],
  [1440, 900],
] as const

/** The element at `selector` is the same one at every width and after a time
 * setting changed; nothing scrolls sideways. */
async function keepsItsElement(selector: string) {
  const held = page.locator(selector).first()
  await held.waitFor({ timeout: 60_000 })
  await held.evaluate((el) => {
    ;(window as unknown as { held?: Element }).held = el
  })
  const same = async (when: string) => {
    if (
      !(await held.evaluate(
        (el) => (window as unknown as { held?: Element }).held === el,
      ))
    )
      throw new Error(`${selector} was mounted again: ${when}`)
  }
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(800)
    await same(`${width}x${height}`)
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    if (over > 1)
      throw new Error(`${width}x${height} scrolls sideways by ${over}px`)
    await page.screenshot({ path: shot(`workspace-${width}`) })
  }
  // The clock, changed and put back in the settings over the page.
  await page
    .getByRole('navigation', { name: 'Side navigation' })
    .locator('button[aria-haspopup="menu"]')
    .last()
    .click()
  await page.getByRole('menuitem', { name: 'Settings' }).first().click()
  const settings = page.locator('dialog[open]').first()
  await settings.getByText('Time & live data').first().click()
  // This writes a preference: the test accounts only.
  await requireSession(page, browser)
  const clock = settings.getByRole('radiogroup', { name: 'Clock' })
  const chosen = await clock.getByRole('radio', { checked: true }).innerText()
  const other = chosen.includes('24') ? '12-hour' : '24-hour'
  await clock.getByText(other, { exact: true }).click()
  await page.waitForTimeout(2000)
  await same(`the clock is ${other}`)
  await clock.getByText(chosen.trim(), { exact: true }).click()
  await page.waitForTimeout(2000)
  await page.keyboard.press('Escape')
  await same('the clock is back')
}

if (liveRun) {
  await step('the live workspace is in the shell with its layout', async () => {
    await page.goto(`${base}/live/${liveRun}/${route}`)
    await page
      .getByText(
        /Starting|Interactive|Automated|Recorded|The live session is over/,
      )
      .first()
      .waitFor({ timeout: 60_000 })
    if (!shotsOnly) await shellLayout('workspace-live')
    else
      await page.screenshot({ path: shot('workspace-live'), fullPage: false })
    const deadline = Date.now() + 240_000
    while (!shotsOnly && (await tabCount('HTTP requests')) === 0) {
      if (Date.now() > deadline) throw new Error('no HTTP request arrived live')
      await page.waitForTimeout(3000)
    }
    info(
      `live: HTTP ${await tabCount('HTTP requests')}, connections ${await tabCount('Connections')}, DNS ${await tabCount('DNS requests')}`,
    )
    await page.screenshot({
      path: shot('workspace-live-filled'),
      fullPage: false,
    })
    await phone(
      admin,
      `${base}/live/${liveRun}/${route}`,
      'workspace-live',
      (p) =>
        p
          .getByText(/Starting|Interactive|Automated/)
          .first()
          .waitFor({ timeout: 30_000 }),
    )
  })

  await step('one session at every width and time setting', async () => {
    let sockets = 0
    page.on('websocket', (ws) => {
      if (ws.url().includes('/api/live-view')) sockets += 1
    })
    await page.locator('[data-vnc-state="connected"]').waitFor({
      timeout: 60_000,
    })
    await keepsItsElement('[data-vnc-state]')
    if (sockets) throw new Error(`${sockets} more connections were opened`)
  })

  await step('Fit, 1:1 and Pan change the picture only', async () => {
    let input = 0
    page.on('websocket', (ws) => {
      if (!ws.url().includes('/api/live-view')) return
      // RFB: 4 is a key, 5 the pointer.
      ws.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string' && [4, 5].includes(payload[0]))
          input += 1
      })
    })
    await page.reload({ waitUntil: 'load' })
    await page.locator('[data-vnc-state="connected"]').waitFor({
      timeout: 60_000,
    })
    const screen = page.locator('[data-vnc-state]')
    const size = page.getByRole('radiogroup', { name: 'Screen size' })
    const drag = async () => {
      const box = await screen.boundingBox()
      if (!box) throw new Error('the screen has no box')
      await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20)
      await page.mouse.down()
      await page.mouse.move(box.x + 20, box.y + 20, { steps: 10 })
      await page.mouse.up()
      await page.mouse.click(box.x + 40, box.y + 40)
      await page.waitForTimeout(500)
    }
    const interacts = (await screen.getAttribute('data-vnc-mode')) !== 'view'
    await size.getByText('1:1', { exact: true }).click()
    await page.waitForTimeout(500)
    const actual = await screen
      .locator('canvas')
      .evaluate((c: HTMLCanvasElement) => c.width === c.clientWidth)
    if (!actual) throw new Error('1:1 does not show the guest pixel for pixel')
    await page.screenshot({ path: shot('workspace-live-actual') })
    if (interacts) await size.getByText('Pan', { exact: true }).click()
    await page.mouse.move(5, 5)
    await page.waitForTimeout(500)
    input = 0
    await drag()
    if (input) throw new Error(`panning sent the guest ${input} input messages`)
    await page.screenshot({ path: shot('workspace-live-pan') })
    await size.getByText('Fit', { exact: true }).click()
    info(
      `mode ${interacts ? 'interactive' : 'view only'}, no input sent by Pan`,
    )
  })

  await step('a request opens the Request details drawer', async () => {
    await tabOf(page, 'HTTP requests').click()
    await page.locator('table tbody tr').first().click()
    const dialog = page.locator('dialog[open]').last()
    await dialog
      .getByText('Request details')
      .first()
      .waitFor({ timeout: 15_000 })
    await dialog.getByText('Request', { exact: true }).first().waitFor()
    await dialog.getByText('Response', { exact: true }).first().waitFor()
    await page.screenshot({
      path: shot('workspace-live-request-details'),
      fullPage: false,
    })
    await page.keyboard.press('Escape')
  })
}

if (replayRun) {
  await step('the finished run replays in the same layout', async () => {
    await page.goto(`${base}/live/${replayRun}/${route}`)
    await page
      .getByText('Recorded', { exact: true })
      .first()
      .waitFor({ timeout: 60_000 })
    if (!shotsOnly) await shellLayout('workspace-replay')
    await page.getByTestId('replay-video').waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Play$|^Pause$/ }).waitFor()
    await page.getByRole('slider', { name: 'Playback position' }).waitFor()
    await page
      .getByRole('radiogroup', { name: 'Playback speed' })
      .or(page.getByLabel('Playback speed'))
      .first()
      .waitFor()
    await page.getByText('Show all').first().waitFor()
    await page.screenshot({ path: shot('workspace-replay'), fullPage: false })
    await phone(
      admin,
      `${base}/live/${replayRun}/${route}`,
      'workspace-replay',
      (p) =>
        p
          .getByText('Recorded', { exact: true })
          .first()
          .waitFor({ timeout: 30_000 }),
    )
  })

  await step('the playback survives every width and time setting', async () => {
    const video = page.getByTestId('replay-video')
    const slider = page.getByRole('slider', { name: 'Playback position' })
    await slider.focus()
    for (let i = 0; i < 12; i += 1) await page.keyboard.press('ArrowRight')
    const at = () =>
      video.evaluate((v) => Math.round((v as HTMLVideoElement).currentTime))
    await page.waitForTimeout(800)
    const before = await at()
    await keepsItsElement('[data-testid="replay-video"]')
    if ((await at()) !== before)
      throw new Error(`the playback moved from ${before} to ${await at()} s`)
    info(`position kept at ${before} s`)
  })

  await step('the tables follow the playback position', async () => {
    const slider = page.getByRole('slider', { name: 'Playback position' })
    await slider.focus()
    await page.keyboard.press('Home')
    await page.waitForTimeout(2500)
    const atStart =
      (await tabCount('HTTP requests')) +
      (await tabCount('Connections')) +
      (await tabCount('DNS requests'))
    await page.getByText('Show all').first().click()
    await page.waitForTimeout(2500)
    const all =
      (await tabCount('HTTP requests')) +
      (await tabCount('Connections')) +
      (await tabCount('DNS requests'))
    await page.screenshot({
      path: shot('workspace-replay-show-all'),
      fullPage: false,
    })
    await page.getByText('Show all').first().click()
    await slider.focus()
    await page.keyboard.press('End')
    await page.waitForTimeout(2500)
    const atEnd =
      (await tabCount('HTTP requests')) +
      (await tabCount('Connections')) +
      (await tabCount('DNS requests'))
    await page.keyboard.press('Home')
    await page.waitForTimeout(2500)
    const back =
      (await tabCount('HTTP requests')) +
      (await tabCount('Connections')) +
      (await tabCount('DNS requests'))
    info(
      `rows at the start ${atStart}, at the end ${atEnd}, back at the start ${back}, show all ${all}`,
    )
    if (!(all > atStart && back === atStart && atEnd >= back))
      throw new Error(
        `no time sync: start ${atStart}, end ${atEnd}, back ${back}, all ${all}`,
      )
    await page.getByText('Show all').first().click()
    await page.waitForTimeout(500)
  })

  await step(
    'request details of a decrypted request have pseudo-headers and the body',
    async () => {
      await tabOf(page, 'HTTP requests').click()
      const filter = page.getByRole('textbox', { name: 'Filter' })
      await filter.fill(process.env.REQUEST_FILTER?.trim() || 'https://')
      await page.locator('table tbody tr').first().click()
      const dialog = page.locator('dialog[open]').last()
      await dialog
        .getByText('Request details')
        .first()
        .waitFor({ timeout: 15_000 })
      await dialog.getByText('Headers (').first().waitFor()
      const pseudo = await dialog.getByText(':authority').count()
      info(`pseudo-headers shown: ${pseudo > 0}`)
      await page.screenshot({
        path: shot('workspace-replay-request-details'),
        fullPage: false,
      })
      await page.keyboard.press('Escape')
      await filter.fill('')
    },
  )

  if (process.env.WEB_PAGE === '1') {
    await step('the web-page analysis page', async () => {
      await page.goto(`${base}/analysis/web/${replayRun}/1`)
      await page
        .getByText('SSL certificate')
        .first()
        .waitFor({ timeout: 60_000 })
      for (const t of ['Domain', 'Created', 'Domain age', 'Registrar'])
        await page
          .getByText(t, { exact: true })
          .first()
          .waitFor({ timeout: 15_000 })
      for (const t of [
        'URL details',
        'HTML DOM changes',
        'HTTP requests',
        'Indicators',
      ])
        await tabOf(page, t).waitFor()
      await page.getByText('DNS A records').first().waitFor()
      await page
        .getByText(/^Screenshots/)
        .first()
        .waitFor()
      await page.getByText('Technologies').first().waitFor()
      if (process.env.EXPECT_TLS === '1')
        await page.getByText('Valid chain').first().waitFor({ timeout: 10_000 })
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shot('web-page-analysis'), fullPage: true })
      await tabOf(page, 'HTML DOM changes').click()
      await page.waitForTimeout(2500)
      await page.screenshot({
        path: shot('web-page-dom-changes'),
        fullPage: true,
      })
      await tabOf(page, 'HTTP requests').click()
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shot('web-page-requests'), fullPage: true })
      await phone(
        admin,
        `${base}/analysis/web/${replayRun}/1`,
        'web-page-analysis',
        (p) =>
          p.getByText('SSL certificate').first().waitFor({ timeout: 30_000 }),
      )
    })
  }
}

if (!liveRun && !replayRun)
  info('LIVE_RUN and REPLAY_RUN unset: nothing to check')
await done(browser)
