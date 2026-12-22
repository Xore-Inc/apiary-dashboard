// A tab that comes back after the session changed (dash#720), played with two
// test accounts' stored sessions: the cookies of this check's own browser
// context are swapped or removed and the tab is brought back. Nothing signs
// in or out, so both sessions stay as they are. Only pass or fail is printed.
import {
  adminStatePath,
  base,
  check,
  done,
  launch,
  requireSession,
  signedIn,
  statePath,
} from './lib'
import type { Page } from 'playwright-core'

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

const cookiesOf = async (storageState: string) => {
  const holder = await browser.newContext({ storageState })
  const cookies = await holder.cookies()
  await holder.close()
  return cookies
}

const account = (on: Page) =>
  on
    .locator('button[aria-haspopup="menu"]', { hasText: /\S/ })
    .last()
    .innerText()
const comeBack = () =>
  page.evaluate(() => window.dispatchEvent(new Event('focus')))
const open = async () => {
  await page.goto(`${base}/events`, { waitUntil: 'load' })
  await page.waitForFunction(() => '__APIARY_HYDRATED__' in window)
  await page.waitForTimeout(3_000)
  await page.evaluate(() => {
    ;(window as unknown as { kept: boolean }).kept = true
  })
}
const sameDocument = () => page.evaluate(() => 'kept' in window)

await page.goto(`${base}/events`, { waitUntil: 'load' })
await requireSession(page, browser)

await open()
await comeBack()
await page.waitForTimeout(3_000)
check(await sameDocument(), 'same session: the returned tab is left as it is')

if (adminStatePath) {
  await open()
  const before = await account(page)
  await context.addCookies(await cookiesOf(adminStatePath))
  await comeBack()
  await page.waitForFunction(() => !('kept' in window), null, {
    timeout: 15_000,
  })
  await page.waitForLoadState('load')
  await page.waitForTimeout(3_000)
  check(
    (await account(page)) !== before,
    'another account: the page starts over as that account',
  )
  await context.addCookies(await cookiesOf(statePath))
}

await open()
await context.clearCookies()
await comeBack()
await page.waitForURL((url) => !url.href.startsWith(`${base}/events`), {
  timeout: 15_000,
})
check(
  (await page.getByRole('table').count()) === 0,
  'signed out elsewhere: the returned tab leaves its content',
)

await done(browser)
