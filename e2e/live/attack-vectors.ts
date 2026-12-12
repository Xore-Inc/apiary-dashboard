// The overview's attack vectors across several sensors (dash#525), as a viewer:
// two sensors picked by URL give one count per port and protocol that is the sum
// of the two sensors' own counts, each row opens to that split, the selection is
// shown as chips and survives a reload, Select none and Select all write the URL,
// and the range picker's custom span is the window. The same picker narrows the
// Activity heatmap and the Sensor feeds table.
//
// With VECTOR_TRUTH, the counts are also held against Elasticsearch: a JSON file
// { "<sensor>": { "ports": { "<port>": n }, "protocols": { "<proto>": n } } } with
// each sensor's counts over the same span, from the same filter as the backend
// (honeypot-v2-*, event.sensor, @timestamp gte from / lte to, the internal-probe
// exclusion), e.g. one terms aggregation per sensor with size 100.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [VECTOR_SENSORS=cowrie,dionaea] \
//   [VECTOR_SPAN=2026-12-04T00:00Z..2026-12-05T00:00Z] [VECTOR_TRUTH=truth.json] \
//   bun e2e/live/attack-vectors.ts
import { readFileSync } from 'node:fs'
import type { Page } from 'playwright-core'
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
} from './lib'

type Split = { sensor: string; count: number }
type Row = { id: string; label: string; count: number; by_sensor: Split[] }
type Read = {
  sensors: string[]
  selected: string[]
  vectors: { ports: Row[]; protocols: Row[]; total: number } | null
}
type Truth = Partial<
  Record<
    string,
    {
      ports: Partial<Record<string, number>>
      protocols: Partial<Record<string, number>>
    }
  >
>

/** The day that ended at the last whole hour but one: a closed window, so the counts hold still. */
function defaultSpan(): string {
  const end = new Date()
  end.setUTCMinutes(0, 0, 0)
  end.setUTCHours(end.getUTCHours() - 1)
  const start = new Date(end.getTime() - 24 * 3_600_000)
  const iso = (d: Date) => `${d.toISOString().slice(0, 16)}Z`
  return `${iso(start)}..${iso(end)}`
}

const sensors = (process.env.VECTOR_SENSORS?.trim() || 'cowrie,dionaea')
  .split(',')
  .filter(Boolean)
const span = process.env.VECTOR_SPAN?.trim() || defaultSpan()
const truth = process.env.VECTOR_TRUTH?.trim()
  ? (JSON.parse(readFileSync(process.env.VECTOR_TRUTH.trim(), 'utf8')) as Truth)
  : null
info(
  `sensors ${sensors.join(', ')}; span ${span}${truth ? '; held against Elasticsearch' : ''}`,
)

const browser = await launch()
const context = await signedIn(browser, {
  viewport: { width: 1440, height: 1000 },
})
const page = await context.newPage()

const open = async (search: string) => {
  await page.goto(`${base}/?${search}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 30_000)
  await requireSession(page, browser)
}

/** The attack-vectors read the panel made (the overview page's `vectors`
 * part, #578), from the page's query cache, once it answered. */
async function vectorsRead(
  p: Page,
  selection: string | null,
): Promise<Read | null> {
  await p
    .waitForFunction(
      () =>
        (window as unknown as { __TSR_ROUTER__?: unknown }).__TSR_ROUTER__ !==
        undefined,
      undefined,
      { timeout: 30_000 },
    )
    .catch(() => {})
  const read = () =>
    p.evaluate((sel) => {
      const client = (
        window as unknown as {
          __TSR_ROUTER__: {
            options: {
              context: {
                queryClient: {
                  getQueryCache: () => {
                    findAll: (filter: { queryKey: unknown[] }) => Array<{
                      queryKey: unknown[]
                      state: { data: unknown }
                    }>
                  }
                }
              }
            }
          }
        }
      ).__TSR_ROUTER__.options.context.queryClient
      const hit = client
        .getQueryCache()
        .findAll({ queryKey: ['getOverviewPage'] })
        .find((query) => {
          const args = query.queryKey[1] as {
            part?: string
            sensors?: string
          }
          return (
            args.part === 'vectors' &&
            (args.sensors ?? null) === sel &&
            query.state.data !== undefined
          )
        })
      return hit?.state.data ?? null
    }, selection)
  for (let i = 0; i < 60; i++) {
    const data = (await read()) as Read | null
    if (data) return data
    await p.waitForTimeout(500)
  }
  return null
}

const panel = () =>
  page
    .getByRole('heading', { name: 'Attack vectors', exact: true })
    .locator(
      'xpath=ancestor::*[contains(@class, "card") or contains(@class, "Card")][1]',
    )
const byKey = (rows: Row[]) => new Map(rows.map((row) => [row.label, row]))

// 1. Two sensors by URL: one read, the selection named as chips.
await open(
  `range=${encodeURIComponent(span)}&vectorSensors=${sensors.join(',')}`,
)
const both = await vectorsRead(page, sensors.join(','))
check(
  both !== null && both.vectors !== null,
  'the panel reads the two sensors',
  both ? `${both.selected.join(',')}` : 'no read',
)
check(
  both !== null &&
    sensors.every((s) => both.selected.includes(s)) &&
    both.selected.length === sensors.length,
  'the read covers exactly the sensors in the URL',
  both?.selected.join(',') ?? '',
)
const chipText = await panel()
  .innerText()
  .catch(() => '')
check(
  sensors.every((s) => chipText.includes(s)),
  'each selected sensor is shown in the panel',
  '',
)
await panel()
  .screenshot({ path: shot('attack-vectors-two-sensors') })
  .catch(() => {})

if (both?.vectors) {
  const { ports, protocols, total } = both.vectors
  info(
    `total ${total}; top ports ${ports
      .slice(0, 5)
      .map((r) => `${r.label}=${r.count}`)
      .join(' ')}; top protocols ${protocols
      .slice(0, 5)
      .map((r) => `${r.label}=${r.count}`)
      .join(' ')}`,
  )
  // 2. Each row's count is the sum of its per-sensor split, over selected sensors only.
  for (const [name, rows] of [
    ['ports', ports],
    ['protocols', protocols],
  ] as const) {
    const bad = rows.filter(
      (row) =>
        row.by_sensor.reduce((sum, split) => sum + split.count, 0) !==
          row.count ||
        row.by_sensor.some((split) => !sensors.includes(split.sensor)),
    )
    check(
      rows.length > 0 && bad.length === 0,
      `every ${name} row is the sum of its selected sensors' counts`,
      bad.map((r) => r.label).join(',') || `${rows.length} rows`,
    )
  }
  // 3. The table shows the counts, and the first row opens to its split.
  const firstPort = ports.at(0)
  if (firstPort) {
    const table = page.getByRole('table', { name: /^Targeted ports/ }).first()
    const text = await table.innerText().catch(() => '')
    check(
      text.includes(firstPort.count.toLocaleString('en-US')),
      "the ports table shows the top port's combined count",
      `${firstPort.label} ${firstPort.count}`,
    )
    await table
      .getByRole('row')
      .nth(1)
      .click({ position: { x: 200, y: 10 } })
      .catch(() => {})
    const split = page
      .getByRole('table', {
        name: new RegExp(`${firstPort.label}, by sensor$`),
      })
      .first()
    await split.waitFor({ timeout: 10_000 }).catch(() => {})
    const splitText = await split.innerText().catch(() => '')
    check(
      firstPort.by_sensor.every(
        (s) =>
          splitText.includes(s.sensor) &&
          splitText.includes(s.count.toLocaleString('en-US')),
      ),
      "the top port opens to each sensor's count",
      firstPort.by_sensor.map((s) => `${s.sensor}=${s.count}`).join(' '),
    )
    await panel()
      .screenshot({ path: shot('attack-vectors-row-open') })
      .catch(() => {})
  }

  // 4. Each sensor alone: its own count of a port is what the combined row says it contributed.
  const singles = new Map<string, Read | null>()
  for (const sensor of sensors) {
    await open(`range=${encodeURIComponent(span)}&vectorSensors=${sensor}`)
    singles.set(sensor, await vectorsRead(page, sensor))
  }
  for (const [name, rows] of [
    ['ports', ports],
    ['protocols', protocols],
  ] as const) {
    let compared = 0
    const mismatches: string[] = []
    for (const row of rows) {
      // A single read is a top 12 of its own: a key it does not list counts 0
      // only when the list is shorter than that (complete); else it is unknown.
      const own = sensors.map((s) => {
        const list = singles.get(s)?.vectors?.[name]
        if (!list) return undefined
        const hit = byKey(list).get(row.label)
        return hit ? hit.count : list.length < 12 ? 0 : undefined
      })
      if (own.some((count) => count === undefined)) continue
      compared++
      const summed = own.reduce<number>((sum, count) => sum + (count ?? 0), 0)
      if (summed !== row.count)
        mismatches.push(`${row.label}: ${row.count} vs ${summed}`)
    }
    check(
      compared > 0 && mismatches.length === 0,
      `the two sensors' own ${name} counts add up to the combined count`,
      mismatches.join('; ') || `${compared} keys compared`,
    )
  }

  // 5. Elasticsearch, when given: every combined row and its split.
  if (truth) {
    for (const [name, rows] of [
      ['ports', ports],
      ['protocols', protocols],
    ] as const) {
      const mismatches: string[] = []
      for (const row of rows) {
        const expected = sensors.reduce(
          (sum, s) => sum + (truth[s]?.[name][row.label] ?? 0),
          0,
        )
        if (expected !== row.count)
          mismatches.push(`${row.label}: panel ${row.count}, ES ${expected}`)
        for (const split of row.by_sensor) {
          const es = truth[split.sensor]?.[name][row.label] ?? 0
          if (es !== split.count)
            mismatches.push(
              `${row.label}/${split.sensor}: panel ${split.count}, ES ${es}`,
            )
        }
      }
      check(
        mismatches.length === 0,
        `the combined ${name} counts and splits match Elasticsearch`,
        mismatches.slice(0, 6).join('; ') || `${rows.length} rows`,
      )
    }
  }
}

// 6. Select none and Select all write the URL; a reload keeps the selection.
await open(
  `range=${encodeURIComponent(span)}&vectorSensors=${sensors.join(',')}`,
)
await vectorsRead(page, sensors.join(','))
await panel()
  .getByRole('button', { name: /^Sensors:/ })
  .click()
await page.getByRole('button', { name: 'Select none' }).click()
await page.keyboard.press('Escape')
await page.waitForTimeout(1000)
check(
  new URL(page.url()).searchParams.get('vectorSensors') === '',
  'Select none writes an empty selection to the URL',
  page.url().split('?')[1] ?? '',
)
check(
  (await panel().innerText()).includes('Select one or more sensors'),
  'with nothing selected the panel asks for a selection',
  '',
)
// The panel's own Select all, beside "No sensor selected".
await panel().getByRole('button', { name: 'Select all' }).click()
await page.waitForTimeout(1000)
check(
  !new URL(page.url()).searchParams.has('vectorSensors'),
  'Select all leaves the default (every sensor) out of the URL',
  page.url().split('?')[1] ?? '',
)
const all = await vectorsRead(page, null)
check(
  all !== null &&
    all.selected.length === all.sensors.length &&
    all.sensors.length >= sensors.length,
  'every sensor that reported in the span is selected',
  all ? `${all.selected.length} of ${all.sensors.length}` : 'no read',
)

// 7. The other sensor-scoped panels: the Activity heatmap and the Sensor feeds table.
await open(`activitySensors=${sensors.join(',')}`)
await page.waitForTimeout(3000)
const activity = page
  .getByRole('heading', { name: 'Activity, last 24h', exact: true })
  .locator(
    'xpath=ancestor::*[contains(@class, "card") or contains(@class, "Card")][1]',
  )
const activityText = await activity.innerText().catch(() => '')
check(
  sensors.every((s) => activityText.includes(s)),
  'the Activity panel names the selected sensors',
  '',
)
await activity
  .screenshot({ path: shot('activity-two-sensors') })
  .catch(() => {})
await open(`view=health&feedSensors=${sensors.join(',')}`)
await page.waitForTimeout(3000)
const feeds = page
  .getByRole('heading', { name: 'Sensor feeds', exact: true })
  .locator(
    'xpath=ancestor::*[contains(@class, "card") or contains(@class, "Card")][1]',
  )
const feedRows = await feeds
  .getByRole('table')
  .first()
  .getByRole('row')
  .count()
  .catch(() => 0)
// The header row and one row per selected sensor that has a feed.
check(
  feedRows >= 2 && feedRows <= sensors.length + 1,
  'the Sensor feeds table shows only the selected sensors',
  `${feedRows - 1} rows`,
)
await feeds.screenshot({ path: shot('feeds-two-sensors') }).catch(() => {})

await done(browser)
