// An attacker identity's indicators page must become usable within a budget,
// and its lists must page and search over every value. The identity document
// of a large identity is several megabytes; before the lists were paged on the
// server, the tab froze the browser on it.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/identity-indicators.ts
//   IDENTITY_PATH=/identities/<id>/indicators   (optional; otherwise the first listed identity with fingerprints)
import {
  base,
  check,
  discover,
  done,
  info,
  launch,
  requireSession,
  shot,
  signedIn,
} from './lib'

/** Time from navigation to the first page of the Fingerprints list, on
 * desktop. The identity document answers in about 250 ms; the budget leaves
 * room for a cold server render and still fails a page that freezes. */
const BUDGET_MS = 3_000

const browser = await launch()
// Identities are listed on /attackers (`/identities` itself is not a page:
// only `/identities/$id` routes exist), the same list viewer-credentials.ts reads.
const finder = await signedIn(browser)
const probe = await finder.newPage()
await probe.goto(`${base}/attackers`, { waitUntil: 'load', timeout: 90_000 })
await requireSession(probe, browser)
// The largest identities often carry no fingerprint at all (their members are
// spread over many clients), so the first identity listed may have an empty
// Fingerprints list (dash#478). Take the first listed identity whose list has
// values; the timed load below is then a cold load in a new context.
const candidates = process.env.IDENTITY_PATH
  ? [process.env.IDENTITY_PATH]
  : await discover(probe, '/attackers', /^\/identities\/[^/?#]+$/, 25)
let identity: string | undefined
for (const candidate of candidates) {
  await probe.goto(
    `${base}${candidate.endsWith('/indicators') ? candidate : `${candidate}/indicators`}`,
    { waitUntil: 'load', timeout: 90_000 },
  )
  const count = await probe
    .waitForFunction(
      () => document.body.innerText.match(/Fingerprints \((\d[\d,]*)\)/)?.[1],
      undefined,
      { timeout: 30_000 },
    )
    .then(async (handle) =>
      Number(String(await handle.jsonValue()).replace(/,/g, '')),
    )
    .catch(() => 0)
  if (count > 0) {
    identity = candidate
    info(`${candidate}: ${count} fingerprints`)
    break
  }
}
await finder.close()
check(
  candidates.length > 0,
  'attacker identities are listed on /attackers',
  `${candidates.length} looked at`,
)
if (!identity) {
  check(
    false,
    'a listed identity has fingerprints to page and search',
    `none of the ${candidates.length} listed identities has one`,
  )
  await done(browser)
}
const url = `${base}${identity!.endsWith('/indicators') ? identity : `${identity!}/indicators`}`

const context = await signedIn(browser, {
  viewport: { width: 1440, height: 900 },
})
const page = await context.newPage()
const started = Date.now()
await page.goto(url, { waitUntil: 'commit', timeout: 90_000 })
const ready = await page
  // Usable: the Fingerprints card shows its count and its first page of values.
  .waitForFunction(
    () => {
      const heading = [...document.querySelectorAll('h1, h2, h3, h4')].find(
        (h) => /^Fingerprints \(\d/.test(h.textContent.trim()),
      )
      return !!heading
        ?.closest('.astryx-card')
        ?.querySelector('a[href], span[data-type="body"][data-color="accent"]')
    },
    undefined,
    { timeout: BUDGET_MS * 10 },
  )
  .then(() => true)
  .catch(() => false)
const readyMs = Date.now() - started
// The main thread answers a trivial call only when it is not frozen.
const responsive = await Promise.race([
  page.evaluate(() => true).then(() => true),
  new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5_000)),
])
const interactiveMs = Date.now() - started
info(
  `first page of Fingerprints (count and values) after ${readyMs} ms; main thread responsive=${responsive} at ${interactiveMs} ms`,
)
check(
  ready && readyMs <= BUDGET_MS && responsive,
  `identity indicators interactive within ${BUDGET_MS} ms`,
  `${readyMs} ms`,
)

// A list's panel is the nearest ancestor of its heading that holds links.
// A list's panel is its card: the heading, the search field and the page of values.
const fingerprints = page
  .getByRole('heading', { name: /^Fingerprints \(/ })
  .locator('xpath=ancestor::div[contains(@class,"astryx-card")][1]')
const search = fingerprints.getByRole('textbox', {
  name: 'Search fingerprints',
  exact: true,
})
// A value is a link, or, when no address can carry it (a fingerprint with a NUL
// byte, shown with its copy menu and no link), the accent text EntityLink draws.
const rows = fingerprints.locator(
  'a[href], span[data-type="body"][data-color="accent"]',
)
const shownRows = await rows.count()
check(
  shownRows > 0 && shownRows <= 25,
  'Fingerprints shows one page of values, not the whole list',
  `${shownRows} values on the page`,
)

// A fingerprint can be raw client bytes: search for the first plain run of letters and digits a value has.
const sample =
  (await rows.allTextContents())
    .map((text) => text.match(/[A-Za-z0-9._-]{4,}/)?.[0].slice(0, 8) ?? '')
    .find(Boolean) ?? ''
check(
  sample.length >= 4,
  'the first fingerprint has a value to search for',
  `"${sample}"`,
)
if (sample.length >= 4) {
  await search.fill(sample)
  await page.waitForTimeout(700)
  const matched = await rows.count()
  const allMatch =
    matched > 0 &&
    (await rows.allTextContents()).every((text) =>
      text.toLowerCase().includes(sample.toLowerCase()),
    )
  check(
    allMatch,
    'search narrows the Fingerprints list to matching values',
    `"${sample}": ${matched} shown`,
  )
  await search.fill('zz-no-such-indicator-zz')
  await page.waitForTimeout(700)
  await fingerprints
    .getByText('Nothing matches this search.')
    .waitFor({ timeout: 8_000 })
    .catch(() => {})
  check(
    (await fingerprints.getByText('Nothing matches this search.').count()) > 0,
    'a search with no match says so',
  )
  await search.fill('')
}
await page.screenshot({ path: shot('identity-indicators'), fullPage: false })
await context.close()
await done(browser)
