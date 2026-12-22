// The payload page's Static tab and its analysis runs (dash#596).
//
// 4293c1d8… is the reported sample: a UPX-packed Linux ELF with one completed
// Workbench run. Its Static tab renders the whole static analysis in place,
// one region per source (file and hashes, packing, rules, YARA, indicators,
// strings, FLOSS, capa, structure, embedded artifacts, crypto, Ghidra, AI
// triage), with no pointer elsewhere; the strings page is in the URL.
// 12013662… has a Ghidra / Static tools record, so its capa region shows
// capa's result or capa's own reason for having none.
// The overview's "Analysis results" opens the payload's own runs, with the
// newest completed run selected and in the URL (the administrator sees it;
// the run is the administrator's, so the viewer gets the empty state that
// names the scope). 3dc0afbd… has no runs at all: the empty state. The
// Sandbox tab of 12013662… (many sandbox runs) defaults to its runs, the
// selected one in the URL, and switching runs from the drop-down (#580).
//
// Run as the viewer, and as the administrator when BETA_ADMIN_STORAGE_STATE
// is set. Nothing is written.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [BETA_ADMIN_STORAGE_STATE=…] bun e2e/live/payload-static.ts
import {
  ERROR_TITLES,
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
  signedIn,
} from './lib'

const REPORTED =
  '4293c1d8574dc87c58360d6bac3daa182f64f7785c9d41da5e0741d2b1817fc7'
const GHIDRA =
  '12013662c71da69de977c04cd7021f13a70cf7bed4ca6c82acbc100464d4b0ef'
const NO_RUNS =
  '3dc0afbd925f8db8098bdf4fbaaefee76416d8aeb1427606fde314cfbff58c93'
const REGIONS = [
  'file',
  'preview',
  'risk',
  'rules',
  'yara',
  'indicators',
  'strings',
  'floss',
  'capa',
  'structure',
  'embedded',
  'crypto',
  'ghidra',
  'triage',
]
// What the tab showed before: the legacy document's empty panels.
const OLD_PANELS = ['Extracted strings', 'Decoded candidates']

const browser = await launch()
const roles: Array<{
  role: 'viewer' | 'admin'
  context: Awaited<ReturnType<typeof signedIn>>
}> = [{ role: 'viewer', context: await signedIn(browser) }]
if (adminStatePath)
  roles.push({ role: 'admin', context: await adminSignedIn(browser) })
else
  info(
    'payload-static: admin pass SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE)',
  )

for (const { role, context } of roles) {
  const page = await context.newPage()
  const open = async (path: string) => {
    await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
    await settle(page, 25_000)
    await requireSession(page, browser)
    return page.evaluate(() => document.body.innerText)
  }
  const regionText = (id: string) =>
    page
      .locator(`[data-region="${id}"]`)
      .innerText({ timeout: 30_000 })
      .catch(() => '')

  // The reported sample's Static tab.
  let text = await open(`/payloads/${REPORTED}/static?section=bytes`)
  const bad = ERROR_TITLES.find((title) => text.includes(title))
  check(!bad, `${role}: the reported payload's Static tab renders`, bad ?? '')
  const file = await regionText('file')
  check(
    /SHA-1/.test(file) && /MD5/.test(file) && file.includes(REPORTED),
    `${role}: file region carries SHA-256, SHA-1 and MD5`,
  )
  // Every region is in exactly one of the tab's sections (#450); an empty one
  // is a line that names what was looked for.
  const seen: string[] = []
  for (const section of ['', '?section=bytes', '?section=strings']) {
    text += await open(`/payloads/${REPORTED}/static${section}`)
    seen.push(
      ...(await page
        .locator('[data-region]')
        .evaluateAll((all) => all.map((el) => el.dataset.region ?? ''))),
    )
  }
  check(
    [...seen].sort().join() === [...REGIONS].sort().join(),
    `${role}: Static shows every region once`,
    seen.join(' '),
  )
  check(
    !OLD_PANELS.some((panel) => text.includes(panel)),
    `${role}: no legacy empty panels`,
  )
  await open(`/payloads/${REPORTED}/static`)
  check(
    (await regionText('risk')).includes('ELF_Packed_UPX'),
    `${role}: packing names the UPX signature`,
  )
  check(
    (await regionText('yara')).includes('ELF_Packed_UPX'),
    `${role}: YARA lists the matched rule`,
  )
  await open(`/payloads/${REPORTED}/static?section=strings`)
  const strings = await regionText('strings')
  check(
    /1–100 of [\d,]+ strings/.test(strings),
    `${role}: strings show their first page`,
    strings.slice(0, 120),
  )
  await page.screenshot({
    path: shot(`${role}-reported-static`),
    fullPage: true,
  })
  // The next strings page is in the URL.
  text = await open(`/payloads/${REPORTED}/static?strings_page=2`)
  check(
    /101–200 of [\d,]+ strings/.test(await regionText('strings')),
    `${role}: ?strings_page=2 shows the second page`,
  )

  // A sample with a Ghidra / Static tools record shows its capa result:
  // the capabilities, or the tool's own reason it has none (12013662… is
  // an ARM ELF, which capa declines), never "no Static tools record".
  await open(`/payloads/${GHIDRA}/static`)
  const capa = await regionText('capa')
  check(
    /Capabilities \(|capa (does not cover|failed on) this sample/.test(capa) &&
      !capa.includes('No Static tools'),
    `${role}: capa shows its result or its reason for a statically analysed sample`,
  )

  // The overview's "Analysis results" opens the payload's own runs.
  await open(`/payloads/${REPORTED}`)
  // The top bar also links "Analysis results" (the results page): pick the
  // overview's own link to this payload's runs.
  const link = page
    .getByRole('link', { name: 'Analysis results' })
    .and(page.locator(`a[href$="/payloads/${REPORTED}/runs"]`))
  if ((await link.count()) > 0) {
    await link.first().click()
    await page.waitForURL(/\/runs/, { timeout: 30_000 })
    await settle(page, 25_000)
    const url = new URL(page.url())
    check(
      url.pathname === `/payloads/${REPORTED}/runs`,
      `${role}: "Analysis results" opens the payload's runs`,
      url.pathname,
    )
    text = await page.evaluate(() => document.body.innerText)
    if (role === 'admin') {
      await page.waitForURL(/[?&]run=/, { timeout: 30_000 }).catch(() => {})
      check(
        /^run_[0-9a-f]+$/.test(
          new URL(page.url()).searchParams.get('run') ?? '',
        ),
        `${role}: the selected run is in the URL`,
        page.url(),
      )
      // The run region loads under its own skeleton after the shell.
      await page
        .getByRole('heading', { name: /^Run of / })
        .waitFor({ timeout: 30_000 })
        .catch(() => {})
      text = await page.evaluate(() => document.body.innerText)
      check(
        (await page.getByLabel('Run').count()) > 0 &&
          text.includes('Deterministic local analysis'),
        `${role}: the run drop-down and the newest run's analyzers show`,
      )
    } else {
      await page
        .getByText('You have no analysis runs on this payload')
        .first()
        .waitFor({ timeout: 30_000 })
        .catch(() => {})
      text = await page.evaluate(() => document.body.innerText)
      check(
        text.includes('You have no analysis runs on this payload'),
        `${role}: another account's run is not shown; the empty state names the scope`,
      )
    }
    await page.screenshot({
      path: shot(`${role}-reported-runs`),
      fullPage: true,
    })
  } else check(false, `${role}: the overview offers "Analysis results"`)

  // The Sandbox tab defaults to the payload's sandbox runs (#580): the
  // newest completed one selected and in the URL; another run from the
  // drop-down loads that run (administrator: the runs are theirs).
  if (role === 'admin') {
    await open(`/payloads/${GHIDRA}/sandbox`)
    await page.waitForURL(/[?&]run=/, { timeout: 30_000 }).catch(() => {})
    const first = new URL(page.url()).searchParams.get('run') ?? ''
    check(
      /^run_[0-9a-f]+$/.test(first),
      `${role}: Sandbox tab selects a sandbox run and puts it in the URL`,
      page.url(),
    )
    check(
      (await page.locator('[data-analyzer]').count()) > 0,
      `${role}: Sandbox tab shows the selected run's analyzers`,
    )
    await page.screenshot({
      path: shot(`${role}-sandbox-runs`),
      fullPage: true,
    })
    const selector = page.getByLabel('Run').first()
    await selector.click()
    const options = page.getByRole('option')
    const count = await options.count()
    if (count > 1) {
      const started = Date.now()
      await options.nth(1).click()
      await page.waitForURL((url) => url.searchParams.get('run') !== first, {
        timeout: 30_000,
      })
      await page
        .locator('[aria-busy="true"]')
        .first()
        .waitFor({ state: 'detached', timeout: 30_000 })
        .catch(() => {})
      const second = new URL(page.url()).searchParams.get('run') ?? ''
      check(
        second !== first && /^run_[0-9a-f]+$/.test(second),
        `${role}: switching runs puts the other run in the URL (${Date.now() - started} ms)`,
      )
    } else
      check(false, `${role}: the run drop-down lists several runs`, `${count}`)
  }

  // A payload without runs: the empty state.
  text = await open(`/payloads/${NO_RUNS}/runs`)
  check(
    page.url().indexOf('run=') === -1 &&
      (await page.locator('[data-empty-runs]').count()) === 1,
    `${role}: a payload without runs shows the empty state`,
  )
  await page.screenshot({ path: shot(`${role}-no-runs`), fullPage: true })
  await page.close()
}

await done(browser)
