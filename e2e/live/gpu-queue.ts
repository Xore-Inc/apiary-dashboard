// The GPU queue on Analysis results, as an administrator: a finished job shows
// its own state (completed or failed, never queued), a completed Ghidra triage
// job's result link opens that payload's Ghidra result, a failed job shows its
// reason, a running job shows its elapsed time, and a finished Rev·Deck job links to its RevDeck tab.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… bun e2e/live/gpu-queue.ts
//
// Skipped (exit 0, as the other admin-only checks do) when no administrator
// session is named. Read-only: the check opens the queue and its result, and
// sends no write.
import { existsSync } from 'node:fs'
import {
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
} from './lib'

const adminState = process.env.BETA_ADMIN_STORAGE_STATE?.trim()
if (!adminState) {
  info(
    'gpu-queue: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
if (!existsSync(adminState)) {
  console.log(`SKIP BETA_ADMIN_STORAGE_STATE names no file (${adminState})`)
  process.exit(2)
}

const FINISHED = new Set(['completed', 'failed', 'aborted'])
const browser = await launch()
const context = await browser.newContext({
  storageState: adminState,
  viewport: { width: 1440, height: 1000 },
})
const page = await context.newPage()
await page.goto(`${base}/payload-workbench/results/queue`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 20_000)
await requireSession(page, browser)

const table = page.getByRole('table', { name: 'GPU queue jobs' })
await table.waitFor({ state: 'visible', timeout: 30_000 })
await page.screenshot({ path: shot('gpu-queue'), fullPage: true })

type Row = { cells: string[]; hrefs: string[]; type: string }
const header = await table.locator('thead th').allInnerTexts()
const column = (name: string) => header.map((h) => h.trim()).indexOf(name)
const statusAt = column('Status')
const ranAt = column('Ran')
const resultAt = column('Result')
const rowsOf = () =>
  table.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => ({
      cells: Array.from(tr.querySelectorAll('td')).map((td) =>
        (td as HTMLElement).innerText.trim(),
      ),
      hrefs: Array.from(tr.querySelectorAll('a')).map(
        (a) => a.getAttribute('href') ?? '',
      ),
      // The Type cell shows the type's name; the raw job type is on its data-job-type.
      type:
        tr.querySelector('[data-job-type]')?.getAttribute('data-job-type') ??
        '',
    })),
  )
// The backend pages the queue (#578): its range text says how many jobs
// there are ("1–20 of 276"), and every page is read through the URL.
const rangeText = await page
  .getByText(/^\d[\d,]*–\d[\d,]* of \d[\d,]*$/)
  .first()
  .innerText()
  .catch(() => '')
const total = Number(rangeText.split(' of ')[1]?.replace(/,/g, '') ?? 0)
const first: Row[] = await rowsOf()
const perPage = Math.max(first.length, 1)
const pages = Math.max(1, Math.ceil(total / perPage))
check(
  total > 0 && first.length > 0 && first.length <= 100,
  'the queue answers one page at a time with its total',
  `${rangeText || 'no range text'}, ${first.length} row(s) on page 1`,
)
const rows: Row[] = [...first]
// Each next page by the pager (apiary-dashboard#579): the backend's cursor
// for the page after this one, in the URL.
for (let n = 2; n <= Math.min(pages, 40); n += 1) {
  const before = await page
    .getByText(/^\d[\d,]*–\d[\d,]* of \d[\d,]*$/)
    .first()
    .innerText()
  await page.getByRole('button', { name: /next/i }).first().click()
  await page
    .waitForFunction(
      (text) => !document.body.innerText.includes(text),
      before,
      { timeout: 30_000 },
    )
    .catch(() => {})
  await settle(page, 20_000)
  await table.waitFor({ state: 'visible', timeout: 30_000 })
  rows.push(...(await rowsOf()))
}
check(
  pages < 2 || new URL(page.url()).searchParams.has('cursor'),
  'a page after the first is read by the backend cursor in the URL',
  page.url().replace(base, ''),
)
info(`gpu-queue: read ${rows.length} job(s) over ${pages} page(s)`)
check(
  statusAt >= 0 && ranAt >= 0 && resultAt >= 0,
  'the queue table has Status, Ran and Result columns',
  `header ${header.join(' | ')}`,
)
check(rows.length > 0, 'the queue lists jobs', `${rows.length} row(s)`)

const finishedRows = rows.filter((row) =>
  row.cells[ranAt]?.startsWith('finished'),
)
const statusOf = (row: Row) => row.cells[statusAt] ?? ''
check(
  finishedRows.length > 0,
  'the queue has finished jobs to check',
  `${finishedRows.length} finished row(s)`,
)
const queuedWhileFinished = finishedRows.filter(
  (row) => statusOf(row) === 'queued',
)
check(
  queuedWhileFinished.length === 0,
  'no finished job shows queued',
  queuedWhileFinished
    .map((row) => `${row.type}: ${row.cells[ranAt]}`)
    .join('; ') || 'none',
)
const unknownFinished = finishedRows.filter(
  (row) => !FINISHED.has(statusOf(row)),
)
check(
  unknownFinished.length === 0,
  'every finished job shows a state the queue knows (completed, failed or aborted)',
  unknownFinished.map((row) => statusOf(row)).join(', ') || 'all known',
)

// The result link of a completed Ghidra triage job opens that payload's Ghidra result.
const triage = rows.find(
  (row) =>
    statusOf(row) === 'completed' &&
    row.type === 'ghidra-triage' &&
    row.hrefs.some((href) => /^\/payloads\/[0-9a-f]{64}\/ghidra$/.test(href)),
)
check(Boolean(triage), 'a completed Ghidra triage job links to its result')
if (triage) {
  const href =
    triage.hrefs.find((h) => /^\/payloads\/[0-9a-f]{64}\/ghidra$/.test(h)) ?? ''
  const result = await context.newPage()
  await result.goto(`${base}${href}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(result, 20_000)
  const text = await result.evaluate(() => document.body.innerText)
  check(
    text.includes('Automated triage'),
    'the link opens the payload Ghidra result with its automated triage',
    href,
  )
  await result.screenshot({ path: shot('gpu-queue-result'), fullPage: true })
}

// Every finished job of a type with a result page links to it, and the Rev·Deck link opens a RevDeck tab that renders (APIARY#4078).
const revdeckDone = rows.filter(
  (row) => statusOf(row) === 'completed' && row.type === 'revdeck',
)
check(
  revdeckDone.length > 0,
  'the queue has a completed revdeck job to check',
  `${revdeckDone.length} row(s)`,
)
const unlinked = revdeckDone.filter(
  (row) =>
    !row.hrefs.some((h) => /^\/payloads\/[0-9a-f]{64}\/revdeck$/.test(h)),
)
check(
  unlinked.length === 0,
  'every completed revdeck job links to its payload RevDeck tab',
  unlinked.map((row) => row.cells[resultAt]).join('; ') || 'all linked',
)
// Every job type is a known one (named, with a result rule), and every completed job
// either links to its result or says why its type has no page (a vault answer on the
// job, a benchmark lease, APIARY#4245). "No page for this job type" is what an
// unknown type gets: a new type needs its row in the backend's gpu_queue.rs.
check(
  rows.every((row) => row.type),
  'every row names its job type',
  rows.filter((row) => !row.type).length
    ? 'a row without data-job-type'
    : 'all named',
)
const types = [...new Set(rows.map((row) => row.type))]
info(
  `job types in the queue: ${types.map((type) => `${type} (${rows.filter((row) => row.type === type).length})`).join(', ')}`,
)
const noPage = rows.filter(
  (row) =>
    statusOf(row) === 'completed' &&
    (row.cells[resultAt] ?? '').includes('No page for this job type'),
)
check(
  noPage.length === 0,
  'no completed job is of a type the page does not know ("No page for this job type")',
  noPage.map((row) => row.type).join(', ') || 'none',
)
const silent = rows.filter(
  (row) =>
    statusOf(row) === 'completed' &&
    !row.hrefs.length &&
    !/\w{3}/.test(row.cells[resultAt] ?? ''),
)
check(
  silent.length === 0,
  'every completed job links to its result or says why it has none',
  silent.map((row) => `${row.type}: ${row.cells[resultAt]}`).join('; ') ||
    'all',
)
const revdeckLink = revdeckDone
  .flatMap((row) => row.hrefs)
  .find((h) => /^\/payloads\/[0-9a-f]{64}\/revdeck$/.test(h))
if (revdeckLink) {
  const result = await context.newPage()
  await result.goto(`${base}${revdeckLink}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(result, 20_000)
  const text = await result.evaluate(() => document.body.innerText)
  check(
    !text.includes('This page failed to load') &&
      !text.includes('RevDeck has not analyzed this sample') &&
      /tool calls/.test(text),
    'the revdeck link opens a RevDeck tab with the run',
    revdeckLink,
  )
  await result.screenshot({
    path: shot('gpu-queue-revdeck-result'),
    fullPage: true,
  })
}

// A failed job says why, in its own row.
const failed = rows.filter((row) => statusOf(row) === 'failed')
if (failed.length) {
  const reasonless = failed.filter(
    (row) => !/^Failed: \S/.test(row.cells[resultAt] ?? ''),
  )
  check(
    reasonless.length === 0,
    'every failed job shows its reason',
    reasonless.map((row) => row.cells[resultAt]).join('; ') ||
      'all show a reason',
  )
} else {
  info(
    'gpu-queue: no failed job in the queue now, so the failure reason is not checked this run',
  )
}

// A running job shows how long it has been running.
const running = rows.filter((row) => statusOf(row) === 'running')
if (running.length) {
  const noElapsed = running.filter(
    (row) => !/^running \d/.test(row.cells[ranAt] ?? ''),
  )
  check(
    noElapsed.length === 0,
    'every running job shows its elapsed time',
    noElapsed.map((row) => row.cells[ranAt]).join('; ') ||
      'all show elapsed time',
  )
} else {
  info(
    'gpu-queue: no running job in the queue now, so the elapsed time is not checked this run',
  )
}

await done(browser)
