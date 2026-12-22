// The run report's first slice (APIARY #4102, phase 2): the CAPE and the Linux
// sandbox report pages, as a viewer, against live runs. Read-only.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/run-report.ts
//
// CAPE: ca076102… (task 5). Linux: linux-20261130T192721Z-12013662c71d (the
// proof run). Both are checked for the header, the process tree, the
// "only important" view and the notes that say what the sandbox does not record.
import {
  anonymous,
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

const CAPE_SHA =
  process.env.REPORT_CAPE_SHA?.trim() ||
  'ca076102fad87da50fd422d479fd2c8f0ed5ec8466b6d4282a36c99b236b7354'
const LINUX_JOB =
  process.env.REPORT_LINUX_JOB?.trim() || 'linux-20261130T192721Z-12013662c71d'
// Phase 3 (#4164): a Linux run and a CAPE run made with TLS interception on (guarded mode, Decrypt HTTPS).
// Without them the interception checks are reported as skipped.
const MITM_LINUX_JOB = process.env.REPORT_MITM_LINUX_JOB?.trim() || ''
const MITM_CAPE_SHA = process.env.REPORT_MITM_CAPE_SHA?.trim() || ''

const browser = await launch()
const context = await signedIn(browser)
const page: Page = await context.newPage()
const errors: string[] = []
page.on('pageerror', (error) => errors.push(error.message))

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
      .screenshot({ path: shot(`fail-${label}`) })
      .catch(() => undefined)
  }
}

await step('the CAPE report opens with its verdict and header', async () => {
  await page.goto(`${base}/reports/cape/${CAPE_SHA}`, {
    waitUntil: 'domcontentloaded',
  })
  await page
    .getByRole('heading', { name: 'CAPE run report' })
    .waitFor({ timeout: 30_000 })
  await settle(page)
  const body = await page.locator('body').innerText()
  // The sample can be run again (it was, 2026-12-01: Suspicious 6.0 became
  // Malicious 9.0), so the check asks for a verdict and a score, not these values.
  if (!/Malicious|Suspicious|No threats detected|Unknown/.test(body))
    throw new Error('no verdict word on the CAPE report')
  if (!/\b\d+\.\d \/ 10\b/.test(body))
    throw new Error('no CAPE score on the report')
  if (!/Run options/.test(body)) throw new Error('no run options control')
  await page
    .screenshot({ path: shot('cape-report'), fullPage: true })
    .catch(() => undefined)
})

await step(
  'the CAPE process tree lists the sample process and counts',
  async () => {
    await page
      .getByText(/^Processes \(\d+\)$/)
      .first()
      .click({ timeout: 15_000 })
    await page
      .getByText('rundll32.exe')
      .locator('visible=true')
      .first()
      .waitFor({ timeout: 15_000 })
    const processes = await page
      .getByText(/^\d+ processes$/)
      .locator('visible=true')
      .first()
      .innerText()
    if (!/^\d+ processes$/.test(processes))
      throw new Error('no process count shown')
  },
)

await step('the only-important view narrows the CAPE tree', async () => {
  const total = await page
    .getByText(/^\d+ processes$/)
    .first()
    .innerText()
  await page
    .getByRole('switch', { name: 'Only important' })
    .click({ timeout: 15_000 })
  await page
    .getByText(/ of \d+ processes/)
    .first()
    .waitFor({ timeout: 15_000 })
  const narrowed = await page
    .getByText(/ of \d+ processes/)
    .first()
    .innerText()
  info(`total "${total}", important "${narrowed}"`)
  await page
    .screenshot({ path: shot('cape-important'), fullPage: true })
    .catch(() => undefined)
  await page
    .getByRole('switch', { name: 'Only important' })
    .click({ timeout: 15_000 })
})

await step('the Browser data tab says it needs URL mode', async () => {
  await page
    .getByText('Browser data', { exact: true })
    .first()
    .click({ timeout: 15_000 })
  await page
    .getByText(/^No browser data: this run did not open a URL/)
    .first()
    .waitFor({ timeout: 15_000 })
})

await step(
  'the CAPE HTTP request opens its details with every header',
  async () => {
    await page
      .getByText(/^HTTP requests \(\d+\)$/)
      .first()
      .click({ timeout: 15_000 })
    await page
      .getByRole('button', { name: /^Details for / })
      .first()
      .click({ timeout: 15_000 })
    await page.getByText('Request headers').first().waitFor({ timeout: 15_000 })
    await page
      .getByRole('button', { name: 'Copy all headers' })
      .waitFor({ timeout: 5_000 })
    await page
      .screenshot({ path: shot('cape-request-details') })
      .catch(() => undefined)
    await page.keyboard.press('Escape')
  },
)

await step(
  'the network filter narrows the rows and says when none match',
  async () => {
    await page
      .getByPlaceholder('Filter by PID, name or URL')
      .first()
      .fill('zz-no-such-host-zz')
    await page
      .getByText('No HTTP requests match.')
      .first()
      .waitFor({ timeout: 15_000 })
    await page.getByPlaceholder('Filter by PID, name or URL').first().fill('')
  },
)

await step(
  'SSL keys are disabled and say why for a run that kept none',
  async () => {
    const ssl = page.getByRole('button', { name: 'SSL keys' }).first()
    if (!(await ssl.isDisabled())) {
      // The latest run of this sample kept keys (an intercepting network mode):
      // the MITM steps below prove that case.
      info(
        'SSL keys is enabled on this run: it kept keys; the disabled case was not shown',
      )
      return
    }
    // Before network modes: the plain wording. After: which mode did not intercept TLS.
    // The reason sits beside the button in the capture tab, which may not be the
    // open one: present on the page is enough, visible is not required.
    await page
      .getByText(
        /^TLS keys come from MITM mode\.$|^This run did not intercept TLS \(network mode: .+\)\.$/,
      )
      .first()
      .waitFor({ state: 'attached', timeout: 10_000 })
  },
)

for (const [kind, key, route] of [
  ['Linux', MITM_LINUX_JOB, `/reports/sandbox/${MITM_LINUX_JOB}`],
  ['CAPE', MITM_CAPE_SHA, `/reports/cape/${MITM_CAPE_SHA}`],
] as const) {
  if (!key) {
    info(
      `SKIPPED: ${kind} interception checks (set REPORT_MITM_${kind === 'Linux' ? 'LINUX_JOB' : 'CAPE_SHA'})`,
    )
    continue
  }
  await step(
    `${kind}: the gateway note, the intercepted HTTP rows and a real SSL keys download`,
    async () => {
      await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' })
      await page
        .getByRole('heading', {
          name:
            kind === 'Linux' ? 'Linux sandbox run report' : 'CAPE run report',
        })
        .waitFor({ timeout: 30_000 })
      await settle(page)
      await page
        .getByText(/^Network mode: /)
        .first()
        .waitFor({ timeout: 15_000 })
      await page
        .getByText(/^HTTP requests \(\d+\)$/)
        .first()
        .click({ timeout: 15_000 })
      // An intercepted row carries a status and the response size and type.
      await page
        .getByRole('columnheader', { name: 'Status' })
        .first()
        .waitFor({ timeout: 15_000 })
      const keys = page.getByRole('link', { name: 'SSL keys' }).first()
      await keys.waitFor({ timeout: 15_000 })
      const href = (await keys.getAttribute('href')) ?? ''
      if (
        !new RegExp(`/api/artifact/sandbox/${key}/[^/]+\\.sslkeys\\.log$`).test(
          href,
        )
      )
        throw new Error(`unexpected SSL keys link ${href}`)
      const reply = await context.request.get(`${base}${href}`)
      if (!reply.ok())
        throw new Error(`the SSL keys download answered ${reply.status()}`)
      info(`${kind} SSL keys ${href} ${(await reply.body()).length} bytes`)
    },
  )
  await step(
    `${kind}: an intercepted request shows every request and response header and the body`,
    async () => {
      await page
        .getByRole('button', { name: /^Details for / })
        .first()
        .click({ timeout: 15_000 })
      for (const label of [
        /^Request headers \(\d+\)$/,
        /^Response headers \(\d+\)$/,
        'Request body',
        'Response body',
      ])
        await page.getByText(label).first().waitFor({ timeout: 15_000 })
      for (const name of [
        'Copy all request headers',
        'Copy all response headers',
      ])
        await page.getByRole('button', { name }).waitFor({ timeout: 5_000 })
      await page.getByText('TLS version').first().waitFor({ timeout: 5_000 })
      await page
        .screenshot({ path: shot(`${kind.toLowerCase()}-mitm-request`) })
        .catch(() => undefined)
      await page.keyboard.press('Escape')
    },
  )
}

await step(
  'the Linux sandbox report opens with its header and the notes it has to say',
  async () => {
    await page.goto(`${base}/reports/sandbox/${LINUX_JOB}`, {
      waitUntil: 'domcontentloaded',
    })
    await page
      .getByRole('heading', { name: 'Linux sandbox run report' })
      .waitFor({ timeout: 30_000 })
    await settle(page)
    await page
      .getByText('What this sandbox does not record')
      .first()
      .waitFor({ timeout: 15_000 })
    const body = await page.locator('body').innerText()
    if (!/No registry/.test(body))
      throw new Error('the Linux report does not say it has no registry')
    if (!/Linux/.test(body)) throw new Error('no OS on the Linux report')
    await page
      .screenshot({ path: shot('linux-report'), fullPage: true })
      .catch(() => undefined)
  },
)

await step('the Linux process list shows the sample as important', async () => {
  await page
    .getByText(/^Processes \(\d+\)$/)
    .first()
    .click({ timeout: 15_000 })
  await page.getByText('important').first().waitFor({ timeout: 15_000 })
})

await step('the key findings matrix drills down to its items', async () => {
  await page.goto(`${base}/reports/cape/${CAPE_SHA}`, {
    waitUntil: 'domcontentloaded',
  })
  await page
    .getByRole('heading', { name: 'CAPE run report' })
    .waitFor({ timeout: 30_000 })
  await settle(page)
  await page.getByText('Key findings').first().waitFor({ timeout: 15_000 })
  const counts = page.getByRole('button', { name: /: \d+ item\(s\)$/ })
  if ((await counts.count()) === 0)
    throw new Error('no non-zero finding in the matrix')
  await counts.first().click({ timeout: 15_000 })
  await page
    .getByText(/: \d+ item\(s\)$/)
    .first()
    .waitFor({ timeout: 15_000 })
  await page
    .screenshot({ path: shot('cape-findings'), fullPage: true })
    .catch(() => undefined)
})

await step(
  'the CAPE process page shows counters, event categories and the timeline',
  async () => {
    // From the report's own tree: a re-run gives the processes other pids.
    await page.goto(`${base}/reports/cape/${CAPE_SHA}`, {
      waitUntil: 'domcontentloaded',
    })
    await page
      .getByRole('heading', { name: 'CAPE run report' })
      .waitFor({ timeout: 30_000 })
    await settle(page)
    const link = page.locator('a[href*="/process/"]').first()
    await link.waitFor({ timeout: 15_000 })
    await link.click({ timeout: 15_000 })
    await page.waitForURL(/\/process\/\d+/, { timeout: 30_000 })
    await settle(page)
    for (const label of [
      'Counters',
      'Command line',
      'Event categories',
      'Timeline of API calls',
      'Process tree',
    ]) {
      await page
        .getByText(label, { exact: true })
        .first()
        .waitFor({ timeout: 15_000 })
    }
    await page
      .screenshot({ path: shot('cape-process'), fullPage: true })
      .catch(() => undefined)
  },
)

await step('a Linux process opens from the process tree', async () => {
  await page.goto(`${base}/reports/sandbox/${LINUX_JOB}`, {
    waitUntil: 'domcontentloaded',
  })
  await page
    .getByRole('heading', { name: 'Linux sandbox run report' })
    .waitFor({ timeout: 30_000 })
  await settle(page)
  await page
    .getByText(/^Processes \(\d+\)$/)
    .first()
    .click({ timeout: 15_000 })
  const link = page.locator('a[href*="/process/"]').first()
  await link.waitFor({ timeout: 15_000 })
  await link.click({ timeout: 15_000 })
  await page
    .getByText(
      'The Linux sandbox records the process list only, so this process has no counters.',
    )
    .first()
    .waitFor({ timeout: 20_000 })
})

await step(
  'the Results menu downloads the STIX bundle and no zip for a viewer',
  async () => {
    await page.goto(`${base}/reports/cape/${CAPE_SHA}`, {
      waitUntil: 'domcontentloaded',
    })
    await page
      .getByRole('heading', { name: 'CAPE run report' })
      .waitFor({ timeout: 30_000 })
    await settle(page)
    await page
      .getByRole('button', { name: 'Results' })
      .first()
      .click({ timeout: 15_000 })
    // The zip is for administrators; this run signs in as a viewer.
    if (await page.getByText('Download all data (zip)').count())
      throw new Error('the zip is offered to a viewer')
    const download = page.waitForEvent('download', { timeout: 20_000 })
    await page
      .getByText('STIX 2.1', { exact: true })
      .first()
      .click({ timeout: 10_000 })
    const file = await download
    if (!file.suggestedFilename().endsWith('-stix-2.1.json'))
      throw new Error(`unexpected download ${file.suggestedFilename()}`)
    const path = await file.path()
    const { readFileSync } = await import('node:fs')
    const bundle = JSON.parse(readFileSync(path, 'utf8'))
    if (
      bundle.type !== 'bundle' ||
      !bundle.objects.some((o: { type: string }) => o.type === 'indicator')
    )
      throw new Error('the STIX file has no indicators')
    info(`STIX objects ${bundle.objects.length}`)
  },
)

await step(
  'the indicators, the process graph and the placeholders are on the page',
  async () => {
    await page
      .getByText(/^Indicators of compromise \(\d+\)$/)
      .first()
      .waitFor({ timeout: 15_000 })
    await page
      .getByText('Process graph', { exact: true })
      .locator('visible=true')
      .first()
      .waitFor({ timeout: 15_000 })
    await page
      .getByText("No screenshots in this run's record")
      .first()
      .waitFor({ timeout: 15_000 })
    await page
      .getByText('Video arrives with Phase 4')
      .first()
      .waitFor({ timeout: 15_000 })
    await page
      .getByRole('heading', { name: 'Malware configuration' })
      .first()
      .waitFor({ timeout: 15_000 })
  },
)

await step(
  'the Linux connections list the connect() attempts with their destinations',
  async () => {
    await page.goto(`${base}/reports/sandbox/${LINUX_JOB}`, {
      waitUntil: 'domcontentloaded',
    })
    await page
      .getByRole('heading', { name: 'Linux sandbox run report' })
      .waitFor({ timeout: 30_000 })
    await settle(page)
    await page
      .getByText(/^Connections \(\d+\)$/)
      .first()
      .click({ timeout: 15_000 })
    await page
      .getByText(/^\d+\.\d+\.\d+\.\d+:53$/)
      .first()
      .waitFor({ timeout: 15_000 })
    await page
      .getByText('Host capture (PCAP)')
      .first()
      .waitFor({ timeout: 15_000 })
  },
)

await step(
  'a signed-out visitor is sent to sign in, not shown the report',
  async () => {
    const anon = await anonymous(browser)
    const visitor = await anon.newPage()
    await visitor.goto(`${base}/reports/cape/${CAPE_SHA}`, {
      waitUntil: 'domcontentloaded',
    })
    await visitor
      .waitForLoadState('networkidle', { timeout: 20_000 })
      .catch(() => undefined)
    if (await visitor.getByRole('heading', { name: 'CAPE run report' }).count())
      throw new Error('the report was shown without a session')
    await anon.close()
  },
)

check(
  errors.length === 0,
  'the pages raised no uncaught errors',
  errors.slice(0, 3).join(' | '),
)
await done(browser)
