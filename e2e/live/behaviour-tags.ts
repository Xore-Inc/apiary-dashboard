// Behaviour tags and key findings come from the detonated sample's own process
// tree only (APIARY#4400), against the live dashboard, on finished Windows runs:
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//     BENIGN_RUNS=<run id>,<run id> BAD_RUN=<run id> bun e2e/live/behaviour-tags.ts
//
// BENIGN_RUNS: benign runs (the dashboard's own sign-in page as a URL run, a
// benign test installer as an EXE run). Their workspace (the recorded replay,
// "Show all") shows no "persistence" and no "network tools", neither as a tag
// nor among the key findings, although the full-capture Sysmon log of every run
// holds Windows' own Run keys, tasks and URLs, and the sandbox's own export.
// BAD_RUN: the Run-key reboot-proof sample (APIARY#4370): "persistence" is
// there, once as a tag (with its icon) and once as a key finding.
// For every run: the Processes tab's "Only important" hides the processes
// marked "Windows background" and "sandbox tooling" and keeps the sample's;
// switched off, they are all listed again.
import { adminSignedIn, base, check, done, fail, info, launch, shot } from './lib'
import type { Page } from 'playwright-core'

const benign = (process.env.BENIGN_RUNS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const bad = process.env.BAD_RUN?.trim() ?? ''
const route = process.env.ROUTE?.trim() || 'windows-sandbox'
if (!benign.length && !bad) {
  console.log('SKIP set BENIGN_RUNS and/or BAD_RUN (finished Windows runs)')
  process.exit(2)
}

const browser = await launch()
const context = await adminSignedIn(browser, { viewport: { width: 1600, height: 1000 } })
const page: Page = await context.newPage()

async function open(run: string): Promise<boolean> {
  await page.goto(`${base}/live/${encodeURIComponent(run)}/${route}`, { waitUntil: 'domcontentloaded' })
  if (new URL(page.url()).pathname.startsWith('/auth/')) {
    console.log('STOP the session was not accepted; refresh BETA_ADMIN_STORAGE_STATE')
    await browser.close()
    process.exit(3)
  }
  try {
    await page.getByText(/Key findings|Nothing notable observed/).first().waitFor({ timeout: 60_000 })
  } catch {
    fail(`${run}: workspace`, 'the threat banner never rendered')
    return false
  }
  const showAll = page.getByRole('button', { name: /^Show all$/ }).first()
  if (await showAll.count()) await showAll.click().catch(() => undefined)
  await page.waitForTimeout(4000)
  return true
}

/** How often a word stands alone as a tag or a key-finding line. */
const exact = (word: string) => page.getByText(word, { exact: true }).count()

async function onlyImportant(run: string) {
  const tab = page.getByRole('tab', { name: /^Processes/ }).first()
  if (await tab.count()) await tab.click().catch(() => undefined)
  const toggle = page.getByRole('switch', { name: /^Only important/ }).first()
  if (!(await toggle.count())) {
    fail(`${run}: Only important`, 'no switch in the Processes tab')
    return
  }
  const background = page.getByText('Windows background', { exact: true })
  const tooling = page.getByText('sandbox tooling', { exact: true })
  const sample = page.getByText('sample', { exact: true })
  const before = { background: await background.count(), tooling: await tooling.count(), sample: await sample.count() }
  await toggle.click()
  await page.waitForTimeout(800)
  const on = { background: await background.count(), tooling: await tooling.count(), sample: await sample.count() }
  await page.screenshot({ path: shot(`${run}-only-important`) })
  check(on.background === 0 && on.tooling === 0, `${run}: Only important hides Windows background and sandbox tooling`, `${JSON.stringify(before)} -> ${JSON.stringify(on)}`)
  check(on.sample === before.sample, `${run}: Only important keeps the sample's processes`, `${before.sample} -> ${on.sample}`)
  await toggle.click()
  await page.waitForTimeout(800)
  const off = { background: await background.count(), tooling: await tooling.count() }
  check(off.background === before.background && off.tooling === before.tooling, `${run}: switched off, every process is listed again`, JSON.stringify(off))
}

for (const run of benign) {
  if (!(await open(run))) continue
  await page.screenshot({ path: shot(`${run}-benign`) })
  const persistence = await exact('persistence')
  const network = await exact('network tools')
  check(persistence === 0, `${run}: benign run has no persistence tag or finding`, `${persistence} found`)
  check(network === 0, `${run}: benign run has no network-tools tag or finding`, `${network} found`)
  await onlyImportant(run)
}

if (bad) {
  if (await open(bad)) {
    await page.screenshot({ path: shot(`${bad}-run-key`) })
    const persistence = await exact('persistence')
    // One tag (the icon's entry merged with the observed tag) and one key-finding line.
    check(persistence === 2, `${bad}: the Run-key sample shows persistence once as a tag and once as a finding`, `${persistence} found`)
    await onlyImportant(bad)
  }
}
info(`screenshots in ${shot('x').replace(/x\.png$/, '')}`)
await done(browser)
