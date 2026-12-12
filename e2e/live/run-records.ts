// What a sandbox run recorded, in the payload's run view (APIARY#4182).
//
// 779efbb8… is the Android test APK; run_cc89ea25… is its #4182 evidence
// run. Its Linux sandbox analyzer shows, in place: the output by section with
// the logcat lines unfolded, the files the app created or changed with the
// marker file's content, and the files the job exported with their download
// links (an exported file, when there is one, downloads). 26a34c7d… is the
// test ELF (arm64); run_2dea407e… is its #4182 evidence run: the marker
// file's content in the files table and the "files written by the run"
// section unfolded under its heading. Logcat is checked on the Android run
// only. The records are an administrator's read: the viewer sees the run view
// without them.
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

const CASES = [
  {
    label: 'android',
    hash: '779efbb89e2bdb3e90cd810911ae3ac70e0bbaebdab125601f4b97f607e888ea',
    run:
      process.env.RUN ??
      'run_cc89ea255abcdcd60a7118ceb7e74efa5c9386b50f209890835525494b743aa5',
    logcat: true,
  },
  {
    label: 'elf',
    hash: '26a34c7d6ddb50418579c7ba12afcf8b465d347e7dd864eb2e8b57658ad5b675',
    run:
      process.env.ELF_RUN ??
      'run_2dea407e540b1b1ff2ef122e605a00090a8aecf1cbb26d16564e6bf6d7fec38d',
    logcat: false,
  },
] as const
const MARKER = 'apiary-test-marker.txt'

const browser = await launch()
check(Boolean(adminStatePath), 'an administrator session is given')
if (!adminStatePath) await done(browser)
const context = await adminSignedIn(browser)
const page = await context.newPage()
for (const { label, hash, run, logcat } of CASES) {
  await page.goto(`${base}/payloads/${hash}/runs?run=${run}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 25_000)
  await requireSession(page, browser)

  const region = page.locator('[data-run-records="linux-sandbox"]')
  await region.waitFor({ timeout: 60_000 }).catch(() => {})
  check(
    (await region.count()) === 1,
    `${label}: the Linux sandbox analyzer shows what the run recorded`,
  )
  const text = await region.innerText().catch(() => '')
  if (logcat) {
    check(/logcat/i.test(text), `${label}: the logcat section is shown`)
    check(
      /\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} /.test(text),
      `${label}: logcat lines are shown unfolded`,
      text.slice(0, 200),
    )
  } else {
    info(`${label}: not an Android run, logcat checks skipped`)
  }
  check(
    text.includes(MARKER),
    `${label}: the marker file is listed among the files`,
  )
  check(
    /APIARY-TEST token=/.test(text),
    `${label}: the marker file's content is previewed`,
  )
  check(
    new RegExp(
      `${MARKER.replace('.', '\\.')} \\(\\d+ bytes\\): APIARY-TEST`,
    ).test(text),
    `${label}: the files-written section shows its lines unfolded`,
  )
  check(/Exported files/.test(text), `${label}: the exported files are listed`)
  const links = region.locator('a[href*="/api/artifact/sandbox/"]')
  const count = await links.count()
  info(`${label}: exported files linked: ${count}`)
  if (count > 0) {
    const href = await links.first().getAttribute('href')
    const response = await page.request.get(
      new URL(href ?? '', base).toString(),
    )
    check(
      response.status() === 200,
      `${label}: an exported file downloads`,
      `${response.status()} ${href}`,
    )
  }
  await page.screenshot({
    path: shot(`run-records-admin-${label}`),
    fullPage: true,
  })
}
await done(browser)
