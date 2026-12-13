// The run report's local-LLM summary, its Sigma rules and the zip of the run's
// data (APIARY#4146), against a live run.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… SHOTS_DIR=… \
//   REPORT_LLM_JOB=<sandbox job id> bun e2e/live/report-llm.ts
//
// Read-only by default: it reads what was generated. REPORT_LLM_GENERATE=1
// lets the administrator ask for the summary and the Sigma rules when the run
// has none yet (each is a GPU queue job of a few minutes; the check waits up to
// REPORT_LLM_WAIT_MIN, default 20). REPORT_LLM_ZIP=1 also downloads the run's
// zip as the administrator (APIARY#4560, built by the backend) into memory,
// never to disk, and checks that every malicious entry is encrypted and that
// the manifest's SHA-256s match the readable entries.
//
// As the viewer: the summary and the rules are shown, no button to make them,
// and the zip is refused (administrators only).
import { writeFileSync } from 'node:fs'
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
const ZIP_CHECK = process.env.REPORT_LLM_ZIP === '1'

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
    'admin: the Results menu offers the summary, the rules and the zip',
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
      ])
        await menu
          .getByText(name, { exact: true })
          .first()
          .waitFor({ timeout: 10_000 })
      await page.screenshot({ path: shot('admin-results-menu') })
    },
  )
  if (ZIP_CHECK) {
    await step(
      page,
      'admin: the backend zip encrypts the malicious entries and its manifest matches',
      async () => {
        const response = await page.request.get(
          `${base}/api/run-zip/sandbox/${encodeURIComponent(JOB)}`,
          { timeout: 600_000 },
        )
        if (response.status() !== 200)
          throw new Error(`zip answered ${response.status()}`)
        const bytes = new Uint8Array(await response.body())
        const { ZipReader, Uint8ArrayReader, TextWriter, Uint8ArrayWriter } =
          await import('@zip.js/zip.js')
        const entries = await new ZipReader(
          new Uint8ArrayReader(bytes),
        ).getEntries()
        const byName = new Map(entries.map((e) => [e.filename, e]))
        const manifestEntry = byName.get('manifest.json')
        if (!manifestEntry || manifestEntry.directory)
          throw new Error('no manifest.json')
        const manifest = JSON.parse(
          await manifestEntry.getData(new TextWriter()),
        ) as {
          password: string | null
          entries: Array<{ path: string; sha256: string; encrypted: boolean }>
          not_included: string[]
        }
        for (const row of manifest.entries) {
          const entry = byName.get(row.path)
          if (!entry || entry.directory) throw new Error(`missing ${row.path}`)
          if (entry.encrypted !== row.encrypted)
            throw new Error(`${row.path}: encrypted flag differs`)
          if (row.path.startsWith('sample/') && !entry.encrypted)
            throw new Error('the sample is not encrypted')
          if (entry.encrypted) continue
          const data = await entry.getData(new Uint8ArrayWriter())
          const digest = Buffer.from(
            await crypto.subtle.digest('SHA-256', data),
          ).toString('hex')
          if (digest !== row.sha256)
            throw new Error(`${row.path}: SHA-256 differs from the manifest`)
        }
        if (
          manifest.entries.some((e) => e.encrypted) &&
          manifest.password !== 'infected'
        )
          throw new Error('the manifest does not name the infected password')
        const listing = manifest.entries
          .map((e) => `${e.encrypted ? '*' : ' '} ${e.path} ${e.sha256}`)
          .join('\n')
        info(
          `zip: ${bytes.byteLength} bytes, ${manifest.entries.length} entries`,
        )
        writeFileSync(
          shot('admin-zip-manifest').replace(/\.png$/, '.txt'),
          `${listing}\n\nnot included:\n${manifest.not_included.join('\n')}\n`,
        )
      },
    )
  }
  await context.close()
} else {
  info('no administrator session: the generate and zip steps are skipped')
}

// ---- viewer: reads, no buttons, no zip ----------------------------------------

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
    'viewer: the zip is refused (administrators only)',
    async () => {
      const response = await page.request.get(
        `${base}/api/run-zip/sandbox/${encodeURIComponent(JOB)}`,
      )
      if (response.status() !== 403)
        throw new Error(`a viewer got ${response.status()}, not 403`)
    },
  )
  await context.close()
}

await done(browser)
