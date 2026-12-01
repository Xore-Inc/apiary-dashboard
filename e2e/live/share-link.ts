// Run-report share links, end to end (APIARY #4102, #4107): an administrator
// creates a link for one run; a visitor with no session is sent to sign in and
// sees nothing (Xore, 2026-12-01: no access to anything without a session); the
// viewer, who cannot see the administrator's run otherwise, opens the link and
// sees only the redacted report; the link is revoked, and the same link then
// refuses the viewer too.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/share-link.ts
//
// Needs an administrator session (creating and revoking a link are writes).
// Without one the check says SKIPPED. The created link is revoked by the check
// even when a later step fails.
import { adminSignedIn, anonymous, base, check, done, fail, info, launch, origin, pass, settle, shot, signedIn } from './lib'
import type { Page } from 'playwright-core'

const browser = await launch()
const admin = await adminSignedIn(browser)
const page: Page = await admin.newPage()

let link = ''
let revokeLabel = ''

async function step(label: string, run: () => Promise<void>): Promise<void> {
  try {
    await run()
    pass(label)
  } catch (error) {
    fail(label, error instanceof Error ? error.message.split('\n')[0] : String(error))
    await page.screenshot({ path: shot(`fail-${label}`) }).catch(() => undefined)
  }
}

await page.goto(`${base}/payload-workbench/results`, { waitUntil: 'domcontentloaded' })
await settle(page)

await step('open the share panel of a run', async () => {
  await page.getByText('Share this report').first().click({ timeout: 15_000 })
})

await step('create a share link for the run', async () => {
  const create = page.getByRole('button', { name: /^Create a share link for run / }).first()
  await create.click({ timeout: 15_000 })
  const code = page.locator('text=/\\/shared\\//').first()
  await code.waitFor({ timeout: 20_000 })
  const text = (await code.textContent()) ?? ''
  const match = text.match(/https?:\/\/\S+\/shared\/[A-Za-z0-9._~-]+/)
  if (!match) throw new Error('no share link shown')
  link = match[0]
  check(new URL(link).origin === new URL(base).origin, 'the link points at the dashboard', new URL(link).origin)
  info(`link token length ${new URL(link).pathname.split('/').pop()?.length ?? 0}`)
  await page.screenshot({ path: shot('admin-link-created') }).catch(() => undefined)
})

await step('a visitor with no session is sent to sign in and given nothing', async () => {
  if (!link) throw new Error('no link to open')
  const anon = await anonymous(browser)
  // Not followed: the redirect is the answer, and following it would start a
  // sign-in at the identity provider.
  const r = await anon.request.get(link, { maxRedirects: 0 })
  const location = r.headers()['location'] ?? ''
  const target = location ? new URL(location, base) : undefined
  if (r.status() !== 307 || target?.origin !== origin || target.pathname !== '/auth/login') throw new Error(`${r.status()} → ${location || '-'} (want 307 to /auth/login)`)
  const body = await r.text()
  if (/Shared analysis report|Link expires/.test(body)) throw new Error('the redirect carries the report')
  await anon.close()
})

await step('the signed-in viewer sees only the redacted report', async () => {
  if (!link) throw new Error('no link to open')
  const viewer = await signedIn(browser)
  const visitor = await viewer.newPage()
  await visitor.goto(link, { waitUntil: 'domcontentloaded' })
  await visitor.getByText('Shared analysis report').first().waitFor({ timeout: 20_000 })
  await settle(visitor)
  const report = visitor.getByRole('region', { name: 'Shared analysis report' })
  const body = await report.innerText()
  const dashboardLinks = await report.locator('a[href^="/"]').count()
  if (dashboardLinks > 0) throw new Error(`the shared report links into the dashboard (${dashboardLinks} links)`)
  if (/owner/i.test(body)) throw new Error('the shared report names an owner')
  await visitor.screenshot({ path: shot('viewer-shared-report') }).catch(() => undefined)
  await viewer.close()
})

await step('revoke the link', async () => {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await settle(page)
  await page.getByText('Share this report').first().click({ timeout: 15_000 })
  const revoke = page.getByRole('button', { name: /^Revoke share / }).first()
  revokeLabel = (await revoke.getAttribute('aria-label')) ?? ''
  await revoke.click({ timeout: 15_000 })
  await page.getByRole('button', { name: /^Revoke share / }).first().waitFor({ state: 'detached', timeout: 20_000 }).catch(() => undefined)
  info(`revoked: ${revokeLabel}`)
})

await step('the revoked link now refuses the signed-in viewer', async () => {
  if (!link) throw new Error('no link to open')
  const viewer = await signedIn(browser)
  const visitor = await viewer.newPage()
  await visitor.goto(link, { waitUntil: 'domcontentloaded' })
  await visitor.getByText('This link has been revoked or is no longer available.').first().waitFor({ timeout: 20_000 })
  await visitor.screenshot({ path: shot('viewer-revoked') }).catch(() => undefined)
  await viewer.close()
})

await done(browser)
