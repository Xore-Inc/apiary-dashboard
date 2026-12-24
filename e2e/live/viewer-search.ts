// A viewer's search (dash#875, APIARY#5291), as a viewer. Read-only.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/viewer-search.ts
//
// 1. The search and history fields say what a viewer's search finds.
// 2. A text with a `*` is answered at the field: either with results (a
//    backend without the viewer rules) or with the backend's sentence, the
//    text kept, and never with the page's "not available to your role".
import { base, check, done, launch, shot, signedIn } from './lib'

const HINT = 'Your role searches whole words and whole values, without * or ?.'
const TEXT = 'roo*'
const REFUSED = /parts of words needs administrator rights/i

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

for (const [path, field] of [
  ['/search', 'Search'],
  ['/history', 'History search query'],
] as const) {
  await page.goto(`${base}${path}?q=${encodeURIComponent(TEXT)}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await page
    .waitForLoadState('networkidle', { timeout: 30_000 })
    .catch(() => {})
  const main = page.getByRole('main')
  check(await main.getByText(HINT).isVisible(), `${path} shows the hint`)
  const value = await page
    .getByRole('textbox', { name: field, exact: true })
    .last()
    .inputValue()
  check(value === TEXT, `${path} keeps the typed text`, value)
  const text = await main.innerText()
  check(
    !text.includes('Not available to your role'),
    `${path} answers at the field, not with a page refusal`,
  )
  check(
    !REFUSED.test(text) || text.includes('This search was not run'),
    `${path} says the search was not run when it was refused`,
    REFUSED.test(text) ? 'refused with the sentence' : 'answered with results',
  )
  await page.screenshot({ path: shot(`viewer-search${path.slice(1)}`) })
}
await done(browser)
