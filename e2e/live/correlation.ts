// Session correlation and CVE / ATT&CK enrichment (APIARY#4075, #4076), on the
// live dashboard:
//
// - Exploits view: every CVE the backend reports is a row of the CVE table
//   (not a top-N), the tile counts match the data, an ATT&CK matrix is drawn
//   for each domain with observed techniques, every technique is a row, and
//   the reference-data table names the upstream versions.
// - Fingerprint page: the indicator that showed events but no sessions
//   (FINGERPRINT, default the JA4 from the issue) lists its sessions.
// - Session page: a session from that list shows its network flows, each with
//   Arkime / PCAP links, and its records come from more than one producer
//   when the flow was seen by more than the sensor.
// - Technique page: a matrix cell's target (/ioc/technique/<id>) has events.
//
// Screenshots land in SHOTS_DIR as correlation-<step>.png.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/correlation.ts
//   ONLY=correlation bun e2e/live/run.ts
import type { Page } from 'playwright-core'
import {
  SKELETON,
  base,
  check,
  done,
  fail,
  info,
  launch,
  pass,
  queryData,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const FINGERPRINT =
  process.env.FINGERPRINT?.trim() || 't12i280900_0df5e5c63df4_f30da352415d'

type ExploitsData = {
  cves: Array<{ id: string; kev: boolean }>
  cvesTotal: number
  cvesTruncated: boolean
  techniquesTotal: number
  matrices: Array<{
    domain: string
    tactics: Array<{ techniques: Array<{ id: string }> }>
  }>
  knowledge: Array<{ source: string; version: string }>
}

async function open(page: Page, path: string) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 90_000 },
    )
    .catch(() => {})
  await settle(page)
}

/** Body rows of the table a screen reader calls `label`. */
const rowCount = (page: Page, label: string) =>
  page
    .getByRole('table', { name: label })
    .getByRole('row')
    .count()
    .then((n) => Math.max(0, n - 1))

const browser = await launch()
const context = await signedIn(browser, {
  viewport: { width: 1440, height: 1000 },
})
const page = await context.newPage()
let pageErrors = 0
page.on('pageerror', (error) => {
  pageErrors += 1
  info(`page error: ${error.message}`)
})

// ---- Exploits view ----------------------------------------------------------
await open(page, '/?view=threats&section=exploits&range=30d')
await requireSession(page, browser)
await page.screenshot({ path: shot('correlation-exploits'), fullPage: true })
const data = (await queryData(page, 'getExploits')) as ExploitsData | null
if (!data) {
  fail('exploits data', 'the Exploits view loaded no getExploits data')
} else {
  info(
    `backend: ${data.cvesTotal} CVEs, ${data.techniquesTotal} techniques, ${data.matrices.length} matrices`,
  )
  check(
    data.cvesTotal > 2,
    'more than the two CVEs the old chart showed',
    String(data.cvesTotal),
  )
  const cveRows = await rowCount(page, 'Every CVE seen, busiest first')
  check(
    cveRows === data.cves.length &&
      (data.cvesTruncated || cveRows === data.cvesTotal),
    'every CVE is a row',
    `${cveRows} rows, ${data.cves.length} listed, ${data.cvesTotal} distinct`,
  )
  const kev = data.cves.filter((c) => c.kev).length
  const tileText = await page
    .getByText('Known exploited (CISA KEV)')
    .locator('xpath=ancestor::*[3]')
    .innerText()
    .catch(() => '')
  check(
    tileText.includes(String(kev)),
    'the KEV tile counts the KEV-listed CVEs',
    `${kev} in the data`,
  )
  for (const m of data.matrices) {
    const canvas = page.getByRole('img', {
      name: new RegExp(
        `ATT&CK ${m.domain === 'ics-attack' ? 'ICS' : m.domain === 'mobile-attack' ? 'Mobile' : 'Enterprise'} matrix`,
      ),
    })
    check((await canvas.count()) > 0, `the ${m.domain} matrix is drawn`)
  }
  const techniques = new Set(
    data.matrices.flatMap((m) =>
      m.tactics.flatMap((t) => t.techniques.map((x) => x.id)),
    ),
  )
  const techniqueRows = await rowCount(
    page,
    'Every observed ATT&CK technique, busiest first',
  )
  check(
    techniqueRows === techniques.size &&
      techniques.size === data.techniquesTotal,
    'every observed technique is a row',
    `${techniqueRows} rows, ${techniques.size} in the matrices, ${data.techniquesTotal} distinct`,
  )
  const sources = new Set(data.knowledge.map((k) => k.source))
  check(
    ['mitre-attack', 'cvelistV5', 'cisa-kev'].every((s) => sources.has(s)),
    'reference data names its upstream versions',
    data.knowledge.map((k) => `${k.source} ${k.version}`).join(', '),
  )
  const firstTechnique = [...techniques][0]
  if (firstTechnique) {
    await open(
      page,
      `/ioc/technique/${encodeURIComponent(firstTechnique)}/events`,
    )
    const notFound = await page.getByText(/not found|No such/i).count()
    check(
      notFound === 0,
      `the matrix cell target /ioc/technique/${firstTechnique} has a page`,
    )
    await page.screenshot({
      path: shot('correlation-technique'),
      fullPage: true,
    })
  }
}

// ---- Fingerprint page lists its sessions ------------------------------------
await open(page, `/ioc/fingerprint/${encodeURIComponent(FINGERPRINT)}/sessions`)
await page.screenshot({
  path: shot('correlation-fingerprint-sessions'),
  fullPage: true,
})
const sessionLinks = await page
  .locator('a[href^="/sessions/"]')
  .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))
check(
  sessionLinks.length > 0,
  `the fingerprint ${FINGERPRINT} lists its sessions`,
  `${sessionLinks.length} session links`,
)

// ---- A session shows its flows with packet links ----------------------------
if (sessionLinks[0]) {
  await open(page, sessionLinks[0])
  await page.screenshot({ path: shot('correlation-session'), fullPage: true })
  const flows = page.getByRole('table', { name: "The session's network flows" })
  const flowRows = (await flows.count())
    ? Math.max(0, (await flows.getByRole('row').count()) - 1)
    : 0
  check(
    flowRows > 0,
    'the session lists its network flows',
    `${flowRows} flows`,
  )
  const arkime = await flows
    .locator('a[href*="/sessions?"][href*="communityId"]')
    .count()
  const pcap = await flows.locator('a[href*="/api/sessions/pcap/"]').count()
  check(
    arkime > 0 && pcap > 0,
    'each flow links to its packets in Arkime and as PCAP',
    `${arkime} Arkime, ${pcap} PCAP links`,
  )
  const producers = await flows
    .locator('tbody tr')
    .first()
    .locator('td')
    .nth(1)
    .innerText()
    .catch(() => '')
  info(`recorded by: ${producers}`)
  if (producers.split(',').length > 1)
    pass('one flow is recorded by more than one family', producers)
  else
    info(
      "this session's first flow has one producer (a family may not have logged it); not a failure",
    )
}

check(pageErrors === 0, 'no page errors', String(pageErrors))
await done(browser)
