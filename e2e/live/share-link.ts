// Run-report share links, end to end (APIARY #4102, #4107): an administrator
// creates a link for one run, a browser with no session opens it and sees only
// the redacted report, the link is revoked, and the same link then refuses.
//
//   BETA_URL=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/share-link.ts
//
// Needs an administrator session (creating and revoking a link are writes).
// Without one the check says SKIPPED. The created link is revoked by the check
// even when a later step fails.
import { adminSignedIn, anonymous, base, check, done, fail, info, launch, pass, settle, shot } from './lib'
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

await step('the signed-out browser sees the redacted report', async () => {
  if (!link) throw new Error('no link to open')
  const anon = await anonymous(browser)
  const visitor = await anon.newPage()
  await visitor.goto(link, { waitUntil: 'domcontentloaded' })
  await visitor.getByText('Shared analysis report').first().waitFor({ timeout: 20_000 })
  await settle(visitor)
  const body = (await visitor.locator('body').innerText()) ?? ''
  if (/sign in|log in/i.test(body) && !/Shared analysis report/.test(body)) throw new Error('the link asked for a sign-in')
  const dashboardLinks = await visitor.locator('a[href^="/"]').count()
  if (dashboardLinks > 0) throw new Error(`the shared report links into the dashboard (${dashboardLinks} links)`)
  if (/owner/i.test(body)) throw new Error('the shared report names an owner')
  await visitor.screenshot({ path: shot('visitor-shared-report') }).catch(() => undefined)
  await anon.close()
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

await step('the revoked link now refuses', async () => {
  if (!link) throw new Error('no link to open')
  const anon = await anonymous(browser)
  const visitor = await anon.newPage()
  await visitor.goto(link, { waitUntil: 'domcontentloaded' })
  await visitor.getByText('This link has been revoked or is no longer available.').first().waitFor({ timeout: 20_000 })
  await visitor.screenshot({ path: shot('visitor-revoked') }).catch(() => undefined)
  await anon.close()
})

await done(browser)
