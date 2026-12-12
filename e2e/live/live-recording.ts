// The live view of a finished run plays its recording, or says why it has
// none (dash#619), as an administrator, against the live dashboard.
//
// run_777437f4… is the #4182 ELF x86_64 proof run (Linux sandbox): the Linux
// runner records no replay yet (APIARY#4568), so the page says so and offers
// no "Load the recording" button that would do nothing. run_6de02473… is a
// finished Windows sandbox run: its recording plays. Opening pages only;
// nothing is written.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… bun e2e/live/live-recording.ts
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

const LINUX =
  process.env.LINUX_RUN ??
  'run_777437f4e1e141daa9e4de3ab3e95474669c2377ad596b877937adc23d524255'
const WINDOWS =
  process.env.WINDOWS_RUN ??
  'run_6de0247332be0f786b33891ba15bfb862ed3dbd95f38fa0fb06045eeabe610e1'

const browser = await launch()
check(Boolean(adminStatePath), 'an administrator session is given')
if (!adminStatePath) await done(browser)
const context = await adminSignedIn(browser)
const page = await context.newPage()
const feeds: number[] = []
page.on('response', (r) => {
  if (r.url().includes('/api/run-artifact/') && r.url().endsWith('/feed'))
    feeds.push(r.status())
})

await page.goto(`${base}/live/${LINUX}/linux-sandbox`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 20_000)
await requireSession(page, browser)
const banner = page.locator('[data-live-recording]')
await banner
  .and(page.locator(':not([data-live-recording="loading"])'))
  .first()
  .waitFor({ timeout: 30_000 })
  .catch(() => {})
const state = await banner.first().getAttribute('data-live-recording')
const text = await banner
  .first()
  .innerText()
  .catch(() => '')
info(`feed answers: ${feeds.join(', ')}`)
check(
  state === 'not_captured' &&
    /Linux sandbox runs do not record a replay/.test(text),
  'linux: the finished run says why it has no recording',
  `${state}: ${text.slice(0, 160)}`,
)
check(
  (await page.getByRole('button', { name: 'Load the recording' }).count()) ===
    0,
  'linux: no "Load the recording" button that would do nothing',
)
await page.screenshot({ path: shot('live-recording-linux'), fullPage: true })

await page.goto(`${base}/live/${WINDOWS}/windows-sandbox`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 20_000)
const video = page.locator('video')
await video
  .first()
  .waitFor({ timeout: 60_000 })
  .catch(() => {})
check(
  (await video.count()) >= 1,
  'windows: the finished run plays its recording',
)
await page.screenshot({ path: shot('live-recording-windows'), fullPage: true })
await done(browser)
