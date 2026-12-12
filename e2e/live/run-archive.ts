// Run archive (apiary-dashboard#607), live, as the UI test admin. It CHANGES
// data: it archives the admin's oldest runs, starts a run and restores one,
// so it runs only with ARCHIVE_PROOF=1.
//
//   ARCHIVE_PROOF=1 KEEP_RUNS=run_aaa,run_bbb SAMPLE=<sha256 with no run> \
//     bun e2e/live/run-archive.ts
//
// KEEP_RUNS are left active (evidence runs). SAMPLE is a payload the admin
// has not analysed, so the started run is new rather than an earlier one
// named again. The backend counts and changes; this checks what the page
// shows of it.
import {
  adminSignedIn,
  base,
  check,
  done,
  info,
  launch,
  settle,
  shot,
} from './lib'
import { dialogOf, openFromEntry, pickSample, toPro } from './run-dialog-lib'
import type { Locator } from 'playwright-core'

if (process.env.ARCHIVE_PROOF !== '1') {
  info('ARCHIVE_PROOF is not 1: this check changes data, skipped')
  process.exit(0)
}
const keep = (process.env.KEEP_RUNS ?? '').split(',').filter(Boolean)
const sample = process.env.SAMPLE?.trim() ?? ''

const browser = await launch()
const context = await adminSignedIn(browser)
const page = await context.newPage()

/** The run id a selection checkbox names ("Select run_…"). */
const idOf = async (box: Locator) =>
  (
    await box.evaluate(
      (el) =>
        el.getAttribute('aria-label') ??
        (el.id
          ? document.querySelector(`label[for="${el.id}"]`)?.textContent
          : null) ??
        el.closest('label')?.textContent ??
        '',
    )
  ).match(/run_[0-9a-f]{64}/)?.[0] ?? ''

const quota = async (): Promise<number> => {
  const line = page.getByText(/\d+ of \d+ of your runs count toward/).first()
  await line.waitFor({ timeout: 30_000 })
  return Number((await line.textContent())?.match(/(\d+) of/)?.[1] ?? NaN)
}

await page.goto(`${base}/payload-workbench/results?tab=workbench&mine=true`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 25_000)
const before = await quota()
info(`runs counting toward the limit before: ${before}`)
await page.screenshot({ path: shot('archive-before'), fullPage: true })

// The run limit's link: the oldest 25 of the admin's own runs, all selected.
await page.goto(
  `${base}/payload-workbench/results?tab=workbench&order=oldest&mine=true&count=25&select=all`,
  { waitUntil: 'load', timeout: 90_000 },
)
await settle(page, 25_000)
await page
  .getByText(/^\d+ selected$/)
  .first()
  .waitFor({ timeout: 30_000 })
const selected = Number(
  (
    await page
      .getByText(/^\d+ selected$/)
      .first()
      .textContent()
  )?.split(' ')[0],
)
check(selected > 0, 'the oldest runs open selected', `${selected} selected`)
for (const id of keep) {
  const box = page.getByRole('checkbox', { name: `Select ${id}` })
  if ((await box.count()) && (await box.isChecked())) {
    await box.uncheck()
    info(`kept ${id.slice(0, 12)}…`)
  }
}
await page.getByRole('button', { name: 'Archive selected' }).click()
const archived = page.getByText(/^Archived \d+ runs?/).first()
await archived.waitFor({ timeout: 30_000 })
const said = (await archived.textContent()) ?? ''
info(said)
await page.screenshot({ path: shot('archive-done'), fullPage: true })
const after = Number(said.match(/(\d+) of (\d+) of your runs/)?.[1] ?? NaN)
check(
  after < before && after < 100,
  'archiving brings the count below the limit',
  `${before} -> ${after}`,
)

// A new run starts.
if (sample) {
  const dialog = await openFromEntry(page, base)
  await pickSample(page, dialog, sample)
  await toPro(dialog)
  for (const other of [
    'Ghidra',
    'Rev·Deck',
    'Linux sandbox',
    'Windows sandbox',
    'CAPE',
    'GitHub analysis',
    'Static tools',
    'Local-LLM report',
  ]) {
    const box = dialog
      .getByRole('checkbox', { name: new RegExp(`^${other}`) })
      .first()
    if (!(await box.count()) || (await box.isDisabled())) continue
    if (await box.isChecked()) await box.setChecked(false)
  }
  await dialogOf(page).getByRole('button', { name: 'Run analysis' }).click()
  const banner = page
    .getByText(
      /Run run_[0-9a-f]{64} queued|An identical run|analysis run limit/,
    )
    .first()
  await banner.waitFor({ timeout: 45_000 })
  const text = (await banner.textContent()) ?? ''
  check(/queued/.test(text), 'a new run starts below the limit', text)
  await page.screenshot({ path: shot('archive-new-run'), fullPage: true })
} else check(false, 'a new run starts below the limit', 'SAMPLE is unset')

// An archived run stays listed under Archived and comes back.
await page.goto(
  `${base}/payload-workbench/results?tab=workbench&mine=true&runs=archived`,
  { waitUntil: 'load', timeout: 90_000 },
)
await settle(page, 25_000)
const first = page.getByRole('checkbox', { name: /^Select run_/ }).first()
await first.waitFor({ timeout: 30_000 })
const restoreId = await idOf(first)
await first.check()
await page.getByRole('button', { name: 'Restore selected' }).click()
const restored = page.getByText(/^Restored 1 run/).first()
await restored.waitFor({ timeout: 30_000 })
check(true, 'an archived run is restored', (await restored.textContent()) ?? '')
info(`RESTORED=${restoreId}`)
await page.screenshot({ path: shot('archive-restored'), fullPage: true })

// The run view keeps archived runs and offers Restore.
const archivedRun = page.getByRole('checkbox', { name: /^Select run_/ }).first()
if (await archivedRun.count()) {
  const id = await idOf(archivedRun)
  const hash = await page
    .locator(`a[href^="/payloads/"]`)
    .first()
    .getAttribute('href')
  if (hash) {
    await page.goto(`${base}${hash}/runs?run=${id}`, {
      waitUntil: 'load',
      timeout: 90_000,
    })
    await settle(page, 25_000)
    await page
      .getByRole('button', { name: 'Restore run' })
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    check(
      (await page.getByRole('button', { name: 'Restore run' }).count()) > 0,
      'the run view shows an archived run and offers Restore',
      id,
    )
    await page.screenshot({ path: shot('archive-run-view'), fullPage: true })
  }
}
await done(browser)
