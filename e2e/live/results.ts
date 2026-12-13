// Payload Workbench > Analysis results, as a viewer and as an administrator:
// every tab loads, none shows the error boundary, and no route error is thrown
// while the rows render. A source that is missing is allowed (the page says
// which one, in the banner); a page that fails to load is not (#413).
//
//   BETA_URL=… BETA_STORAGE_STATE=… [BETA_ADMIN_STORAGE_STATE=…] bun e2e/live/results.ts
import {
  ERROR_TITLES,
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const TABS = [
  '',
  'queue',
  'all',
  'static',
  'yara',
  'sandbox',
  'ghidra',
] as const
const browser = await launch()
const roles: Array<{
  role: string
  context: Awaited<ReturnType<typeof signedIn>>
}> = [{ role: 'viewer', context: await signedIn(browser) }]
if (adminStatePath)
  roles.push({ role: 'admin', context: await adminSignedIn(browser) })
else
  info(
    'results: admin pass SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )

for (const { role, context } of roles) {
  const page = await context.newPage()
  const routeErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('Route error'))
      routeErrors.push(message.text().split('\n')[0].slice(0, 160))
  })
  for (const tab of TABS) {
    const name = tab || 'workbench'
    const before = routeErrors.length
    await page.goto(
      `${base}/payload-workbench/results${tab ? `/${tab}` : ''}`,
      { waitUntil: 'load', timeout: 90_000 },
    )
    await settle(page, 20_000)
    await requireSession(page, browser)
    const text = await page.evaluate(() => document.body.innerText)
    const errorTitle = ERROR_TITLES.find((title) => text.includes(title))
    check(
      !errorTitle,
      `${role}: the ${name} tab loads`,
      errorTitle ?? 'no error boundary',
    )
    check(
      routeErrors.length === before,
      `${role}: the ${name} tab renders without a route error`,
      routeErrors.slice(before)[0] ?? '',
    )
    const banner = text.includes('Some results are missing')
      ? 'a partial-results banner names the missing source'
      : 'every source answered'
    info(`${role} ${name}: ${banner}`)
    await page.screenshot({
      path: shot(`${role}-results-${name}`),
      fullPage: true,
    })
  }
  await page.close()
}

await done(browser)
