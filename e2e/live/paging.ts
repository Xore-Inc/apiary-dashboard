// Sigma hits and entity timelines, 50 entries at a time (#450), as a viewer.
// Read-only.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [SOURCE_IP=…] bun e2e/live/paging.ts
//
// On a desktop and on a phone:
// 1. Hits: at most 50 rows, the next page has other rows and is in the URL, a
//    page past the end shows the last one, another level starts at page 1.
// 2. The timeline of a busy source, its AS and a payload: at most 50 entries,
//    next and back, no entry on two pages, the kinds add up to "All", one kind
//    shows only that kind.
// 3. A source's timeline still reads All time and a custom span.
import type { Locator, Page } from 'playwright-core'
import {
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  signedIn,
  shot,
} from './lib'

const RANGE = /^([\d,]+)–([\d,]+) of ([\d,]+)/
const num = (text: string) => Number(text.replaceAll(',', ''))

const browser = await launch()
for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  const context = await signedIn(browser, { viewport })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  const main = page.getByRole('main')
  const open = async (path: string) => {
    await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
    await requireSession(page, browser)
    await settle(page, 25_000)
  }
  /** "51–100 of 420" of the list on screen, once it starts at `from`. */
  const range = async (from?: number) => {
    const text = main.getByText(RANGE).first()
    for (let i = 0; i < 120; i++) {
      const [, start, end, total] =
        RANGE.exec((await text.textContent().catch(() => '')) ?? '') ?? []
      if (start && (from === undefined || num(start) === from))
        return { start: num(start), end: num(end), total: num(total) }
      await page.waitForTimeout(250)
    }
    return undefined
  }
  const step = (name: RegExp) => main.getByRole('button', { name }).last()
  /** What each row links to first: its event, payload or analysis. */
  const links = (rows: Locator) =>
    rows.evaluateAll((all) =>
      all.map((row) => {
        const hrefs = [...row.querySelectorAll('a')].map((a) =>
          a.getAttribute('href'),
        )
        return hrefs.at(-1) ?? ''
      }),
    )

  // 1. Hits.
  await open('/detections?view=hits&range=30d')
  const first = await range(1)
  const rows = main.locator('tbody tr')
  if (!first) check(false, `${device}: Hits shows which rows it lists`)
  else {
    const one = await links(rows)
    check(
      one.length === first.end && one.length <= 50,
      `${device}: Hits lists one page`,
      `${one.length} rows, ${first.start}–${first.end} of ${first.total}`,
    )
    if (first.total > 50) {
      await step(/next/i).click()
      const second = await range(51)
      await settle(page, 15_000)
      const two = await links(rows)
      check(
        second !== undefined && page.url().includes('page=2'),
        `${device}: the next page of hits opens and is in the URL`,
        page.url().replace(base, ''),
      )
      check(
        two.length > 0 && two.join() !== one.join(),
        `${device}: the next page of hits has other rows`,
      )
      await page.screenshot({ path: shot(`paging-hits-${device}`) })
      await open('/detections?view=hits&range=30d&page=99999')
      const last = await range()
      check(
        last !== undefined && last.start > 1 && last.end >= last.start,
        `${device}: a page past the end shows the last hits`,
        JSON.stringify(last),
      )
      await main.getByText('high', { exact: true }).first().click()
      check(
        (await range(1)) !== undefined && !page.url().includes('page='),
        `${device}: another level starts at the first page`,
        page.url().replace(base, ''),
      )
    } else info(`${device}: only ${first.total} hits, so no second page`)
  }

  // 2. Timelines.
  const hrefOf = async (path: string, pattern: string) => {
    await open(path)
    const link = main.locator(`a[href^="${pattern}"]`).first()
    await link.waitFor({ timeout: 30_000 }).catch(() => undefined)
    return (await link.getAttribute('href').catch(() => null))?.split('?')[0]
  }
  const timeline = async (name: string, path: string) => {
    await open(`${path}/timeline?range=7d`)
    const start = await range(1)
    if (!start) {
      const empty = await main.getByText('Nothing happened in this').count()
      return check(empty > 0, `${device}, ${name}: timeline`, 'no range shown')
    }
    const entries = main.getByRole('listitem').filter({
      has: page.locator('a[href^="/events/"], a[href^="/payloads/"], a'),
    })
    const list = async () =>
      (await links(entries)).filter((href) => /^\/(events|ml|llm)/.test(href))
    const one = await list()
    check(
      start.end <= 50 && one.length <= 50,
      `${device}, ${name}: one page of at most 50 entries`,
      `${one.length} entries, ${start.start}–${start.end} of ${start.total}`,
    )
    const kinds = await kindCounts(page)
    if (kinds.length > 2)
      check(
        kinds[0].count === kinds.slice(1).reduce((sum, k) => sum + k.count, 0),
        `${device}, ${name}: the kinds add up to All`,
        JSON.stringify(kinds),
      )
    if (start.total > 50) {
      await step(/next/i).click()
      check(
        (await range(51)) !== undefined,
        `${device}, ${name}: the next page opens`,
      )
      const two = await list()
      check(
        two.every((href) => !one.includes(href)),
        `${device}, ${name}: no entry is on both pages`,
      )
      await step(/prev/i).click()
      check(
        (await range(1)) !== undefined,
        `${device}, ${name}: back to the first page`,
      )
    } else info(`${device}, ${name}: ${start.total} entries, one page`)
    if (kinds.length > 2) {
      const kind = kinds.at(-1)!
      await main.getByText(kind.label, { exact: true }).first().click()
      let shown = await range()
      for (let i = 0; i < 80 && shown?.total !== kind.count; i++) {
        await page.waitForTimeout(250)
        shown = await range()
      }
      check(
        shown?.total === kind.count,
        `${device}, ${name}: one kind lists only that kind`,
        `${kind.label}: ${JSON.stringify(shown)}`,
      )
    }
    await page.screenshot({ path: shot(`paging-timeline-${name}-${device}`) })
  }
  const source = process.env.SOURCE_IP
    ? `/sources/${process.env.SOURCE_IP}`
    : await hrefOf('/attackers?range=7d', '/sources/')
  const payload = await hrefOf('/payloads', '/payloads/')
  if (source) {
    await timeline('source', source)
    const asn = await hrefOf(source, '/asn/')
    if (asn) await timeline('asn', asn)
    const day = (ago: number) =>
      `${new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10)}T00:00Z`
    for (const span of ['all', `${day(7)}..${day(0)}`]) {
      await open(`${source}/timeline?range=${span}`)
      check(
        (await range()) !== undefined ||
          (await main.getByText('Nothing happened in this').count()) > 0,
        `${device}: a source's timeline reads ${span === 'all' ? 'All time' : 'a custom span'}`,
      )
    }
  } else check(false, `${device}: a source to open`)
  if (payload) await timeline('payload', payload)
  check(errors.length === 0, `${device}: no page error`, errors.join(' | '))
  await context.close()
}
await done(browser)

/** The timeline's kinds with their counts, "All (420)" first. */
async function kindCounts(page: Page) {
  const texts = await page
    .getByRole('main')
    .getByRole('radio')
    .evaluateAll((all) =>
      all.map((el) => el.getAttribute('aria-label') || el.textContent || ''),
    )
  return texts.flatMap((label) => {
    const [, count] = /\(([\d,]+)\)$/.exec(label.trim()) ?? []
    return count ? [{ label: label.trim(), count: num(count) }] : []
  })
}
