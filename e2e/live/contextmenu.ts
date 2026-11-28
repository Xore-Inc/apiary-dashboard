// The right-click policy (D2), against the live dashboard:
//
// - An element with actions opens its menu at the cursor: an IP (its pivots
//   and Copy value), a table row (open, open in a new tab, copy the link),
//   and, in the administrator's session, the Operator actions control. The
//   keyboard reaches the same menu (Shift+F10).
// - Anywhere else a right-click does nothing and the browser's own menu is
//   prevented (defaultPrevented true).
// - A text field keeps the browser's own menu (defaultPrevented false).
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/contextmenu.ts
//   ONLY=contextmenu bun e2e/live/run.ts
// The administrator part runs only when BETA_ADMIN_STORAGE_STATE names a session.
import type { Page } from 'playwright-core'
import {
  SKELETON,
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  fail,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const EVENT = '48jDIqIBRoScrgju6Dyu'
const PAYLOAD =
  '12013662c71da69de977c04cd7021f13a70cf7bed4ca6c82acbc100464d4b0ef'

/** Records whether the page prevented the event's default: a listener on
 * window runs after the document's, so it sees the policy's decision. */
async function watchDefaults(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __cmPrevented?: boolean }
    window.addEventListener('contextmenu', (e) => {
      w.__cmPrevented = e.defaultPrevented
    })
  })
}

const prevented = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __cmPrevented?: boolean }).__cmPrevented,
  )

/** A dispatched right-click on the element matching `selector`: its
 * defaultPrevented after every listener ran. */
const dispatchRightClick = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const ev = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
    })
    el.dispatchEvent(ev)
    return ev.defaultPrevented
  }, selector)

const menu = (page: Page) => page.locator('[role="menu"]:visible')

async function opensMenu(page: Page, label: string, items: string[]) {
  const m = menu(page)
  const opened = await m
    .first()
    .waitFor({ state: 'visible', timeout: 4_000 })
    .then(
      () => true,
      () => false,
    )
  const text = opened ? ((await m.first().textContent()) ?? '') : ''
  check(
    opened && items.every((i) => text.includes(i)),
    label,
    opened
      ? items
          .filter((i) => !text.includes(i))
          .map((i) => `missing "${i}"`)
          .join(', ') || text.slice(0, 80)
      : 'no menu',
  )
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}

async function doesNotOpenMenu(page: Page, label: string) {
  await page.waitForTimeout(700)
  check((await menu(page).count()) === 0, label)
}

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()
const pageErrors: string[] = []
page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))
await page.setViewportSize({ width: 1440, height: 900 })

// ---- The event page: an IP, plain text, the keyboard ----------------------
await page.goto(`${base}/events/${EVENT}`, { waitUntil: 'domcontentloaded' })
await requireSession(page, browser)
await page
  .waitForFunction((s) => document.querySelectorAll(s).length === 0, SKELETON, {
    timeout: 60_000,
  })
  .catch(() => {})
await watchDefaults(page)
// The first IPv4 address the page links to: whatever the sensors captured today.
const ip = page.getByRole('link', { name: /^\d{1,3}(\.\d{1,3}){3}$/ }).first()
await ip.waitFor({ timeout: 30_000 })
await ip.click({ button: 'right' })
await opensMenu(page, 'ip: right-click opens its menu at the cursor', [
  'Copy value',
])

await ip.focus()
await page.keyboard.press('Shift+F10')
await opensMenu(page, 'ip: the keyboard (Shift+F10) opens the same menu', [
  'Copy value',
])

const plain = page.getByRole('heading', { name: 'Around it in this session' })
await plain.click({ button: 'right' })
await doesNotOpenMenu(page, 'plain text: right-click opens no menu')
check(
  (await prevented(page)) === true,
  'plain text: the browser menu is prevented',
  String(await prevented(page)),
)
await page.screenshot({ path: shot('contextmenu-event-ip') })

// ---- The events list: a row's menu, a text field ---------------------------
await page.goto(`${base}/events`, { waitUntil: 'domcontentloaded' })
await page
  .waitForFunction((s) => document.querySelectorAll(s).length === 0, SKELETON, {
    timeout: 60_000,
  })
  .catch(() => {})
await watchDefaults(page)
const row = page.locator('tbody tr').first().locator('td').first()
await row.waitFor({ timeout: 30_000 })
await row.click({ button: 'right' })
await opensMenu(page, 'row: right-click opens the row menu', [
  'Open in new tab',
  'Copy link',
])

const field = page
  .locator(
    'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=hidden])',
  )
  .first()
if ((await field.count()) === 0)
  fail('text field', 'no text input on the events page to check')
else {
  const selector = await field.evaluate((el) => {
    el.setAttribute('data-policy-check', '1')
    return '[data-policy-check="1"]'
  })
  check(
    (await dispatchRightClick(page, selector)) === false,
    'text field: the browser menu is not prevented (defaultPrevented false)',
  )
  // A real right-click too, when the field is on screen (some are behind a control).
  if (await field.isVisible()) {
    await field.click({ button: 'right' })
    await doesNotOpenMenu(page, 'text field: no dashboard menu opens over it')
  }
}
await page.screenshot({ path: shot('contextmenu-events-row') })

// ---- Administrator: the Operator actions control ---------------------------
if (!adminStatePath)
  info(
    'operator actions: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
else {
  const adminContext = await adminSignedIn(browser)
  const admin = await adminContext.newPage()
  admin.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))
  await admin.goto(`${base}/payloads/${PAYLOAD}`, {
    waitUntil: 'domcontentloaded',
  })
  await requireSession(admin, browser)
  await admin
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    .catch(() => {})
  const operator = admin.getByRole('button', { name: 'Operator actions' })
  if ((await operator.count()) === 0)
    fail(
      'operator actions',
      'the administrator session shows no Operator actions control',
    )
  else {
    await operator.click({ button: 'right' })
    await opensMenu(
      admin,
      'operator actions: right-click opens the same actions',
      ['New analysis run', 'Download sample'],
    )
  }
  await adminContext.close()
}

info(`page errors=${pageErrors.length}`)
for (const e of pageErrors) fail('uncaught page error', e)
await settle(page, 1000)
await done(browser)
