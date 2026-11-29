// An attacker identity's indicators page must become usable within a budget,
// and its lists must page and search over every value. The identity document
// of a large identity is several megabytes; before the lists were paged on the
// server, the tab froze the browser on it.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/identity-indicators.ts
//   IDENTITY_PATH=/identities/<id>/indicators   (optional; otherwise the first identity listed)
import { base, check, discover, done, info, launch, requireSession, shot, signedIn } from './lib'

/** Time from navigation to the first page of the Fingerprints list, on
 * desktop. The identity document answers in about 250 ms; the budget leaves
 * room for a cold server render and still fails a page that freezes. */
const BUDGET_MS = 3_000

const browser = await launch()
const finder = await signedIn(browser)
const probe = await finder.newPage()
await probe.goto(`${base}/identities`, { waitUntil: 'load', timeout: 90_000 })
await requireSession(probe, browser)
const [identity] = process.env.IDENTITY_PATH ? [process.env.IDENTITY_PATH] : await discover(probe, '/identities', /^\/identities\/[0-9a-f]+$/, 1)
await finder.close()
if (!identity) {
  info('no attacker identity listed live: nothing to check')
  await done(browser)
}
const url = `${base}${identity.endsWith('/indicators') ? identity : `${identity}/indicators`}`

const context = await signedIn(browser, { viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const started = Date.now()
await page.goto(url, { waitUntil: 'commit', timeout: 90_000 })
const ready = await page
  .waitForFunction(() => /Fingerprints \(\d/.test(document.body.innerText), undefined, { timeout: BUDGET_MS * 10 })
  .then(() => true)
  .catch(() => false)
const readyMs = Date.now() - started
// The main thread answers a trivial call only when it is not frozen.
const responsive = await Promise.race([
  page.evaluate(() => true).then(() => true),
  new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5_000)),
])
const interactiveMs = Date.now() - started
info(`first page of Fingerprints after ${readyMs} ms; main thread responsive=${responsive} at ${interactiveMs} ms`)
check(ready && readyMs <= BUDGET_MS && responsive, `identity indicators interactive within ${BUDGET_MS} ms`, `${readyMs} ms`)

// A list's panel is the nearest ancestor of its heading that holds links.
const fingerprints = page.getByRole('heading', { name: /^Fingerprints \(/ }).locator('xpath=ancestor::*[.//a][1]')
const rows = fingerprints.locator('a')
const shownRows = await rows.count()
check(shownRows > 0 && shownRows <= 25, 'Fingerprints shows one page of values, not the whole list', `${shownRows} links on the page`)

const search = fingerprints.getByRole('textbox')
const sample = shownRows ? ((await rows.first().innerText()) || '').trim().slice(0, 6) : ''
if (sample) {
  await search.fill(sample)
  await page.waitForTimeout(700)
  const matched = await rows.count()
  const allMatch = matched > 0 && (await rows.allInnerTexts()).every((text) => text.toLowerCase().includes(sample.toLowerCase()))
  check(allMatch, 'search narrows the Fingerprints list to matching values', `"${sample}": ${matched} shown`)
  await search.fill('zz-no-such-indicator-zz')
  await page.waitForTimeout(700)
  check((await page.getByText('Nothing matches this search.').count()) > 0, 'a search with no match says so')
  await search.fill('')
}
await page.screenshot({ path: shot('identity-indicators'), fullPage: false })
await context.close()
await done(browser)
