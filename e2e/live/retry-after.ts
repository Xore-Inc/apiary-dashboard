// The error view keeps the wait the backend asked for (dash#655), as a viewer.
// The refusal is put in front of one read in this browser only (Playwright
// answers it, the backend is not asked); every other read is the live one.
import { toCrossJSONAsync } from 'seroval'
import {
  base,
  check,
  done,
  fail,
  info,
  installServerFns,
  launch,
  navigate,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const WAIT_SECONDS = 6
const browser = await launch()
const page = await (await signedIn(browser)).newPage()
let pageErrors = 0
page.on('pageerror', () => (pageErrors += 1))
await page.goto(`${base}/`, { waitUntil: 'load' })
await requireSession(page, browser)
await settle(page)
await installServerFns(page)
const id = await page.evaluate(() => {
  const ids = (window as unknown as { __ids: Record<string, string> }).__ids
  return Object.keys(ids).find((key) => ids[key] === 'getReportHistory') ?? ''
})
if (!id) {
  fail('the reports read is in the loaded chunks')
  await done(browser)
}

let asked = 0
let refusals = 2
await page.route(`**/_serverFn/${id}*`, async (route) => {
  asked += 1
  if (refusals <= 0) return route.continue()
  refusals -= 1
  const error = new Error(
    `getReportHistory: 503 overloaded retry-after=${WAIT_SECONDS}`,
  )
  return route.fulfill({
    status: 503,
    headers: { 'content-type': 'application/json', 'x-tss-serialized': 'true' },
    body: JSON.stringify(
      await toCrossJSONAsync({ error }, { refs: new Map() }),
    ),
  })
})

const address = '/reports/history?origin=manual'
await navigate(page, address)
const retry = page.getByRole('button', { name: /Try again/ })
await retry.waitFor({ timeout: 20_000 })
const held = () => retry.isDisabled()
check(await held(), '"Try again" is held back while the wait lasts')
check(
  /asked to wait 6 s, until/.test(await page.locator('body').innerText()),
  'the page says until when',
)
await page.screenshot({ path: shot('retry-waiting') })
const before = asked
for (let i = 0; i < 4; i++) await retry.click({ force: true }).catch(() => {})
await page.waitForTimeout(500)
check(asked === before, 'pressing it early asks nothing', `${asked - before}`)

await page.waitForTimeout(WAIT_SECONDS * 1000)
check(!(await held()), 'it comes free when the wait is over')
await retry.dblclick()
await page.waitForTimeout(1_500)
check(
  asked === before + 1,
  'a double click asks once',
  `${asked - before} reads`,
)
check(await held(), 'a second refusal starts a new wait')

// The rest of the dashboard goes on meanwhile.
await page
  .getByRole('link', { name: /^Events/ })
  .first()
  .click()
await page.waitForURL(/\/events/, { timeout: 20_000 })
check(true, 'another page opens while the read waits')
await page.goBack()
await page.waitForURL(/reports\/history/, { timeout: 20_000 })
await settle(page)
check(
  page.url().includes('origin=manual'),
  'coming back keeps the address and its filter',
)
await page.screenshot({ path: shot('retry-after-recovery') })

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
