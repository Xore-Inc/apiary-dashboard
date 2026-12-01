// Run-report share links, end to end (APIARY #4102; Xore, 2026-12-01: a link
// opens for a signed-in user or for a visitor with its access code, nothing
// else is open without a session).
//
// An administrator makes two links on one run, each with its own label and
// access code. Then:
//   - a visitor with no session and no code sees the code prompt and no report;
//   - wrong codes are refused, and the link locks after five (the right code is
//     then refused too);
//   - the right code shows the redacted report only (no owner, no dashboard
//     links, no navigation);
//   - the signed-in viewer opens the link without a code;
//   - revoking the locked link leaves the other one working;
//   - each link's access log shows its own entries.
// Both links are revoked at the end, even when a step fails.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/share-link.ts
//
// Needs both sessions (creating and revoking links are writes); without the
// administrator's the check says SKIPPED.
import { adminSignedIn, anonymous, base, check, done, fail, info, launch, pass, settle, shot, signedIn } from './lib'
import type { Browser, Page } from 'playwright-core'

const CODE = /^[2-9A-HJ-NP-Z]{10}$/
const LOCK_AFTER = 5
const stamp = new Date().toISOString().slice(11, 19)
const LABELS = [`live check A ${stamp}`, `live check B ${stamp}`] as const

const browser: Browser = await launch()
const admin = await adminSignedIn(browser)
const page: Page = await admin.newPage()
const links: Array<{ label: string; url: string; code: string }> = []

async function step(label: string, run: () => Promise<void>): Promise<void> {
  try {
    await run()
    pass(label)
  } catch (error) {
    fail(label, error instanceof Error ? error.message.split('\n')[0] : String(error))
    await page.screenshot({ path: shot(`fail-${label.slice(0, 40)}`) }).catch(() => undefined)
  }
}

/** The results page with the first shareable run's panel open. */
async function openPanel(): Promise<void> {
  await page.goto(`${base}/payload-workbench/results`, { waitUntil: 'domcontentloaded' })
  await settle(page)
  await page.getByText(/^Shared links/).first().click({ timeout: 15_000 })
}

/** A visitor with no session on `url`; `code` typed when given. */
async function visit(url: string, code?: string): Promise<{ visitor: Page; close: () => Promise<void> }> {
  const context = await anonymous(browser)
  const visitor = await context.newPage()
  await visitor.goto(url, { waitUntil: 'domcontentloaded' })
  await visitor.getByText('Shared analysis report').first().waitFor({ timeout: 20_000 })
  if (code !== undefined) {
    await visitor.getByLabel('Access code').fill(code)
    await visitor.getByRole('button', { name: 'Open the report' }).click()
    await visitor.waitForTimeout(1500)
    await settle(visitor)
  }
  return { visitor, close: () => context.close() }
}

const report = (p: Page) => p.getByRole('region', { name: 'Shared analysis report' })

await openPanel()

for (const label of LABELS) {
  await step(`create the link "${label}" with its own code`, async () => {
    await page.getByLabel('Label (optional)').first().fill(label)
    await page.getByRole('button', { name: /^Create a share link for run / }).first().click({ timeout: 15_000 })
    const url = page.locator('text=/\\/shared\\//').first()
    await url.waitFor({ timeout: 20_000 })
    await page.getByText(label, { exact: true }).first().waitFor({ timeout: 10_000 })
    const href = ((await url.textContent()) ?? '').match(/https?:\/\/\S+\/shared\/[A-Za-z0-9._~-]+/)?.[0]
    const code = ((await page.locator('text=/^[2-9A-HJ-NP-Z]{10}$/').first().textContent()) ?? '').trim()
    if (!href || links.some((l) => l.url === href)) throw new Error('no new share link shown')
    if (!CODE.test(code)) throw new Error('no access code shown beside the link')
    links.push({ label, url: href, code })
  })
}
check(links.length === 2 && links[0].code !== links[1].code, 'two links on one run, each with its own code', links.length === 2 ? 'codes differ' : `${links.length} links`)
/** The two links, once both were made (each step checks before it uses them). */
const made = () => links.length === 2
const a = () => links[0]
const b = () => links[1]

await step('no session and no code: the code prompt, no report', async () => {
  if (!made()) throw new Error('no link')
  const { visitor, close } = await visit(a().url)
  await visitor.getByLabel('Access code').waitFor({ timeout: 10_000 })
  if ((await report(visitor).count()) > 0) throw new Error('the report is shown without a code')
  const body = await visitor.locator('body').innerText()
  if (/Link expires|Last update/.test(body)) throw new Error('report data on the code prompt')
  if (/Overview|Event explorer/.test(body)) throw new Error('the dashboard navigation is shown to a visitor')
  await visitor.screenshot({ path: shot('visitor-code-prompt') }).catch(() => undefined)
  await close()
})

await step(`wrong codes are refused and lock the link after ${LOCK_AFTER}`, async () => {
  if (!made()) throw new Error('no link')
  const { visitor, close } = await visit(b().url)
  for (let i = 1; i <= LOCK_AFTER; i++) {
    await visitor.getByLabel('Access code').fill(`WRONG${i}CODE`.slice(0, 10))
    await visitor.getByRole('button', { name: 'Open the report' }).click()
    await visitor.waitForTimeout(1200)
    if ((await report(visitor).count()) > 0) throw new Error(`wrong code ${i} opened the report`)
  }
  await visitor.getByText(/locked after repeated wrong access codes/).first().waitFor({ timeout: 15_000 })
  await visitor.screenshot({ path: shot('visitor-locked') }).catch(() => undefined)
  await close()
  // Locked: the right code is refused too.
  const again = await visit(b().url, b().code)
  if ((await report(again.visitor).count()) > 0) throw new Error('the locked link opened with the right code')
  await again.visitor.getByText(/locked after repeated wrong access codes/).first().waitFor({ timeout: 15_000 })
  await again.close()
})

await step('the right code shows the redacted report only', async () => {
  if (!made()) throw new Error('no link')
  const { visitor, close } = await visit(a().url, a().code)
  await report(visitor).waitFor({ timeout: 20_000 })
  const text = await report(visitor).innerText()
  if (/owner/i.test(text)) throw new Error('the report names an owner')
  const dashboardLinks = await visitor.locator('a[href^="/"]').count()
  if (dashboardLinks > 0) throw new Error(`the page links into the dashboard (${dashboardLinks} links)`)
  await visitor.screenshot({ path: shot('visitor-report') }).catch(() => undefined)
  await close()
})

await step('the signed-in viewer opens the link without a code', async () => {
  if (!made()) throw new Error('no link')
  const viewer = await signedIn(browser)
  const tab = await viewer.newPage()
  await tab.goto(a().url, { waitUntil: 'domcontentloaded' })
  await report(tab).waitFor({ timeout: 20_000 })
  if ((await tab.getByLabel('Access code').count()) > 0) throw new Error('the viewer was asked for a code')
  await viewer.close()
})

await step('revoking the locked link leaves the other one working', async () => {
  if (!made()) throw new Error('no links')
  await openPanel()
  const row = page.locator('li', { hasText: b().label }).first()
  await row.getByRole('button', { name: /^Revoke share / }).click({ timeout: 15_000 })
  // The panel shows the new state once the results read comes back (it walks
  // every store); the visitor check below is the proof either way.
  await row.getByRole('button', { name: /^Revoke share / }).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => info('the revoke button was still shown after 60 s'))
  const revoked = await visit(b().url, b().code)
  await revoked.visitor.getByText(/revoked or is no longer available/).first().waitFor({ timeout: 15_000 })
  await revoked.close()
  const still = await visit(a().url, a().code)
  await report(still.visitor).waitFor({ timeout: 20_000 })
  await still.close()
})

await step('each link logs its own access entries', async () => {
  if (!made()) throw new Error('no links')
  await openPanel()
  for (const [link, want] of [
    [a(), [/code holder · opened/, /· opened/]],
    [b(), [/wrong code/, /refused \(locked\)/]],
  ] as const) {
    await page.getByText(`Access log for ${link.label}`).first().click({ timeout: 15_000 })
    const log = page.getByRole('list', { name: `Access log entries for ${link.label}` })
    await log.waitFor({ timeout: 20_000 })
    const text = await log.innerText()
    for (const pattern of want) if (!pattern.test(text)) throw new Error(`the log of "${link.label}" has no entry like ${pattern}`)
    info(`${link.label}: ${text.split('\n').filter(Boolean).length} log lines`)
  }
  await page.screenshot({ path: shot('admin-access-logs') }).catch(() => undefined)
})

// Clean up: no live link is left behind.
await step('the links made here are revoked', async () => {
  await openPanel()
  for (const link of links) {
    const row = page.locator('li', { hasText: link.label }).first()
    const revoke = row.getByRole('button', { name: /^Revoke share / })
    if (await revoke.count()) await revoke.click({ timeout: 15_000 })
  }
})

await done(browser)
