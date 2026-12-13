// Every analysis path, as an administrator: the test detonations and analyses
// show on the results page with the right status and a result link that opens,
// and a payload's own page lists every path with its latest run or its reason.
//
//   BETA_URL=… BETA_ADMIN_STORAGE_STATE=… \
//   ANALYSIS_LINUX_SHA256=… ANALYSIS_DLL_SHA256=… ANALYSIS_SANDBOX_JOB=… \
//   bun e2e/live/analysis-paths.ts
//
// The samples are named by the environment, never written here (the repository
// is public). Skipped (exit 0) without an administrator session. Read-only.
import { existsSync } from 'node:fs'
import {
  ERROR_TITLES,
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
    'analysis-paths: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
if (!existsSync(adminState)) {
  console.log(`SKIP BETA_ADMIN_STORAGE_STATE names no file (${adminState})`)
  process.exit(2)
}
const linux = process.env.ANALYSIS_LINUX_SHA256?.trim() ?? ''
const dll = process.env.ANALYSIS_DLL_SHA256?.trim() ?? ''
const sandboxJob = process.env.ANALYSIS_SANDBOX_JOB?.trim() ?? ''
if (
  !/^[0-9a-f]{64}$/.test(linux) ||
  !/^[0-9a-f]{64}$/.test(dll) ||
  !sandboxJob
) {
  console.log(
    'SKIP ANALYSIS_LINUX_SHA256, ANALYSIS_DLL_SHA256 (64 hex each) and ANALYSIS_SANDBOX_JOB must name the test samples',
  )
  process.exit(2)
}

const PATH_LABELS = [
  'Deterministic and static',
  'YARA',
  'Static tools (capa, FLOSS, LIEF)',
  'Ghidra',
  'Rev·Deck',
  'Linux sandbox',
  'CAPE',
  'Windows sandbox',
  'GHOSTS',
  'LLM (Ghidra triage)',
]
const browser = await launch()
const context = await browser.newContext({
  storageState: adminState,
  viewport: { width: 1440, height: 1000 },
})
const page = await context.newPage()
await page.goto(`${base}/payload-workbench/results/all`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 20_000)
await requireSession(page, browser)

type Row = { cells: string[]; hrefs: string[] }
async function rowsOf(
  label: string,
): Promise<{ header: string[]; rows: Row[] }> {
  const table = page.getByRole('table', { name: label })
  await table.waitFor({ state: 'visible', timeout: 30_000 })
  const header = (await table.locator('thead th').allInnerTexts()).map((h) =>
    h.trim(),
  )
  const rows: Row[] = await table.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => ({
      cells: Array.from(tr.querySelectorAll('td')).map((td) =>
        (td as HTMLElement).innerText.trim(),
      ),
      hrefs: Array.from(tr.querySelectorAll('a')).map(
        (a) => a.getAttribute('href') ?? '',
      ),
    })),
  )
  return { header, rows }
}

const { header, rows } = await rowsOf('All analysis runs')
await page.screenshot({ path: shot('analysis-paths-results'), fullPage: true })
const statusAt = header.indexOf('Status')
check(
  statusAt >= 0 && rows.length > 0,
  "the results page lists every analysis path's runs",
  `${rows.length} row(s)`,
)

// Each known run: a row linking to its result, with the status the producer wrote.
const expect = [
  {
    label: 'the Linux sandbox run',
    href: `/sandbox/${sandboxJob}`,
    status: 'completed',
  },
  {
    label: 'the Ghidra run on the Linux sample',
    href: `/ghidra/${linux}`,
    status: 'completed',
  },
  {
    label: 'the Ghidra run on the DLL sample',
    href: `/ghidra/${dll}`,
    status: 'completed',
  },
  {
    label: 'the CAPE run on the DLL sample',
    href: `/cape/${dll}`,
    status: 'completed',
  },
]
for (const want of expect) {
  const row = rows.find((r) => r.hrefs.includes(want.href))
  check(Boolean(row), `${want.label} is listed with its result link`, want.href)
  if (row)
    check(
      row.cells[statusAt] === want.status,
      `${want.label} shows ${want.status}`,
      `shows ${row.cells[statusAt]}`,
    )
}

// A result link opens its page (the CAPE result on the DLL sample).
const cape = rows.find((r) => r.hrefs.includes(`/cape/${dll}`))
if (cape) {
  const result = await context.newPage()
  await result.goto(`${base}/cape/${dll}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(result, 20_000)
  const text = await result.evaluate(() => document.body.innerText)
  check(
    text.includes('CAPE result') && !ERROR_TITLES.some((t) => text.includes(t)),
    'the CAPE result link opens the result',
    `/cape/${dll}`,
  )
  await result.close()
}

// A payload's own page lists every path, each with its latest run or its reason.
for (const [name, sha] of [
  ['Linux sample', linux],
  ['DLL sample', dll],
] as const) {
  const payload = await context.newPage()
  await payload.goto(`${base}/payloads/${sha}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(payload, 20_000)
  const table = payload.getByRole('table', {
    name: 'Analysis paths on this payload',
  })
  await table.waitFor({ state: 'visible', timeout: 30_000 })
  const labels = await table.locator('tbody tr td:first-child').allInnerTexts()
  const missing = PATH_LABELS.filter(
    (label) => !labels.some((text) => text.trim() === label),
  )
  check(
    missing.length === 0,
    `the ${name} page lists every analysis path`,
    missing.length ? `missing ${missing.join(', ')}` : `${labels.length} paths`,
  )
  const details = await table
    .locator('tbody tr')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) =>
          (td as HTMLElement).innerText.trim(),
        ),
      ),
    )
  const silent = details.filter((cells) => !cells[3] && !cells[1])
  check(
    silent.length === 0,
    `every path on the ${name} page says what it has (a run, or why not)`,
    silent.map((c) => c[0]).join(', ') || 'all do',
  )
  await payload.screenshot({
    path: shot(`analysis-paths-${name.replace(/\W+/g, '-').toLowerCase()}`),
    fullPage: true,
  })
  await payload.close()
}

await done(browser)
