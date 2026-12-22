// Run again (apiary-dashboard#683), as an administrator. Read-only unless
// asked: the live workspace of a finished run offers "Run again" and no
// "Restart". PROOF=1 presses it (it queues a real run, so give a benign one)
// and checks that another run opens and that the run view writes out the same
// options for both.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… \
//     AGAIN_RUN=<run> AGAIN_HASH=<sample> AGAIN_ANALYZER=<analyzer> [PROOF=1] \
//     bun e2e/live/run-again.ts
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  shot,
} from './lib'

if (!adminStatePath) {
  info(
    'run-again: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const RUN =
  process.env.AGAIN_RUN ??
  'run_cc89ea255abcdcd60a7118ceb7e74efa5c9386b50f209890835525494b743aa5'
const HASH =
  process.env.AGAIN_HASH ??
  '779efbb89e2bdb3e90cd810911ae3ac70e0bbaebdab125601f4b97f607e888ea'
const ANALYZER = process.env.AGAIN_ANALYZER ?? 'linux-sandbox'

const browser = await launch()
const context = await adminSignedIn(browser)
const page = await context.newPage()
await page.goto(`${base}/live/${RUN}/${ANALYZER}`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await requireSession(page, browser)
const again = page.getByRole('button', { name: 'Run again', exact: true })
await again.waitFor({ timeout: 60_000 }).catch(() => {})
check((await again.count()) === 1, 'the live workspace offers Run again')
check(
  await again.isEnabled().catch(() => false),
  'Run again is on for a finished run',
)
check(
  (await page.getByRole('button', { name: 'Restart', exact: true }).count()) ===
    0,
  'the old Restart is gone',
)
await page.screenshot({ path: shot('run-again'), fullPage: true })

/** What the run view writes out of a run's settings: who may see it, and each
 * analyzer's options and limit. */
const settingsOf = async (run: string) => {
  await page.goto(`${base}/payloads/${HASH}/sandbox?run=${run}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await page
    .getByText(/\d+ s run, /)
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => {})
  const text = await page.getByRole('main').innerText()
  return [
    /Visible to\s*\n+(.*)/.exec(text)?.[1] ?? '',
    ...[...text.matchAll(/\d+ s run, .*? · \d+ s limit/g)].map((m) => m[0]),
  ]
}

if (process.env.PROOF === '1') {
  await again.click()
  await page
    .waitForURL((url) => !url.pathname.includes(RUN), { timeout: 60_000 })
    .catch(() => {})
  const made = /\/live\/(run_[0-9a-f]+)\//.exec(page.url())?.[1] ?? ''
  check(Boolean(made) && made !== RUN, 'another run opens', made)
  await page.screenshot({ path: shot('run-again-new'), fullPage: true })
  if (made) {
    const was = await settingsOf(RUN)
    const is = await settingsOf(made)
    check(was.length > 1, 'the old run writes out its settings')
    check(
      was.join('\n') === is.join('\n'),
      'both runs have the same settings',
      `${was.join(' | ')} / ${is.join(' | ')}`,
    )
  }
}
await done(browser)
