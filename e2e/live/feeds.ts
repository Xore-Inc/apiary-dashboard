// Upstream rule feeds (APIARY#4339), on the live dashboard:
//
// - Source & pipeline health: the upstream feeds panel lists every source the
//   backend reports (rows equal the data), each with a state, and names the
//   knowledge, YARA and Sigma sources.
// - Sigma detections: the page loads the backend's detections; the rules
//   table has one row per rule with hits and the newest-detections table one
//   row per detection returned; a rule link narrows the page to that rule.
// - Session and event pages: the session of a detection shows it on its
//   Detections tab, and so does the matched event.
// - Exploits: the CVE table has the EPSS column.
// - Reputation feeds and lookup services (feeds-2): every new feed and lookup
//   service is a row of the panel (lookup services with their quota), all
//   fresh except one whose key the provider rejects (named, with its error);
//   the sources and indicator lists carry a Rep column and its badges equal the
//   backend's; a flagged address and a hash page show every source's entry.
//
// Screenshots land in SHOTS_DIR as feeds-<step>.png.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/feeds.ts
//   ONLY=feeds bun e2e/live/run.ts
import type { Page } from 'playwright-core'
import {
  SKELETON,
  base,
  check,
  done,
  info,
  launch,
  queryData,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

type Feeds = {
  available: boolean
  stale: string[]
  sources: Array<{
    source: string
    kind: string
    state: string
    version: string
    lastError: string
    quota: { limit: number; used: number } | null
    licence: string
  }>
}
type Rep = { level: string; flagged: number; names: string[] }
type Reputation = Record<
  string,
  {
    level: string
    flagged: number
    sources: Array<{
      source: string
      kind: string
      verdict: string
      version: string
    }>
  }
>
type Detections = {
  total: number
  rules: Array<{ id: string; title: string }>
  detections: Array<{
    id: string
    ruleId: string
    eventId: string
    sessionId: string
  }>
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

// ---- Source & pipeline health: upstream feeds ---------------------------------
await open(page, '/source-health?view=feeds')
await requireSession(page, browser)
await page.screenshot({ path: shot('feeds-source-health'), fullPage: true })
const feeds = (await queryData(page, 'getFeeds')) as Feeds | null
check(!!feeds?.available, 'the feed freshness rows were read')
if (feeds) {
  info(feeds.sources.map((f) => `${f.source}=${f.state}`).join(', '))
  const panel = page.getByText(/Upstream rule and knowledge feeds/).first()
  check((await panel.count()) > 0, 'the upstream feeds panel is shown')
  const rendered = await page
    .locator('table')
    .filter({ hasText: 'Age / window' })
    .locator('tbody tr')
    .count()
  check(
    rendered === feeds.sources.length,
    'every feed is a row',
    `${rendered} rows, ${feeds.sources.length} sources`,
  )
  const names = new Set(feeds.sources.map((f) => f.source))
  check(
    [
      'cisa-kev',
      'epss',
      'mitre-attack',
      'yara-forge',
      'yara-active',
      'sigmahq',
      'sigma-active',
    ].every((s) => names.has(s)),
    'knowledge, YARA and Sigma sources are listed',
    [...names].join(', '),
  )
}

// ---- Reputation feeds and lookup services (feeds-2) -------------------------------
const NEW_FEEDS = [
  'feodo-tracker',
  'sslbl',
  'spamhaus-drop',
  'firehol-level1',
  'et-compromised',
  'blocklist-de',
  'cins-army',
  'tor-exit',
  'dshield',
  'openphish',
  'misp-circl',
  'misp-botvrij',
]
const LOOKUPS = [
  'abuseipdb',
  'otx',
  'crowdsec',
  'greynoise',
  'virustotal',
  'hybrid-analysis',
  'malshare',
  'pulsedive',
  'urlscan',
  'internetdb',
]
if (feeds) {
  const byName = new Map(feeds.sources.map((f) => [f.source, f]))
  check(
    NEW_FEEDS.every((n) => byName.has(n)),
    'every new feed is a row of the panel',
    NEW_FEEDS.filter((n) => !byName.has(n)).join(', '),
  )
  check(
    LOOKUPS.every((n) => byName.has(n)),
    'every lookup service is a row of the panel',
    LOOKUPS.filter((n) => !byName.has(n)).join(', '),
  )
  const notFresh = [...NEW_FEEDS, ...LOOKUPS]
    .map((n) => byName.get(n))
    .filter((f) => f && f.state !== 'fresh')
  info(
    `not fresh: ${notFresh.map((f) => `${f!.source}=${f!.state} (${f!.lastError})`).join('; ') || 'none'}`,
  )
  check(
    notFresh.every((f) => /key rejected/i.test(f!.lastError)),
    'the new sources are all fresh (a key the provider rejects is the only exception)',
    notFresh.map((f) => f!.source).join(', '),
  )
  const withQuota = LOOKUPS.filter((n) => byName.get(n)?.quota)
  check(
    withQuota.length === LOOKUPS.length,
    'every lookup service shows its quota',
    `${withQuota.length}/${LOOKUPS.length}`,
  )
  check(
    NEW_FEEDS.every((n) => byName.get(n)?.version && byName.get(n)?.licence),
    'every feed names its version and licence terms',
  )
  const quotaCells = await page
    .locator('table')
    .filter({ hasText: 'Quota used' })
    .locator('tbody tr', { hasText: /per (day|week|month)/ })
    .count()
  check(
    quotaCells >= LOOKUPS.length,
    'the panel renders the quota used of each lookup service',
    String(quotaCells),
  )
}

// ---- Rep column: lists, source page, hash page --------------------------------------
await open(page, '/ips')
await page.screenshot({ path: shot('feeds-ips-rep'), fullPage: true })
// The sources page reads one backend page (#578): its rows carry the badges.
const profiles = (await queryData(page, 'getSourcesPage')) as {
  rows: Array<{ ip: string; rep?: Rep | null }>
} | null
check(
  (await page.getByRole('columnheader', { name: 'Rep' }).count()) > 0,
  'the attack sources table has the Rep column',
)
const flagged =
  profiles?.rows.filter((s) => s.rep && s.rep.level !== 'unknown') ?? []
info(
  `${flagged.length} of ${profiles?.rows.length ?? 0} listed sources carry a reputation badge`,
)
check(
  flagged.length > 0,
  'some of the busiest sources are known to a feed or lookup service',
)
if (flagged[0]) {
  const badge = flagged[0].rep!
  const ip = flagged[0].ip
  await open(page, `/sources/${encodeURIComponent(ip)}`)
  await page.screenshot({
    path: shot('feeds-source-reputation'),
    fullPage: true,
  })
  const rep = ((await queryData(page, 'getReputation')) as Reputation | null)?.[
    ip
  ]
  check(
    !!rep && rep.sources.length > 0,
    'the source page reads the per-source reputation',
    ip,
  )
  if (rep) {
    check(
      rep.level === badge.level &&
        rep.sources.filter(
          (s) => s.verdict === 'malicious' || s.verdict === 'suspicious',
        ).length === badge.flagged,
      'the list badge equals the page',
      `${badge.level}/${badge.flagged}`,
    )
    const rows = await rowCount(
      page,
      'Reputation of this address, source by source',
    )
    check(
      rows === rep.sources.length,
      'every source that knows the address is a row',
      `${rows} rows, ${rep.sources.length} sources`,
    )
    check(
      rep.sources.every((s) => s.version),
      'every entry names the version it came from',
    )
  }
}
await open(page, '/iocs?kind=hash')
await page.screenshot({ path: shot('feeds-iocs-rep'), fullPage: true })
check(
  (await page.getByRole('columnheader', { name: 'Rep' }).count()) > 0,
  'the hashes table has the Rep column',
)
const catalog = (await queryData(page, 'getIocCatalog')) as {
  hash: Array<{ value: string; rep?: Rep }>
} | null
const knownHash = catalog?.hash.find((h) => h.rep && h.rep.level !== 'unknown')
info(
  `${catalog?.hash.filter((h) => h.rep).length ?? 0} of ${catalog?.hash.length ?? 0} listed hashes carry a reputation badge`,
)
if (knownHash) {
  await open(page, `/ioc/hash/${encodeURIComponent(knownHash.value)}`)
  await page.screenshot({ path: shot('feeds-hash-reputation'), fullPage: true })
  const hashRep = (
    (await queryData(page, 'getReputation')) as Reputation | null
  )?.[knownHash.value]
  check(
    !!hashRep &&
      hashRep.sources.length > 0 &&
      hashRep.level === knownHash.rep!.level,
    'the hash page shows the same reputation as the list',
    knownHash.value.slice(0, 16),
  )
  const hashRows = await rowCount(
    page,
    'Reputation of this payload hash, source by source',
  )
  check(
    hashRows === (hashRep?.sources.length ?? -1),
    'every source that knows the hash is a row',
    String(hashRows),
  )
}

// ---- Sigma detections -----------------------------------------------------------
await open(page, '/detections?range=7d')
await page.screenshot({ path: shot('feeds-detections'), fullPage: true })
const data = (await queryData(page, 'getDetections')) as Detections | null
check(!!data, 'the detections page loaded getDetections data')
if (data) {
  info(`${data.total} detections, ${data.rules.length} rules`)
  check(
    data.total > 0,
    'upstream Sigma rules have hits in the last 7 days',
    String(data.total),
  )
  const ruleRows = await rowCount(
    page,
    'Sigma rules with hits, most hits first',
  )
  check(
    ruleRows === data.rules.length,
    'every rule with hits is a row',
    `${ruleRows} rows, ${data.rules.length} rules`,
  )
  await open(page, '/detections?range=7d&view=hits')
  await page.screenshot({ path: shot('feeds-detection-hits'), fullPage: true })
  const hitRows = await rowCount(page, 'Sigma detections, newest first')
  check(
    hitRows === data.detections.length,
    'every detection returned is a row',
    `${hitRows} rows, ${data.detections.length} returned`,
  )
  const first: Detections['detections'][number] | undefined =
    data.detections.find((d) => d.sessionId) ?? data.detections.at(0)
  if (data.rules[0]) {
    await open(
      page,
      `/detections?range=7d&rule=${encodeURIComponent(data.rules[0].id)}`,
    )
    const narrowed = (await queryData(
      page,
      'getDetections',
    )) as Detections | null
    check(
      !!narrowed &&
        narrowed.detections.every((d) => d.ruleId === data.rules[0].id),
      'a rule link narrows the page to that rule',
      data.rules[0].title,
    )
  }
  if (first?.sessionId) {
    await open(
      page,
      `/sessions/${encodeURIComponent(first.sessionId)}/detections`,
    )
    await page.screenshot({
      path: shot('feeds-session-detections'),
      fullPage: true,
    })
    const rows = await rowCount(page, 'Sigma detections of this session')
    check(
      rows > 0,
      'the session shows its detections',
      `${rows} rows for ${first.sessionId}`,
    )
  }
  if (first?.eventId) {
    await open(page, `/events/${encodeURIComponent(first.eventId)}/detections`)
    await page.screenshot({
      path: shot('feeds-event-detections'),
      fullPage: true,
    })
    const rows = await rowCount(page, 'Sigma detections of this event')
    check(
      rows > 0,
      'the event shows the rule that matched it',
      `${rows} rows for ${first.eventId}`,
    )
  }
}

// ---- Exploits: EPSS ---------------------------------------------------------------
await open(page, '/?view=threats&section=exploits&range=30d')
await page.screenshot({ path: shot('feeds-exploits-epss'), fullPage: true })
const header = await page
  .getByRole('table', { name: 'Every CVE seen, busiest first' })
  .getByRole('columnheader', { name: 'EPSS' })
  .count()
check(header > 0, 'the CVE table has the EPSS column')

check(pageErrors === 0, 'no page errors', String(pageErrors))
await done(browser)
