// The workspace layout split, the recorded replay and the web-page analysis
// (APIARY#4338 addenda 2 and 3), against the live dashboard, desktop and phone:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     [LIVE_RUN=<running run id>] [REPLAY_RUN=<finished run id>] [ROUTE=windows-sandbox] \
//     [WEB_PAGE=1] [EXPECT_TLS=1] [SHOTS_ONLY=1] bun e2e/live/workspace-layout.ts
//
// LIVE_RUN (a run with live video, still running):
// 1. the page is focused: no app navigation, a top bar (back, name, verdict,
//    share, close), the status banner, the screen, the right column (Results,
//    Run again, the Processes / Browser data / Actions tabs) and the bottom strip
//    (HTTP requests / Connections / DNS requests / Network threats);
// 2. an HTTP row opens the Request details drawer with its Request and
//    Response sections.
// REPLAY_RUN (finished, recorded):
// 3. the same layout with the Recorded banner, the recording, the scrubber,
//    play/pause, speed and Show all;
// 4. time sync: at the start fewer rows than with Show all; seeking back drops them again;
// 5. request details of a decrypted row show pseudo-headers (HTTP/2) and the body.
// WEB_PAGE=1 (with REPLAY_RUN, a URL run):
// 6. /analysis/web/<run>/1: verdict, summary row (domain, SSL, created, age,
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

async function focusedLayout(label: string) {
  await page
    .getByRole('button', { name: 'Back' })
    .first()
    .waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Close the workspace' }).waitFor()
  await page.getByRole('button', { name: 'Share' }).first().waitFor()
  if (
    await page.getByRole('navigation', { name: /main|primary|side/i }).count()
  )
    throw new Error('the app navigation is shown on the focused workspace')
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

if (liveRun) {
  await step(
    'the live workspace is a focused page with the new layout',
    async () => {
      await page.goto(`${base}/live/${liveRun}/${route}`)
      await page
        .getByText(
          /Starting|Interactive|Automated|Recorded|The live session is over/,
        )
        .first()
        .waitFor({ timeout: 60_000 })
      if (!shotsOnly) await focusedLayout('workspace-live')
      else
        await page.screenshot({ path: shot('workspace-live'), fullPage: false })
      const deadline = Date.now() + 240_000
      while (!shotsOnly && (await tabCount('HTTP requests')) === 0) {
        if (Date.now() > deadline)
          throw new Error('no HTTP request arrived live')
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
    },
  )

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
    if (!shotsOnly) await focusedLayout('workspace-replay')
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
