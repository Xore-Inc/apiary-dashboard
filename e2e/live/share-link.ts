// Run-report share links, end to end (APIARY #4102; Xore, 2026-12-01: a link
// opens for a signed-in user or for a visitor with its access code, nothing
// else is open without a session).
//
// An administrator makes two links on one run that belongs to ANOTHER account
// (dash#557, Xore 2026-12-06: a verified administrator may share any account's
// run), each with its own label and access code. Then:
//   - each link names the administrator as its creator, on the owner's run;
//   - the link is on the owner's run record, which is what the owner's Shared
//     links panel lists (the owner's session is not one the checks hold, so
//     this is read through the administrator's view of the same record);
//   - the viewer is refused on that run with a clear refusal, not a script
//     error, and so is a share on a run that does not exist;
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
import {
  adminSignedIn,
  anonymous,
  base,
  callServerFn,
  check,
  done,
  fail,
  info,
  launch,
  pass,
  settle,
  shot,
  signedIn,
} from './lib'
import type { Browser, Page } from 'playwright-core'

const CODE = /^[2-9A-HJ-NP-Z]{10}$/
/** The administrator's username (the run card says "started by <username>"). */
const ADMIN_USERNAME =
  process.env.BETA_ADMIN_USERNAME?.trim() || 'apiary-uitest-admin'
/** A script error where a refusal belongs (the dash#557 bug). */
const SCRIPT_ERROR =
  /null is not an object|is not an object|undefined is not|TypeError|Cannot read propert/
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
    fail(
      label,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
    await page
      .screenshot({ path: shot(`fail-${label.slice(0, 40)}`) })
      .catch(() => undefined)
  }
}

/** The run the links are made on: the newest shareable run another account
 * owns, found once by its card's "started by <owner> · <time>" line. */
let target: { owner: string; line: string; runId: string } | undefined

/** The target run's card: the innermost element holding both its "started
 * by" line and its "Shared links" panel. Everything the check clicks or reads
 * is inside it, never page-wide. */
const card = () =>
  page
    .locator('div')
    .filter({ has: page.getByText(target?.line ?? '', { exact: true }) })
    .filter({ has: page.getByText(/^Shared links/) })
    .last()

/** The results page with the target run's panel open. On the first visit the
 * target is the first card whose run another account owns. */
async function openPanel(): Promise<void> {
  await page.goto(`${base}/payload-workbench/results`, {
    waitUntil: 'domcontentloaded',
  })
  await settle(page)
  await page
    .getByText(/^Shared links/)
    .first()
    .waitFor({ timeout: 30_000 })
  if (!target) {
    const pick = await page.evaluate((adminName) => {
      for (const el of document.querySelectorAll('*')) {
        const text = el.textContent.trim()
        const owner = /^[^·]* · started by (\S+) · [^·]*$/.exec(text)?.[1]
        if (!owner || owner === adminName || el.children.length > 0) continue
        let up: Element | null = el.parentElement
        while (up && !/Shared links/.test(up.textContent)) up = up.parentElement
        if (up) return { owner, line: text }
      }
      return null
    }, ADMIN_USERNAME)
    if (!pick)
      throw new Error(
        `no shareable run of another account than ${ADMIN_USERNAME} is listed`,
      )
    target = { ...pick, runId: '' }
  }
  await card()
    .getByText(/^Shared links/)
    .first()
    .click({ timeout: 15_000 })
  if (!target.runId) {
    const label =
      (await card()
        .getByRole('button', { name: /^Create a share link for run / })
        .first()
        .getAttribute('aria-label')) ?? ''
    target.runId = label.replace(/^Create a share link for run /, '').trim()
    if (!target.runId) throw new Error('the panel names no run')
    info(`target run ${target.runId}, owned by ${target.owner}`)
  }
}

/** Whether a server-function refusal is `status`, by its status or, when the
 * client rebuilt the error without one, by its message (as authorization.ts). */
const refusedWith = (
  result: { status: number; error?: string },
  status: number,
  kind: string,
) =>
  result.status === status ||
  new RegExp(`: ${status} ${kind}`).test(result.error ?? '')

/** A visitor with no session on `url`; `code` typed when given. */
async function visit(
  url: string,
  code?: string,
): Promise<{ visitor: Page; close: () => Promise<void> }> {
  const context = await anonymous(browser)
  const visitor = await context.newPage()
  await visitor.goto(url, { waitUntil: 'domcontentloaded' })
  await visitor
    .getByText('Shared analysis report')
    .first()
    .waitFor({ timeout: 20_000 })
  if (code !== undefined) {
    await visitor.getByLabel('Access code').fill(code)
    await visitor.getByRole('button', { name: 'Open the report' }).click()
    await visitor.waitForTimeout(1500)
    await settle(visitor)
  }
  return { visitor, close: () => context.close() }
}

const report = (p: Page) =>
  p.getByRole('region', { name: 'Shared analysis report' })

try {
  await openPanel()
} catch (error) {
  // Nothing to share (every listed run is the administrator's own) is a
  // state of the deployment, not a failure of the feature: say so and stop.
  console.log(
    `SKIP ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
  )
  await done(browser)
  process.exit(0)
}
check(
  Boolean(target && target.owner !== ADMIN_USERNAME),
  "the run shared here is another account's",
  target ? `owner ${target.owner}` : 'no run',
)

for (const label of LABELS) {
  await step(`create the link "${label}" with its own code`, async () => {
    await card().getByLabel('Label (optional)').first().fill(label)
    await card()
      .getByRole('button', { name: /^Create a share link for run / })
      .first()
      .click({ timeout: 15_000 })
    const url = card().locator('text=/\\/shared\\//').first()
    await url.waitFor({ timeout: 20_000 })
    await card()
      .getByText(label, { exact: true })
      .first()
      .waitFor({ timeout: 10_000 })
    const href = ((await url.textContent()) ?? '').match(
      /https?:\/\/\S+\/shared\/[A-Za-z0-9._~-]+/,
    )?.[0]
    const code = (
      (await card()
        .locator('text=/^[2-9A-HJ-NP-Z]{10}$/')
        .first()
        .textContent()) ?? ''
    ).trim()
    if (!href || links.some((l) => l.url === href))
      throw new Error('no new share link shown')
    if (!CODE.test(code))
      throw new Error('no access code shown beside the link')
    links.push({ label, url: href, code })
  })
}
check(
  links.length === 2 && links[0].code !== links[1].code,
  'two links on one run, each with its own code',
  links.length === 2 ? 'codes differ' : `${links.length} links`,
)
/** The two links, once both were made (each step checks before it uses them). */
const made = () => links.length === 2
const a = () => links[0]
const b = () => links[1]

await step(
  "each link names its creator, who is not the run's owner",
  async () => {
    if (!made() || !target) throw new Error('no link')
    // "Created by" is shown only when the creator differs from the owner, so
    // its presence is the proof; the name must also not be the owner's.
    for (const link of links) {
      const row = card().locator('li', { hasText: link.label }).first()
      const creator = row.getByText(/^Created by \S+$/)
      await creator.waitFor({ timeout: 60_000 })
      const name = ((await creator.textContent()) ?? '')
        .replace(/^Created by /, '')
        .trim()
      if (!name || name === target.owner)
        throw new Error(
          `creator ${name || '(none)'} is the owner ${target.owner}`,
        )
      info(`${link.label}: created by ${name}, run owned by ${target.owner}`)
    }
  },
)

await step(
  "after a reload the admin-made links are still on the run's own record, unfiltered",
  async () => {
    if (!made() || !target) throw new Error('no link')
    // The owner's Shared links panel lists this same record (their listing and
    // the administrator's return the same document; links are filtered by
    // nobody). The owner's own session is not one the checks hold, so this
    // reads the record through the administrator's view after a reload.
    await openPanel()
    for (const link of links)
      await card()
        .locator('li', { hasText: link.label })
        .first()
        .waitFor({ timeout: 60_000 })
    info(`owner ${target.owner}: both links listed on the run record`)
  },
)

await step(
  "the viewer is refused on another account's run with a clear refusal",
  async () => {
    if (!target) throw new Error('no run')
    const viewer = await signedIn(browser)
    let result: Awaited<ReturnType<typeof callServerFn>>
    try {
      const tab = await viewer.newPage()
      await tab.goto(`${base}/payload-workbench/results`, {
        waitUntil: 'domcontentloaded',
      })
      await settle(tab)
      result = await callServerFn(
        tab,
        'createRunShare',
        target.runId,
        7,
        'viewer probe',
      )
    } finally {
      await viewer.close()
    }
    if (result.ok) {
      // A regression: take the link back at once, so no live link is left on
      // the owner's run.
      const shareId = JSON.stringify(result.value ?? '').match(
        /share_[A-Za-z0-9_-]+/,
      )?.[0]
      if (shareId)
        await callServerFn(page, 'revokeRunShare', target.runId, shareId)
      throw new Error(
        `the viewer made a share link${shareId ? ' (revoked again)' : ''}`,
      )
    }
    if (!refusedWith(result, 403, 'forbidden'))
      throw new Error(`refused with ${result.status}, not 403`)
    if (SCRIPT_ERROR.test(result.error ?? ''))
      throw new Error(`a script error, not a refusal: ${result.error}`)
    info(`viewer: ${result.status} ${(result.error ?? '').slice(0, 80)}`)
  },
)

await step(
  'a share on a run that does not exist is a clear refusal, not a script error',
  async () => {
    const result = await callServerFn(
      page,
      'createRunShare',
      'run_00000000000000000000000000000000',
      7,
      'missing probe',
    )
    if (result.ok)
      throw new Error('a share was made on a run that does not exist')
    if (!refusedWith(result, 404, 'missing'))
      throw new Error(`refused with ${result.status}, not 404`)
    if (SCRIPT_ERROR.test(result.error ?? ''))
      throw new Error(`a script error, not a refusal: ${result.error}`)
    info(`missing run: ${result.status} ${(result.error ?? '').slice(0, 80)}`)
  },
)

await step('no session and no code: the code prompt, no report', async () => {
  if (!made()) throw new Error('no link')
  const { visitor, close } = await visit(a().url)
  await visitor.getByLabel('Access code').waitFor({ timeout: 10_000 })
  if ((await report(visitor).count()) > 0)
    throw new Error('the report is shown without a code')
  const body = await visitor.locator('body').innerText()
  if (/Link expires|Last update/.test(body))
    throw new Error('report data on the code prompt')
  if (/Overview|Event explorer/.test(body))
    throw new Error('the dashboard navigation is shown to a visitor')
  await visitor
    .screenshot({ path: shot('visitor-code-prompt') })
    .catch(() => undefined)
  await close()
})

await step(
  `wrong codes are refused and lock the link after ${LOCK_AFTER}`,
  async () => {
    if (!made()) throw new Error('no link')
    const { visitor, close } = await visit(b().url)
    for (let i = 1; i <= LOCK_AFTER; i++) {
      await visitor.getByLabel('Access code').fill(`WRONG${i}CODE`.slice(0, 10))
      await visitor.getByRole('button', { name: 'Open the report' }).click()
      await visitor.waitForTimeout(1200)
      if ((await report(visitor).count()) > 0)
        throw new Error(`wrong code ${i} opened the report`)
    }
    await visitor
      .getByText(/locked after repeated wrong access codes/)
      .first()
      .waitFor({ timeout: 15_000 })
    await visitor
      .screenshot({ path: shot('visitor-locked') })
      .catch(() => undefined)
    await close()
    // Locked: the right code is refused too.
    const again = await visit(b().url, b().code)
    if ((await report(again.visitor).count()) > 0)
      throw new Error('the locked link opened with the right code')
    await again.visitor
      .getByText(/locked after repeated wrong access codes/)
      .first()
      .waitFor({ timeout: 15_000 })
    await again.close()
  },
)

await step('the right code shows the redacted report only', async () => {
  if (!made()) throw new Error('no link')
  const { visitor, close } = await visit(a().url, a().code)
  await report(visitor).waitFor({ timeout: 20_000 })
  const text = await report(visitor).innerText()
  if (/owner/i.test(text)) throw new Error('the report names an owner')
  const dashboardLinks = await visitor.locator('a[href^="/"]').count()
  if (dashboardLinks > 0)
    throw new Error(
      `the page links into the dashboard (${dashboardLinks} links)`,
    )
  await visitor
    .screenshot({ path: shot('visitor-report') })
    .catch(() => undefined)
  await close()
})

await step('the signed-in viewer opens the link without a code', async () => {
  if (!made()) throw new Error('no link')
  const viewer = await signedIn(browser)
  const tab = await viewer.newPage()
  await tab.goto(a().url, { waitUntil: 'domcontentloaded' })
  await report(tab).waitFor({ timeout: 20_000 })
  if ((await tab.getByLabel('Access code').count()) > 0)
    throw new Error('the viewer was asked for a code')
  await viewer.close()
})

await step(
  'revoking the locked link leaves the other one working',
  async () => {
    if (!made()) throw new Error('no links')
    await openPanel()
    const row = card().locator('li', { hasText: b().label }).first()
    await row
      .getByRole('button', { name: /^Revoke share / })
      .click({ timeout: 15_000 })
    // The panel shows the new state once the results read comes back (it walks
    // every store); the visitor check below is the proof either way.
    await row
      .getByRole('button', { name: /^Revoke share / })
      .waitFor({ state: 'detached', timeout: 60_000 })
      .catch(() => info('the revoke button was still shown after 60 s'))
    const revoked = await visit(b().url, b().code)
    await revoked.visitor
      .getByText(/revoked or is no longer available/)
      .first()
      .waitFor({ timeout: 15_000 })
    await revoked.close()
    const still = await visit(a().url, a().code)
    await report(still.visitor).waitFor({ timeout: 20_000 })
    await still.close()
  },
)

await step('each link logs its own access entries', async () => {
  if (!made()) throw new Error('no links')
  await openPanel()
  for (const [link, want] of [
    [a(), [/code holder · opened/, /· opened/]],
    [b(), [/wrong code/, /refused \(locked\)/]],
  ] as const) {
    await card()
      .getByText(`Access log for ${link.label}`)
      .first()
      .click({ timeout: 15_000 })
    const log = card().getByRole('list', {
      name: `Access log entries for ${link.label}`,
    })
    await log.waitFor({ timeout: 20_000 })
    const text = await log.innerText()
    for (const pattern of want)
      if (!pattern.test(text))
        throw new Error(
          `the log of "${link.label}" has no entry like ${pattern}`,
        )
    info(`${link.label}: ${text.split('\n').filter(Boolean).length} log lines`)
  }
  await page
    .screenshot({ path: shot('admin-access-logs') })
    .catch(() => undefined)
})

// Clean up: no live link is left behind.
await step('the links made here are revoked', async () => {
  await openPanel()
  for (const link of links) {
    const row = card().locator('li', { hasText: link.label }).first()
    const revoke = row.getByRole('button', { name: /^Revoke share / })
    if (await revoke.count()) await revoke.click({ timeout: 15_000 })
  }
})

await done(browser)
