// Payload Workbench, end to end, as an operator: queues one cheap deterministic
// run on a known payload and checks that it completes within a budget, that its
// result shows on the results page and on the payload page, and that no analysis
// run is stuck on the source-health page. A run that stays queued fails here.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… \
//   CANARY_PAYLOAD_SHA256=… bun e2e/live/workbench.ts
//
// Skipped (exit 0, as the other admin-only checks do) when no administrator
// session is named. The payload is named by the environment, never written here.
//
// Pollution: the run is one deterministic analysis of one captured sample, owned
// by the test administrator. Its options carry the UTC day of year, so the check
// creates at most one new run a day; a repeat the same day returns that run
// (reused). Runs are workbench state, not events or attacker statistics, and they
// count toward the run retention cap (MAX_RUNS, 500).
import { existsSync } from 'node:fs'
import {
  base,
  check,
  done,
  info,
  launch,
  readServerFn,
  requireSession,
  settle,
} from './lib'

const adminState = process.env.BETA_ADMIN_STORAGE_STATE?.trim()
if (!adminState) {
  info(
    'workbench: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
if (!existsSync(adminState)) {
  console.log(`SKIP BETA_ADMIN_STORAGE_STATE names no file (${adminState})`)
  process.exit(2)
}
const payload = process.env.CANARY_PAYLOAD_SHA256?.trim() ?? ''
if (!/^[0-9a-f]{64}$/.test(payload)) {
  console.log(
    'SKIP CANARY_PAYLOAD_SHA256 must name a captured payload (64 lower-case hex characters)',
  )
  process.exit(2)
}
const BUDGET_MS = Number(process.env.WORKBENCH_BUDGET_MS ?? 60_000)
const TERMINAL = new Set([
  'completed',
  'partial',
  'failed',
  'timed_out',
  'cancelled',
  'skipped',
])

const browser = await launch()
const context = await browser.newContext({
  storageState: adminState,
  viewport: { width: 1280, height: 900 },
})
const page = await context.newPage()
await page.goto(`${base}/payloads/${payload}`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(page, 20_000)
await requireSession(page, browser)

// The UTC day of year: one new idempotency key a day, within the local timeout bounds (5..300).
const now = new Date()
const dayOfYear = Math.floor(
  (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 0)) / 86_400_000,
)
const args = {
  hash: payload,
  analyzers: ['static'],
  options: {
    static: {
      timeoutSeconds: 60 + (dayOfYear % 200),
      maxQueueAgeSeconds: 3600,
      retryLimit: 0,
    },
  },
}

type RunView = {
  run: {
    id: string
    state: string
    children: Array<{
      analyzerId: string
      state: string
      summary?: string
      reason?: string
    }>
  }
  reused: boolean
}
const started = Date.now()
// The whole decoded answer (readServerFn): callServerFn's fallback keeps only the start of the text.
const call = () =>
  readServerFn(page, 'startAnalysisRun', args).then(
    (value) => ({ ok: true as const, value: value as RunView }),
    (error: Error) => ({ ok: false as const, error: error.message }),
  )
const first = await call()
check(
  first.ok,
  'the run is accepted',
  first.ok
    ? first.value.reused
      ? 'a same-day run returned'
      : 'a new run'
    : first.error.slice(0, 200),
)
if (!first.ok) await done(browser)

// A repeat returns the run this check already made, so following it is a read.
let view = (first as { value: RunView }).value
while (!TERMINAL.has(view.run.state) && Date.now() - started < BUDGET_MS) {
  await new Promise((resolve) => setTimeout(resolve, 3_000))
  const again = await call()
  if (!again.ok) break
  view = again.value
}
const elapsed = Date.now() - started
const step = view.run.children.find((child) => child.analyzerId === 'static')
check(
  view.run.state === 'completed' && step?.state === 'completed',
  'the deterministic run completes',
  `run ${view.run.state}, step ${step?.state ?? 'missing'}${step?.reason ? `, reason: ${step.reason}` : ''}`,
)
check(
  elapsed <= BUDGET_MS,
  `it completes within ${BUDGET_MS / 1000} s`,
  `${elapsed} ms, ${view.reused ? 'a same-day run' : 'a new run'}`,
)

const summary = step?.summary ?? ''
const results = await context.newPage()
await results.goto(`${base}/payload-workbench/results`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(results, 20_000)
const resultsText = await results.evaluate(() => document.body.innerText)
check(
  summary !== '' && resultsText.includes(summary),
  'the result shows on the results page',
  summary || 'no summary',
)

await page.reload({ waitUntil: 'load', timeout: 90_000 })
await settle(page, 20_000)
const payloadText = await page.evaluate(() => document.body.innerText)
check(
  summary !== '' && payloadText.includes(summary),
  'the result shows on the payload page',
  summary || 'no summary',
)

const health = await context.newPage()
await health.goto(`${base}/source-health`, {
  waitUntil: 'load',
  timeout: 90_000,
})
await settle(health, 20_000)
const healthText = await health.evaluate(() => document.body.innerText)
check(
  !healthText.includes('not finishing'),
  'no analysis run is stuck on source health',
)
check(
  !healthText.includes('could not be checked'),
  'source health could read the analysis runs',
)

await done(browser)
