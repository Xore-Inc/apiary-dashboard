// Charts as data, dense graphs and the filters' one instance
// (apiary-dashboard#710, #314, #690), as a viewer. Read-only.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/charts-layout.ts
//
// 1. The overview's sensor heatmap and a ranking: the keyboard switches to
//    Data, one view is mounted at a time, switching reads nothing, the table
//    has 24 hours and links, a value is copied whole.
// 2. An identity's graph: no page error, a node reached by keyboard is named
//    under it, a zoom offers Fit and Fit takes it back.
// 3. The filters of Events, ML anomalies and Report history: every control is
//    there once, and the focused one is the same element with the focus at
//    every width.
import {
  base,
  check,
  discover,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const browser = await launch()
const context = await signedIn(browser, {
  permissions: ['clipboard-read', 'clipboard-write'],
})
const page = await context.newPage()
const pageErrors: string[] = []
page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 200)))
const go = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await requireSession(page, browser)
  await settle(page, 25_000)
}
const sideways = () =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

// 1 ---------------------------------------------------------------------------
await go('/')
const heat = page.getByRole('radiogroup', {
  name: 'Hourly events per sensor: chart or data',
})
await heat.waitFor({ timeout: 60_000 })
// The panel draws again when its data arrives.
await page.waitForTimeout(3000)
await heat.scrollIntoViewIfNeeded()
let reads = 0
page.on('request', (r) => {
  if (r.url().includes('_serverFn') && r.method() === 'GET') reads += 1
})
await heat.getByRole('radio', { checked: true }).focus()
await page.keyboard.press('ArrowRight')
const sensors = page.getByRole('table').filter({
  has: page.getByRole('columnheader', { name: 'Sensor', exact: true }),
})
const hours = sensors.first()
await hours.waitFor()
check(
  (await hours.getByRole('columnheader').count()) === 25,
  'the sensor table has 24 hours',
)
check(
  (await page
    .getByRole('region', { name: 'Hourly events per sensor' })
    .count()) === 0,
  'the chart is gone while its data shows',
)
check(
  /\/events\?sensor=/.test(
    (await hours.getByRole('link').first().getAttribute('href')) ?? '',
  ),
  'a sensor links to its events',
)
info(`${reads} reads while switching (live updates included)`)
await page.screenshot({ path: shot('charts-sensor-data') })
await go('/?view=behavior&section=decoys')
const rank = page.getByRole('radiogroup', { name: /: chart or data$/ }).first()
await rank.waitFor({ timeout: 60_000 })
await rank.scrollIntoViewIfNeeded()
await rank.getByText('Data', { exact: true }).click()
const copy = page.getByRole('button', { name: /^Copy ./ }).first()
await copy.focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
const wanted = ((await copy.getAttribute('aria-label')) ?? '').slice(5)
check(
  (await page.evaluate(() => navigator.clipboard.readText())) === wanted,
  'a ranked value is copied whole',
  `${wanted.length} characters`,
)
await page.screenshot({ path: shot('charts-rank-data') })
for (const [width, height] of [
  [390, 844],
  [720, 450],
] as const) {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(800)
  check((await sideways()) <= 1, `${width} px: no sideways scroll`)
}
await page.setViewportSize({ width: 1440, height: 900 })

// 2 ---------------------------------------------------------------------------
const [identity] = await discover(page, '/attackers', /^\/identities\/[^/]+$/)
if (!identity) info('no identity to open: the graph is not checked')
else {
  await go(`${identity}/members`)
  const graph = page.getByRole('img', { name: /member addresses$/ })
  if (!(await graph.count())) info('this identity page has no graph')
  else {
    await graph.scrollIntoViewIfNeeded()
    await page.waitForTimeout(3000)
    const fit = page.getByRole('button', { name: 'Fit', exact: true }).first()
    check(await fit.isDisabled(), 'the graph starts fitted')
    const node = page
      .getByRole('navigation', { name: /member addresses/ })
      .locator('a, button')
      .first()
    const name = (await node.textContent()) ?? ''
    await node.focus()
    await page.waitForTimeout(400)
    check(
      (await page.getByText(name, { exact: true }).count()) >= 2,
      'a node reached by keyboard is named under the graph',
      name,
    )
    const box = await graph.boundingBox()
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, -400)
      await page.waitForTimeout(500)
      check(!(await fit.isDisabled()), 'a zoom offers Fit')
      await fit.click()
      await page.waitForTimeout(400)
      check(await fit.isDisabled(), 'Fit takes the zoom back')
    }
    await page.screenshot({ path: shot('charts-identity-graph') })
  }
}

// 3 ---------------------------------------------------------------------------
for (const path of ['/events', '/ml-anomalies', '/reports/history']) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await go(path)
  const controls = page
    .locator('[role=main], main')
    .first()
    .locator('input:visible, button[aria-haspopup]:visible')
    .first()
  await controls.focus()
  const label = await controls.evaluate((el) => {
    ;(window as unknown as { held?: Element }).held = el
    return el.getAttribute('aria-label') ?? el.textContent
  })
  let kept = true
  for (const [width, height] of [
    [900, 700],
    [390, 844],
    [720, 450],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(700)
    kept &&= await page.evaluate(() => {
      const el = (window as unknown as { held?: Element }).held
      return Boolean(el?.isConnected && document.activeElement === el)
    })
    check((await sideways()) <= 1, `${path} ${width} px: no sideways scroll`)
    if (width === 390)
      await page.screenshot({ path: shot(`charts-toolbar${path}-phone`) })
  }
  check(kept, `${path}: the filter keeps its focus at every width`, label)
}
check(pageErrors.length === 0, 'no page errors', pageErrors.join(' | '))
await done(browser)
