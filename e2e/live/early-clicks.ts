// A button clicked before the page is ready is pressed once it is (dash#578),
// as a viewer, at desktop and phone widths: clicked by mouse and by keyboard
// right after the load event and as soon as it is drawn, each control has to
// open exactly what a later click opens, and the live indicator, which changes
// a setting, has to stay as it was. Nothing is written to the dashboard.
import {
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  shot,
  signedIn,
} from './lib'
import type { Page } from 'playwright-core'

const LOADS = Number(process.env.LOADS ?? 6)
const CONTROLS = [
  { name: 'Investigations', button: /^(Investigations|Saved investigations)/ },
  { name: 'Search', button: /^Search$/ },
  { name: 'Source IP', button: /^Source IP/ },
]

const browser = await launch()
let pageErrors = 0

/** How many overlays are open: a dialog or a popover. The toast area is an
 * always-open popover with nothing in it, so empty ones do not count. */
const openCount = (page: Page) =>
  page.evaluate(
    () =>
      [
        ...document.querySelectorAll('dialog[open], [popover]:popover-open'),
      ].filter((el) => el.textContent.trim() !== '').length,
  )

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  const context = await signedIn(browser, {
    viewport: { width: vp.width, height: vp.height },
  })
  const page = await context.newPage()
  page.on('pageerror', () => (pageErrors += 1))
  await page.goto(`${base}/events?range=1h`, { waitUntil: 'load' })
  await requireSession(page, browser)

  for (const control of CONTROLS) {
    for (const by of ['mouse', 'keyboard'] as const) {
      for (const when of ['load', 'commit'] as const) {
        let present = 0
        let early = 0
        let opened = 0
        for (let i = 0; i < LOADS; i++) {
          await page.goto(`${base}/events?range=1h`, { waitUntil: when })
          const button = page
            .getByRole('button', { name: control.button })
            .locator('visible=true')
            .first()
          if (
            !(await button
              .waitFor({ timeout: when === 'load' ? 3_000 : 10_000 })
              .then(() => true)
              .catch(() => false))
          )
            continue
          present += 1
          const ready = await page.evaluate(() => '__APIARY_READY__' in window)
          if (!ready) early += 1
          // Raw input, as a person's: a locator click retries when the page
          // is redrawn under it, and would press a second time.
          if (by === 'mouse') {
            const box = await button.boundingBox().catch(() => null)
            if (!box) {
              present -= 1
              continue
            }
            await page.mouse.click(
              box.x + box.width / 2,
              box.y + box.height / 2,
            )
          } else {
            await button.focus()
            await page.keyboard.press('Enter')
          }
          await page.waitForTimeout(4_000)
          // One overlay, still open: pressed once, not twice and not lost.
          if ((await openCount(page)) === 1) opened += 1
        }
        if (present === 0) {
          info(`${vp.name}: no ${control.name} button, skipped`)
          continue
        }
        check(
          opened === present,
          `${vp.name}: ${control.name} by ${by} at ${when} opens once`,
          `${opened} of ${present} loads, ${early} clicked before ready`,
        )
      }
    }
  }

  let kept = 0
  let refused = 0
  for (let i = 0; i < LOADS; i++) {
    await page.goto(`${base}/events?range=1h`, { waitUntil: 'commit' })
    const live = page.getByRole('button', { name: /^(Live|Paused|Stalled)$/ })
    await live.first().waitFor({ timeout: 10_000 })
    const before = await live.first().innerText()
    if (await live.first().isDisabled()) refused += 1
    await live.first().click({ force: true })
    await page.waitForTimeout(4_000)
    const after = await live.first().innerText()
    if (!/Paused/.test(after) || /Paused/.test(before)) kept += 1
  }
  check(
    kept === LOADS,
    `${vp.name}: an early click never pauses the live feed`,
    `${kept} of ${LOADS} loads, shown as not ready in ${refused}`,
  )
  await page.screenshot({ path: shot(`early-clicks-${vp.name}`) })
  await context.close()
}

check(pageErrors === 0, 'no page errors', `${pageErrors}`)
await done(browser)
