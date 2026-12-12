// Main-thread budgets on the live dashboard (#578): per page, as the viewer,
// on a cold load at the normal profile (no CPU slowdown), the long tasks
// from navigation until the page has settled. Total blocking time (the part
// of each task over 50 ms) and the longest task are held to fixed budgets,
// and a click on a sidebar link half a second after the document arrives
// (before the page's data has) must navigate.
//
// The budgets are docs/baselines/benchmark.json: the #578 targets for every
// page (`target`), and for a page not there yet a ceiling of its own
// (`pages`) that may only come down, like the computation allowlist. A page
// over its budget fails; a page under the target with a ceiling still
// recorded is reported, so the ceiling is removed.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/benchmark.ts
//   RUNS=3 …   the median of three loads per page (default 2)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser } from 'playwright-core'
import {
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  signedIn,
} from './lib'

type Budget = { tbtMs: number; maxTaskMs: number }
const file = join(
  import.meta.dirname,
  '..',
  '..',
  'docs/baselines/benchmark.json',
)
const budgets = JSON.parse(readFileSync(file, 'utf8')) as {
  target: Budget & { clickMs: number }
  pages: Record<string, Partial<Budget>>
  settleMs: number
}
const PAGES = ['/', '/events', '/ips', '/payloads', '/alerts']
const RUNS = Math.max(1, Number(process.env.RUNS ?? 2))

/** Long tasks from navigation on, recorded before any page script runs. */
const OBSERVE = `(() => {
  const tasks = (window.__benchTasks = [])
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) tasks.push([e.startTime, e.duration])
    }).observe({ type: 'longtask', buffered: true })
  } catch {}
})()`

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]

async function load(browser: Browser, path: string) {
  const context = await signedIn(browser)
  await context.addInitScript(OBSERVE)
  const page = await context.newPage()
  await page.goto(base + path, { waitUntil: 'load', timeout: 90_000 })
  await requireSession(page, browser)
  await page
    .waitForLoadState('networkidle', { timeout: 30_000 })
    .catch(() => {})
  await page.waitForTimeout(budgets.settleMs)
  const tasks = await page.evaluate<number[][]>(
    () => (window as unknown as { __benchTasks: number[][] }).__benchTasks,
  )
  await context.close()
  return {
    tbtMs: Math.round(
      tasks.reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0),
    ),
    maxTaskMs: Math.round(Math.max(0, ...tasks.map(([, d]) => d))),
    tasks: tasks.length,
  }
}

/** A sidebar click at DOMContentLoaded + 500 ms, before the data: how long
 * until the address changes (Infinity when it never does). */
async function earlyClick(browser: Browser): Promise<number> {
  const context = await signedIn(browser)
  const page = await context.newPage()
  await page.goto(`${base}/events`, {
    waitUntil: 'domcontentloaded',
    timeout: 90_000,
  })
  await page.waitForTimeout(500)
  const link = page.locator('nav a[href="/alerts"]').first()
  const start = Date.now()
  await link.click({ timeout: 10_000 }).catch(() => {})
  const moved = await page
    .waitForURL((url) => url.pathname === '/alerts', { timeout: 15_000 })
    .then(() => Date.now() - start)
    .catch(() => Number.POSITIVE_INFINITY)
  await context.close()
  return moved
}

const browser = await launch()
info(
  `page        TBT ms  longest ms  tasks   budget (TBT / longest)   ${RUNS} loads, median`,
)
const stale: string[] = []
for (const path of PAGES) {
  const runs = []
  for (let i = 0; i < RUNS; i++) runs.push(await load(browser, path))
  const tbtMs = median(runs.map((r) => r.tbtMs))
  const maxTaskMs = median(runs.map((r) => r.maxTaskMs))
  const own = budgets.pages[path] ?? {}
  const budget = {
    tbtMs: own.tbtMs ?? budgets.target.tbtMs,
    maxTaskMs: own.maxTaskMs ?? budgets.target.maxTaskMs,
  }
  info(
    `${path.padEnd(10)} ${String(tbtMs).padStart(7)} ${String(maxTaskMs).padStart(11)} ${String(median(runs.map((r) => r.tasks))).padStart(6)}   ${budget.tbtMs} / ${budget.maxTaskMs}`,
  )
  check(
    tbtMs <= budget.tbtMs && maxTaskMs <= budget.maxTaskMs,
    `${path}: main thread within budget`,
    `TBT ${tbtMs} ms (budget ${budget.tbtMs}), longest task ${maxTaskMs} ms (budget ${budget.maxTaskMs})`,
  )
  if (
    (own.tbtMs !== undefined && tbtMs <= budgets.target.tbtMs) ||
    (own.maxTaskMs !== undefined && maxTaskMs <= budgets.target.maxTaskMs)
  )
    stale.push(path)
}
if (stale.length > 0)
  info(
    `at the target now, remove their ceilings from docs/baselines/benchmark.json: ${stale.join(', ')}`,
  )
const clickMs = await earlyClick(browser)
check(
  clickMs <= budgets.target.clickMs,
  'a sidebar click before the data arrives navigates',
  Number.isFinite(clickMs)
    ? `${clickMs} ms (budget ${budgets.target.clickMs})`
    : 'the address never changed',
)
await done(browser)
