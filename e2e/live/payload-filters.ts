// The payload inventory's kind and platform filters, as a viewer (APIARY#430):
// ticking one kind shows only that kind, its count is the count its option
// shows, the choice is kept in the URL, and a reload shows the same count.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/payload-filters.ts
import {
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
  ERROR_TITLES,
} from './lib'

type Option = { label: string; count: number }

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

const open = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 20_000)
  await requireSession(page, browser)
  return page.evaluate(() => document.body.innerText)
}
const countOf = (text: string) => Number(text.replace(/,/g, ''))
// The backend's summary line (#578): "1–50 of 3,782 payloads, newest first".
const shownOf = (text: string) => {
  const match = text.match(/([\d,]+)–([\d,]+) of ([\d,]+) payloads?/)
  return match
    ? { shown: countOf(match[2]), total: countOf(match[3]) }
    : undefined
}

// The options of an open filter: each row is its label and its count.
const optionsOpen = async (name: 'Kind' | 'Platform'): Promise<Option[]> => {
  await page
    .getByRole('button', {
      name: name === 'Kind' ? 'Any kind' : 'Any platform',
    })
    .first()
    .click()
  await settle(page, 1500)
  return page.evaluate(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find(
      (d) =>
        (d as HTMLElement).offsetParent !== null &&
        /^(Kind|Platform)/.test(d.getAttribute('aria-label') || ''),
    ) as HTMLElement | undefined
    if (!dialog) return []
    return [...dialog.querySelectorAll('li')]
      .map((li) => {
        const lines = (li as HTMLElement).innerText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
        // The row reads "label", "label" (the accessible name), then the count.
        const label = lines[0] ?? ''
        const count = Number((lines[lines.length - 1] ?? '').replace(/,/g, ''))
        return { label, count: Number.isFinite(count) ? count : NaN }
      })
      .filter((o) => o.label && Number.isFinite(o.count))
  })
}
// The count line once the list shows the expected total (the filter's refetch has landed).
const countAfter = async (expected: number) => {
  await page
    .waitForFunction(
      (want) => {
        const match = document.body.innerText.match(
          /([\d,]+)–([\d,]+) of ([\d,]+) payloads?/,
        )
        return !!match && Number(match[3].replace(/,/g, '')) === want
      },
      expected,
      { timeout: 60_000 },
    )
    .catch(() => {})
  return shownOf(await page.evaluate(() => document.body.innerText))
}
const pickOption = async (label: string) => {
  await page
    .locator('[role="dialog"]')
    .getByLabel(label, { exact: true })
    .first()
    .click()
  await page.keyboard.press('Escape')
  await settle(page, 5000)
}

// 1. The unfiltered list, All time, and the Kind options with their counts.
let text = await open('/payloads?range=all')
const errorTitle = ERROR_TITLES.find((title) => text.includes(title))
check(!errorTitle, 'the payloads list loads', errorTitle ?? '')
const listed = shownOf(text)
check(
  listed !== undefined,
  'the payloads list shows its count (All time)',
  listed ? `total ${listed.total}` : 'no count line',
)
const kinds = await optionsOpen('Kind')
await page.keyboard.press('Escape')
check(
  kinds.length > 0,
  'the Kind filter offers its kinds with counts',
  kinds.map((k) => `${k.label} ${k.count}`).join('; '),
)
const sumOfKinds = kinds.reduce((sum, option) => sum + option.count, 0)
check(
  listed !== undefined && sumOfKinds === listed.total,
  'the kind counts add up to the list total',
  `kinds ${sumOfKinds} list ${listed?.total}`,
)

// 2. One kind: only that kind is listed, and the count is its option's count.
const pick = [...kinds]
  .sort((a, b) => a.count - b.count)
  .find((option) => option.count > 0)
if (!pick) {
  check(false, 'a kind with payloads exists to filter by')
  await done(browser)
}
await optionsOpen('Kind')
await pickOption(pick!.label)
const pickedUrl = new URL(page.url())
const kindParam = pickedUrl.searchParams.get('kind')
check(
  kindParam !== null && kindParam.length > 0,
  'the kind choice is kept in the URL',
  `kind=${kindParam ?? ''}`,
)
const filtered = await countAfter(pick!.count)
text = await page.evaluate(() => document.body.innerText)
check(
  filtered !== undefined && filtered.total === pick!.count,
  `${pick!.label} shows its option count`,
  `page ${filtered?.total} option ${pick!.count}`,
)
const rowsText = text
const others = kinds.filter(
  (option) => option.label !== pick!.label && option.count > 0,
)
const leaked = others.filter((option) => rowsText.includes(option.label))
check(
  leaked.length === 0,
  `only ${pick!.label} rows are listed`,
  leaked.map((o) => o.label).join(', ') || `${filtered?.shown ?? 0} rows`,
)
await page.screenshot({ path: shot('payloads-kind-filter'), fullPage: false })

// 3. The same filter after a reload: the URL holds it, and the count is the same.
text = await open(
  `/payloads?range=all&kind=${encodeURIComponent(kindParam ?? '')}`,
)
const reloaded = await countAfter(pick!.count)
check(
  reloaded !== undefined &&
    filtered !== undefined &&
    reloaded.total === filtered.total,
  'a reload keeps the kind filter and its count',
  `reloaded ${reloaded?.total} before ${filtered?.total}`,
)
info(`kind ${pick!.label} (${kindParam}): ${pick!.count} payloads`)

// 4. The platform filter: its option count is what the list then shows.
text = await open('/payloads?range=all')
const platforms = await optionsOpen('Platform')
await page.keyboard.press('Escape')
const platform = [...platforms]
  .sort((a, b) => a.count - b.count)
  .find((option) => option.count > 0)
if (platform) {
  await optionsOpen('Platform')
  await pickOption(platform.label)
  const byPlatform = await countAfter(platform.count)
  check(
    byPlatform !== undefined && byPlatform.total === platform.count,
    `${platform.label} platform shows its option count`,
    `page ${byPlatform?.total} option ${platform.count}`,
  )
  check(
    new URL(page.url()).searchParams.get('platform') !== null,
    'the platform choice is kept in the URL',
  )
} else {
  check(false, 'a platform with payloads exists to filter by')
}

await done(browser)
