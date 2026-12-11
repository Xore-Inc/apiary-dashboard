// The run report's local-LLM summary, its Sigma rules and the zip of the run's
// data (APIARY#4146), against a live run.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//   REPORT_LLM_JOB=<sandbox job id> bun e2e/live/report-llm.ts
//
// Read-only by default: it reads what was generated. REPORT_LLM_GENERATE=1
// lets the administrator ask for the summary and the Sigma rules when the run
// has none yet (each is a GPU queue job of a few minutes; the check waits up to
// REPORT_LLM_WAIT_MIN, default 20). REPORT_LLM_GRANT_FILE=<path> also asks for
// a zip with the sample as the administrator and writes its one-time link and
// password there (0600), without downloading it: the archive holds live
// malware and is fetched and inspected on the analysis host only.
//
// As the viewer: the summary and the rules are shown, no button to make them,
// and the zip downloads with the report and no captures or sample.
import { chmodSync, writeFileSync } from 'node:fs'
import {
  adminSignedIn,
  adminStatePath,
  base,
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
import type { Page } from 'playwright-core'

const JOB =
  process.env.REPORT_LLM_JOB?.trim() ||
  process.env.ANALYSIS_SANDBOX_JOB?.trim() ||
  ''
const GENERATE = process.env.REPORT_LLM_GENERATE === '1'
const WAIT_MS = Number(process.env.REPORT_LLM_WAIT_MIN || '20') * 60_000
const GRANT_FILE = process.env.REPORT_LLM_GRANT_FILE?.trim() || ''

if (!JOB) {
  console.log('SKIP no run: set REPORT_LLM_JOB to a completed sandbox job id')
  process.exit(2)
}

const browser = await launch()
const report = `${base}/reports/sandbox/${encodeURIComponent(JOB)}`

async function step(
  page: Page,
  label: string,
  run: () => Promise<void>,
): Promise<void> {
  try {
    await run()
    pass(label)
  } catch (error) {
    fail(
      label,
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
    await page
      .screenshot({ path: shot(`fail-${label}`), fullPage: true })
      .catch(() => undefined)
  }
}

/** Opens one LLM area and, as an administrator with GENERATE, makes it and waits for the result. */
async function area(
  page: Page,
  which: 'summary' | 'sigma',
  admin: boolean,
): Promise<void> {
  const title =
    which === 'summary' ? 'Summary and recommendations' : 'Sigma rules'
  await page.goto(`${report}/area/${which}`, { waitUntil: 'domcontentloaded' })
  await page
    .getByRole('heading', { name: title })
    .first()
    .waitFor({ timeout: 30_000 })
  await settle(page)
  const make = page.getByRole('button', {
    name: which === 'summary' ? /^Make the summary$/ : /^Make the Sigma rules$/,
  })
  if (admin && GENERATE && (await make.count()) > 0) {
    info(`asking for the ${which}`)
    await make.click()
  }
  const doneText =
    which === 'summary'
      ? page.getByText(/^Written by .* on this host/)
      : page.getByText(/rule\(s\) passed the Sigma linter/)
  const deadline = Date.now() + (admin && GENERATE ? WAIT_MS : 30_000)
  while (Date.now() < deadline) {
    if ((await doneText.count()) > 0) break
    if ((await page.getByText(/could not be made/).count()) > 0)
      throw new Error(
        `the ${which} job failed: ${await page
          .locator('body')
          .innerText()
          .then((t) => t.slice(0, 300))}`,
      )
    await page.waitForTimeout(5000)
  }
  if ((await doneText.count()) === 0)
    throw new Error(`no finished ${which} on the page`)
}

// ---- administrator: make (optionally) and read both ---------------------------

if (adminStatePath) {
  const context = await adminSignedIn(browser)
  const page = await context.newPage()
  await step(
    page,
    'admin: the summary and recommendations are there, whole',
    async () => {
      await area(page, 'summary', true)
      const body = await page.locator('body').innerText()
      if (!/Recommendations/i.test(body))
        throw new Error('the summary has no recommendations section')
      await page.screenshot({ path: shot('admin-summary'), fullPage: true })
    },
  )
  await step(
    page,
    'admin: Sigma rules are offered only after the linter passed them',
    async () => {
      await area(page, 'sigma', true)
      const passed = await page.getByText('linter passed').count()
      const summary = await page
        .getByText(/rule\(s\) passed the Sigma linter/)
        .first()
        .innerText()
      info(summary)
      if (passed === 0) throw new Error('no rule passed the linter')
      await page.screenshot({ path: shot('admin-sigma'), fullPage: true })
    },
  )
  await step(
    page,
    'admin: the Results menu offers the summary, the rules and both zips',
    async () => {
      await page.goto(report, { waitUntil: 'domcontentloaded' })
      await settle(page)
      // The menu opens once the page has hydrated; a click before that is lost.
      const results = page.getByRole('button', { name: 'Results' })
      for (
        let i = 0;
        i < 5 && (await page.getByRole('menu').count()) === 0;
        i++
      ) {
        await results.click({ timeout: 30_000 })
        await page
          .getByRole('menu')
          .first()
          .waitFor({ timeout: 3000 })
          .catch(() => undefined)
      }
      const menu = page.getByRole('menu').first()
      for (const name of [
        'Summary report',
        'Sigma rules',
        'Download all data (zip)',
        'Download all data with the sample',
      ])
        await menu
          .getByText(name, { exact: true })
          .first()
          .waitFor({ timeout: 10_000 })
      await page.screenshot({ path: shot('admin-results-menu') })
    },
  )
  if (GRANT_FILE) {
    await step(
      page,
      'admin: the sample zip shows its password once with a one-time link',
      async () => {
        await page
          .getByRole('menu')
          .first()
          .getByText('Download all data with the sample', { exact: true })
          .first()
          .click()
        await page
          .getByRole('button', { name: 'Make the password and the link' })
          .click({ timeout: 10_000 })
        const download = page
          .getByRole('link', { name: 'Download the encrypted zip' })
          .or(page.getByRole('button', { name: 'Download the encrypted zip' }))
        await download.first().waitFor({ timeout: 15_000 })
        const href = (await download.first().getAttribute('href')) ?? ''
        // The open dialog only: the page keeps other, closed dialogs in the DOM.
        const dialog = page.getByRole('dialog', {
          name: 'Download all data with the sample',
        })
        // The code block's text is its header line (the title) and then the password.
        const password =
          (await dialog.locator('pre').first().innerText())
            .trim()
            .split('\n')
            .filter(Boolean)
            .at(-1)
            ?.trim() ?? ''
        if (
          !/^\/api\/run-zip\/sandbox\/.+\?token=[0-9a-f]{48}$/.test(href) ||
          password.length !== 24
        )
          throw new Error(
            `unexpected grant (${href.slice(0, 40)}…, password of ${password.length})`,
          )
        await page.screenshot({ path: shot('admin-sample-zip-dialog') })
        writeFileSync(GRANT_FILE, JSON.stringify({ href, password }), {
          mode: 0o600,
        })
        chmodSync(GRANT_FILE, 0o600)
        info(`grant written to ${GRANT_FILE} (not downloaded here)`)
      },
    )
  }
  await context.close()
} else {
  info(
    'no administrator session: the generate and sample-zip steps are skipped',
  )
}

// ---- viewer: reads, no buttons, the zip without captures or sample ------------

{
  const context = await signedIn(browser)
  const page = await context.newPage()
  await step(
    page,
    'viewer: reads the summary and has no button to make it',
    async () => {
      await area(page, 'summary', false)
      check(
        (await page.getByRole('button', { name: /^Make the/ }).count()) === 0,
        'viewer: no Make button',
      )
      await page.screenshot({ path: shot('viewer-summary'), fullPage: true })
    },
  )
  await step(page, 'viewer: reads the Sigma rules', async () => {
    await area(page, 'sigma', false)
    await page.screenshot({ path: shot('viewer-sigma'), fullPage: true })
  })
  await step(
    page,
    'viewer: the zip holds the report and the LLM output, no captures and no sample',
    async () => {
      const response = await page.request.get(
        `${base}/api/run-zip/sandbox/${encodeURIComponent(JOB)}`,
      )
      if (response.status() !== 200)
        throw new Error(`zip answered ${response.status()}`)
      const bytes = new Uint8Array(await response.body())
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('not a zip')
      const { ZipReader, Uint8ArrayReader, TextWriter } =
        await import('@zip.js/zip.js')
      const entries = await new ZipReader(
        new Uint8ArrayReader(bytes),
      ).getEntries()
      const names = entries.map((e) => e.filename)
      info(`zip: ${bytes.byteLength} bytes, ${names.join(', ')}`)
      if (entries.some((e) => e.encrypted))
        throw new Error('the viewer zip is encrypted')
      for (const want of [
        'README.txt',
        'report/run.json',
        'report/report.txt',
        'dropped-files.json',
      ])
        if (!names.includes(want)) throw new Error(`missing ${want}`)
      if (
        names.some((n) => n.startsWith('captures/') || n.startsWith('sample/'))
      )
        throw new Error('captures or a sample in the viewer zip')
      const readmeEntry = entries.find((e) => e.filename === 'README.txt')
      if (!readmeEntry || readmeEntry.directory) throw new Error('no README')
      const readme = await readmeEntry.getData(new TextWriter())
      if (!readme.includes('This archive holds no sample.'))
        throw new Error('README does not say there is no sample')
      writeFileSync(
        shot('viewer-zip-listing').replace(/\.png$/, '.txt'),
        `${names.join('\n')}\n\n${readme}`,
      )
      const denied = await page.request.get(
        `${base}/api/run-zip/sandbox/${encodeURIComponent(JOB)}?token=${'0'.repeat(48)}`,
      )
      if (denied.status() !== 403)
        throw new Error(`a viewer with a token got ${denied.status()}, not 403`)
    },
  )
  await context.close()
}

await done(browser)
