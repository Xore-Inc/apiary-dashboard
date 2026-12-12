// What a sandbox run recorded, in the payload's run view (APIARY#4182).
//
// 779efbb8… is the Android test APK; run_cc89ea25… is its #4182 evidence
// run. Its Linux sandbox analyzer shows, in place: the output by section with
// the logcat lines unfolded, the files the app created or changed with the
// marker file's content, and the files the job exported with their download
// links (an exported file, when there is one, downloads). The records are an
// administrator's read: the viewer sees the run view without them.
//
// Run as the administrator (BETA_ADMIN_STORAGE_STATE). Nothing is written.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… bun e2e/live/run-records.ts
import {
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
} from './lib'

const APK = '779efbb89e2bdb3e90cd810911ae3ac70e0bbaebdab125601f4b97f607e888ea'
const RUN =
  process.env.RUN ??
  'run_cc89ea255abcdcd60a7118ceb7e74efa5c9386b50f209890835525494b743aa5'
const MARKER = 'apiary-test-marker.txt'

const browser = await launch()
check(Boolean(adminStatePath), 'an administrator session is given')
if (!adminStatePath) await done(browser)
const context = await adminSignedIn(browser)
const page = await context.newPage()
await page.goto(`${base}/payloads/${APK}/runs?run=${RUN}`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 25_000)
await requireSession(page, browser)

const region = page.locator('[data-run-records="linux-sandbox"]')
await region.waitFor({ timeout: 60_000 }).catch(() => {})
check(
  (await region.count()) === 1,
  'the Linux sandbox analyzer shows what the run recorded',
)
const text = (await region.innerText().catch(() => '')) ?? ''
check(/logcat/i.test(text), 'the logcat section is shown')
check(
  /\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} /.test(text),
  'logcat lines are shown unfolded',
  text.slice(0, 200),
)
check(text.includes(MARKER), 'the marker file is listed among the files')
check(/APIARY-TEST token=/.test(text), "the marker file's content is previewed")
check(/Exported files/.test(text), 'the exported files are listed')
const links = region.locator('a[href*="/api/artifact/sandbox/"]')
const count = await links.count()
info(`exported files linked: ${count}`)
if (count > 0) {
  const href = await links.first().getAttribute('href')
  const response = await page.request.get(new URL(href ?? '', base).toString())
  check(
    response.status() === 200,
    'an exported file downloads',
    `${response.status()} ${href}`,
  )
}
await page.screenshot({ path: shot('run-records-admin'), fullPage: true })
await done(browser)
