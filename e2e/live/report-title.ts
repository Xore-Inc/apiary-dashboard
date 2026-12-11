// The run report names the run's real route, image and OS (dash#548), and a
// viewer is not pointed at admin-only run artifacts (dash#546, APIARY#3976).
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//   REPORT_TITLE_WINDOWS_JOB=<windows sandbox job id> REPORT_TITLE_LINUX_JOB=<linux sandbox job id> \
//   [REPORT_TITLE_WEB_RUN=<run_… id of a URL run> [REPORT_TITLE_WEB_PAGE=<page id>]] bun e2e/live/report-title.ts
//
// As the administrator, each run's report heading, OS row, tag and text export
// (the run zip's report.txt) name its own route, never the other's, and the
// run zip's README carries the title. As the viewer the same report reads the
// same, and a URL run's workspace and page analysis fire no /api/run-artifact
// request and show a note, not a broken image. Read only.
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  settle,
  shot,
  shots,
  signedIn,
} from './lib'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BrowserContext, Page } from 'playwright-core'

const WINDOWS = process.env.REPORT_TITLE_WINDOWS_JOB?.trim() || ''
const LINUX = process.env.REPORT_TITLE_LINUX_JOB?.trim() || ''
const WEB_RUN = process.env.REPORT_TITLE_WEB_RUN?.trim() || ''
const WEB_PAGE = process.env.REPORT_TITLE_WEB_PAGE?.trim() || 'p1'
if (!WINDOWS || !LINUX) {
  console.log(
    'SKIP set REPORT_TITLE_WINDOWS_JOB and REPORT_TITLE_LINUX_JOB to completed sandbox job ids',
  )
  process.exit(2)
}
if (!adminStatePath) {
  console.log('SKIP no administrator session (BETA_ADMIN_STORAGE_STATE)')
  process.exit(2)
}

const browser = await launch()
const runs = [
  {
    label: 'windows',
    job: WINDOWS,
    heading: /^Windows sandbox run report( \(Windows[^)]*\))?$/,
    os: /^Windows/,
    other: /Linux/,
  },
  {
    label: 'linux',
    job: LINUX,
    heading: /^Linux sandbox run report$/,
    os: /^Linux/,
    other: /Windows/,
  },
]

async function reportFacts(page: Page, job: string) {
  await page.goto(`${base}/reports/sandbox/${encodeURIComponent(job)}`, {
    waitUntil: 'domcontentloaded',
  })
  const heading = page
    .getByRole('heading', { name: /sandbox run report/ })
    .first()
  await heading.waitFor({ timeout: 30_000 })
  await settle(page)
  const body = await page.locator('body').innerText()
  const osRow = /OS and arch\s*\n+\s*([^\n]+)/.exec(body)?.[1]?.trim() ?? ''
  return { title: (await heading.innerText()).trim(), osRow, body }
}

async function asRole(role: string, context: BrowserContext) {
  const page = await context.newPage()
  for (const run of runs) {
    const facts = await reportFacts(page, run.job)
    check(
      run.heading.test(facts.title),
      `${role}: the ${run.label} run's report is titled for its route`,
      facts.title,
    )
    check(
      run.os.test(facts.osRow),
      `${role}: the ${run.label} run's OS row names its OS`,
      facts.osRow,
    )
    const above = facts.body.slice(0, facts.body.indexOf('Key findings'))
    check(
      !run.other.test(facts.title + facts.osRow),
      `${role}: the ${run.label} run's title and OS row do not name the other route`,
    )
    info(
      `${role} ${run.label}: ${facts.title} | ${facts.osRow} | ${above.length} chars above Key findings`,
    )
    await page.screenshot({
      path: shot(`${role}-${run.label}-report`),
      fullPage: false,
    })
  }
  return page
}

// Administrator: the text export and the zip README carry the same title.
const adminContext = await adminSignedIn(browser)
await asRole('admin', adminContext)
for (const run of runs) {
  const response = await adminContext.request.get(
    `${base}/api/run-zip/sandbox/${encodeURIComponent(run.job)}`,
    { timeout: 120_000 },
  )
  check(
    response.status() === 200,
    `admin: the ${run.label} run's zip downloads`,
    `HTTP ${response.status()}`,
  )
  const file = join(shots, `${run.label}.zip`)
  writeFileSync(file, Buffer.from(await response.body()))
  const inZip = (name: string) =>
    execFileSync('unzip', ['-p', file, name], { encoding: 'utf8' })
  const title =
    run.label === 'windows'
      ? 'Windows sandbox run report'
      : 'Linux sandbox run report'
  const other = run.label === 'windows' ? /Linux/ : /Windows/
  const readme = inZip('README.txt')
  const report = inZip('report/report.txt')
  check(
    readme.includes(`Report: ${title}`) && !other.test(readme),
    `admin: the ${run.label} zip's README names ${title}`,
  )
  check(
    report.startsWith(title) && !other.test(report),
    `admin: the ${run.label} zip's report.txt is titled ${title} and names no other sandbox`,
  )
  info(
    `admin ${run.label} report.txt: ${report.split('\n').slice(0, 5).join(' | ')}`,
  )
}

// Viewer: the same reports read the same, and no artifact request is made.
const viewerContext = await signedIn(browser)
await asRole('viewer', viewerContext)

if (WEB_RUN) {
  const page = await viewerContext.newPage()
  const artifactRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/run-artifact/'))
      artifactRequests.push(request.url())
  })
  for (const analyzer of ['windows-sandbox', 'linux-sandbox']) {
    await page
      .goto(`${base}/live/${WEB_RUN}/${analyzer}`, {
        waitUntil: 'domcontentloaded',
      })
      .catch(() => undefined)
    await settle(page)
  }
  await page.goto(`${base}/analysis/web/${WEB_RUN}/${WEB_PAGE}`, {
    waitUntil: 'domcontentloaded',
  })
  await settle(page)
  await page.screenshot({ path: shot('viewer-web-analysis'), fullPage: false })
  check(
    artifactRequests.length === 0,
    'viewer: the workspace and the page analysis ask for no run artifact',
    artifactRequests.join(' ') || 'none',
  )
  check(
    (await page.getByText(/for administrators only/).count()) > 0,
    'viewer: the page analysis says it is for administrators only',
  )
  const broken = await page.evaluate(
    () =>
      Array.from(document.images).filter((img) =>
        img.src.includes('/api/run-artifact/'),
      ).length,
  )
  check(broken === 0, 'viewer: no image points at a run artifact', `${broken}`)
} else
  info('REPORT_TITLE_WEB_RUN is unset: the viewer web-page check is skipped')

await done(browser)
