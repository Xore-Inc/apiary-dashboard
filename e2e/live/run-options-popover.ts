// The run-options popover of run reports shows the network mode the run used (APIARY #4102, phase 3).
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… REPORTS="linux:<job>:isolated,cape:<sha>:mitm" bun e2e/live/run-options-popover.ts
//
// For each `kind:id:mode` the report opens, the Run options popover is opened and must name the
// network mode (the mode's label), and a screenshot is kept. Read-only, as a viewer.
import {
  base,
  check,
  done,
  fail,
  launch,
  pass,
  settle,
  shot,
  signedIn,
} from './lib'
import type { Page } from 'playwright-core'

const labels: Record<string, RegExp> = {
  isolated: /Isolated/,
  fakenet: /Simulated internet/,
  mitm: /Intercepted traffic/,
  tor: /Tor/,
  guarded: /Guarded internet/,
}
const reports = (process.env.REPORTS ?? '')
  .split(',')
  .map((entry) => entry.trim().split(':'))
  .filter((parts) => parts.length === 3)

const browser = await launch()
const context = await signedIn(browser)
const page: Page = await context.newPage()
for (const [kind, id, mode] of reports) {
  const label = `${kind} ${mode}`
  try {
    await page.goto(
      `${base}/reports/${kind === 'cape' ? 'cape' : 'sandbox'}/${id}`,
      { waitUntil: 'domcontentloaded' },
    )
    await page
      .getByRole('button', { name: 'Run options' })
      .first()
      .waitFor({ timeout: 60_000 })
    await settle(page)
    await page.getByRole('button', { name: 'Run options' }).first().click()
    const popover = page
      .locator('[role="dialog"], [popover]')
      .filter({ hasText: 'Network mode' })
      .first()
    await popover.waitFor({ timeout: 15_000 })
    const text = await popover.innerText()
    check(
      labels[mode].test(text),
      `${label}: the options popover names the network mode`,
      text
        .replace(/\s+/g, ' ')
        .match(/Network mode[^A-Z]*[A-Z][^.]{0,60}/)?.[0] ?? '',
    )
    await page.screenshot({ path: shot(`popover-${kind}-${mode}`) })
    pass(label)
  } catch (error) {
    fail(
      label,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
    await page
      .screenshot({ path: shot(`fail-popover-${kind}-${mode}`) })
      .catch(() => undefined)
  }
}
await done(browser)
