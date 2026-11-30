// The GPU queue on Analysis results, as an administrator: a finished job shows
// its own state (completed or failed, never queued), a completed Ghidra triage
// job's result link opens that payload's Ghidra result, a failed job shows its
// reason, and a running job shows its elapsed time.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… bun e2e/live/gpu-queue.ts
//
// Skipped (exit 0, as the other admin-only checks do) when no administrator
// session is named. Read-only: the check opens the queue and its result, and
// sends no write.
import { existsSync } from 'node:fs'
import { base, check, done, info, launch, requireSession, settle, shot } from './lib'

const adminState = process.env.BETA_ADMIN_STORAGE_STATE?.trim()
if (!adminState) {
  info('gpu-queue: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)')
  process.exit(0)
}
if (!existsSync(adminState)) {
  console.log(`SKIP BETA_ADMIN_STORAGE_STATE names no file (${adminState})`)
  process.exit(2)
}

const FINISHED = new Set(['completed', 'failed', 'aborted'])
const browser = await launch()
const context = await browser.newContext({ storageState: adminState, viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
await page.goto(`${base}/payload-workbench/results`, { waitUntil: 'load', timeout: 90_000 })
await settle(page, 20_000)
await requireSession(page, browser)

const table = page.getByRole('table', { name: 'GPU queue jobs' })
await table.waitFor({ state: 'visible', timeout: 30_000 })
await page.screenshot({ path: shot('gpu-queue'), fullPage: true })

type Row = { cells: string[]; hrefs: string[] }
const header = await table.locator('thead th').allInnerTexts()
const column = (name: string) => header.map((h) => h.trim()).indexOf(name)
const statusAt = column('Status')
const ranAt = column('Ran')
const resultAt = column('Result')
const rows: Row[] = await table.locator('tbody tr').evaluateAll((trs) =>
  trs.map((tr) => ({
    cells: Array.from(tr.querySelectorAll('td')).map((td) => (td as HTMLElement).innerText.trim()),
    hrefs: Array.from(tr.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? ''),
  })),
)
check(statusAt >= 0 && ranAt >= 0 && resultAt >= 0, 'the queue table has Status, Ran and Result columns', `header ${header.join(' | ')}`)
check(rows.length > 0, 'the queue lists jobs', `${rows.length} row(s)`)

const finishedRows = rows.filter((row) => row.cells[ranAt]?.startsWith('finished'))
const statusOf = (row: Row) => row.cells[statusAt] ?? ''
check(finishedRows.length > 0, 'the queue has finished jobs to check', `${finishedRows.length} finished row(s)`)
const queuedWhileFinished = finishedRows.filter((row) => statusOf(row) === 'queued')
check(queuedWhileFinished.length === 0, 'no finished job shows queued', queuedWhileFinished.map((row) => `${row.cells[1]}: ${row.cells[ranAt]}`).join('; ') || 'none')
const unknownFinished = finishedRows.filter((row) => !FINISHED.has(statusOf(row)))
check(unknownFinished.length === 0, 'every finished job shows a state the queue knows (completed, failed or aborted)', unknownFinished.map((row) => statusOf(row)).join(', ') || 'all known')

// The result link of a completed Ghidra triage job opens that payload's Ghidra result.
const triage = rows.find((row) => statusOf(row) === 'completed' && row.cells[1] === 'ghidra-triage' && row.hrefs.some((href) => /^\/payloads\/[0-9a-f]{64}\/ghidra$/.test(href)))
check(Boolean(triage), 'a completed Ghidra triage job links to its result')
if (triage) {
  const href = triage.hrefs.find((h) => /^\/payloads\/[0-9a-f]{64}\/ghidra$/.test(h)) ?? ''
  const result = await context.newPage()
  await result.goto(`${base}${href}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(result, 20_000)
  const text = await result.evaluate(() => document.body.innerText)
  check(text.includes('Automated triage'), 'the link opens the payload Ghidra result with its automated triage', href)
  await result.screenshot({ path: shot('gpu-queue-result'), fullPage: true })
}

// A failed job says why, in its own row.
const failed = rows.filter((row) => statusOf(row) === 'failed')
if (failed.length) {
  const reasonless = failed.filter((row) => !/^Failed: \S/.test(row.cells[resultAt] ?? ''))
  check(reasonless.length === 0, 'every failed job shows its reason', reasonless.map((row) => row.cells[resultAt]).join('; ') || 'all show a reason')
} else {
  info('gpu-queue: no failed job in the queue now, so the failure reason is not checked this run')
}

// A running job shows how long it has been running.
const running = rows.filter((row) => statusOf(row) === 'running')
if (running.length) {
  const noElapsed = running.filter((row) => !/^running \d/.test(row.cells[ranAt] ?? ''))
  check(noElapsed.length === 0, 'every running job shows its elapsed time', noElapsed.map((row) => row.cells[ranAt]).join('; ') || 'all show elapsed time')
} else {
  info('gpu-queue: no running job in the queue now, so the elapsed time is not checked this run')
}

await done(browser)
