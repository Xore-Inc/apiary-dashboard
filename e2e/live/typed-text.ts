// Text typed while a page is still loading stays in its field (dash#785), as a
// viewer. Each page is opened several times and typed into a little later each
// time; at the end the field must hold the text, and the list must follow it.
// TYPED_PAGES="/ips|Filter sources,…" checks other fields. Read-only.
import {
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

const TEXT = 'zz-nothing'
const DELAYS = [0, 150, 400, 800, 1_300, 2_000, 2_600]
const pages = (
  process.env.TYPED_PAGES?.trim() ||
  '/ips|Filter sources,/alerts|Filter alerts,/iocs|Value to look up,/history|History search query'
)
  .split(',')
  .map((entry) => entry.split('|') as [string, string])

const browser = await launch()
const context = await signedIn(browser)
let pageErrors = 0

for (const [path, name] of pages) {
  const lost: string[] = []
  for (const delay of DELAYS) {
    const page = await context.newPage()
    page.on('pageerror', () => (pageErrors += 1))
    try {
      await page.goto(base + path, { waitUntil: 'commit', timeout: 60_000 })
      const field = page.getByRole('textbox', { name, exact: true }).last()
      await field.waitFor({ state: 'visible', timeout: 60_000 })
      await page.waitForTimeout(delay)
      await field.click()
      // One key at a time, as typed: the page may change between two keys.
      await page.keyboard.type(TEXT, { delay: 60 })
      await settle(page)
      await page.waitForTimeout(1_000)
      if (delay === 0) await requireSession(page, browser)
      const value = await field.inputValue()
      if (value !== TEXT) {
        lost.push(`${delay} ms: "${value}"`)
        await page.screenshot({ path: shot(`typed-${path}-${delay}`) })
      }
    } catch (error) {
      lost.push(
        `${delay} ms: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
      )
    }
    await page.close()
  }
  check(
    lost.length === 0,
    `${path}: text typed ${DELAYS.length} times during the load stays`,
    lost.join('; '),
  )
}

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
