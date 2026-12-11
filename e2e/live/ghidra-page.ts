// The Ghidra result page, for a sample whose file is in the store and for one
// whose file is not (APIARY#4078).
//
// 12013662… is the control: a captured payload with an inventory row. 93a2085a…
// was analysed and its file later left the store, so only its analysis records
// remain; the payload page used to answer "No captured payload has this hash"
// for it and never rendered the Ghidra tab. Now it renders every Ghidra section
// and says, in a banner, that the sample file is not in the store.
//
// Run as the viewer, and as the administrator when BETA_ADMIN_STORAGE_STATE is
// set. Nothing is written.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [BETA_ADMIN_STORAGE_STATE=…] bun e2e/live/ghidra-page.ts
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

const CONTROL =
  '12013662c71da69de977c04cd7021f13a70cf7bed4ca6c82acbc100464d4b0ef'
const ABSENT =
  '93a2085abb0cfde3f51f4df0712da0336af0e8d95c9e6fda7420b2b39f0facf3'
const ABSENT_FUNCTIONS = '225'
const NOT_FOUND = ['Nothing to show', 'No captured payload has this hash']
const BANNER = 'Sample file not in the store'
const SECTIONS = ['overview', 'code', 'data', 'deepdive', 'raw'] as const
// Captured samples with a completed Rev·Deck run (queued through the GPU queue, APIARY#4078): the RevDeck tab shows the answer.
const REVDECK_RUNS = [
  'a01dd85eb566e3389cc31404253baebabfd79a294caeafb1bdba24756a623e1e',
  CONTROL,
]

const browser = await launch()
const roles: Array<{
  role: string
  context: Awaited<ReturnType<typeof signedIn>>
}> = [{ role: 'viewer', context: await signedIn(browser) }]
if (adminStatePath)
  roles.push({ role: 'admin', context: await adminSignedIn(browser) })
else
  info(
    'ghidra-page: admin pass SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE)',
  )

for (const { role, context } of roles) {
  const page = await context.newPage()
  for (const [label, hash, stored] of [
    ['control', CONTROL, true],
    ['file not in the store', ABSENT, false],
  ] as const) {
    for (const section of SECTIONS) {
      await page.goto(
        `${base}/payloads/${hash}/ghidra${section === 'overview' ? '' : `?section=${section}`}`,
        { waitUntil: 'load', timeout: 90_000 },
      )
      await settle(page, 25_000)
      await requireSession(page, browser)
      const text = await page.evaluate(() => document.body.innerText)
      const errorTitle = ERROR_TITLES.find((title) => text.includes(title))
      const missing = NOT_FOUND.find((phrase) => text.includes(phrase))
      const name = `${role}: ${label}, Ghidra ${section}`
      check(
        !errorTitle && !missing,
        `${name} renders`,
        errorTitle ?? missing ?? '',
      )
      check(
        text.includes(BANNER) === !stored,
        `${name} ${stored ? 'has no' : 'carries the'} "${BANNER}" note`,
      )
      if (section === 'overview') {
        check(
          text.includes('Functions found'),
          `${name} lists the functions found`,
        )
        if (!stored)
          check(
            text.includes(ABSENT_FUNCTIONS),
            `${name} counts ${ABSENT_FUNCTIONS} functions`,
          )
        await page.screenshot({
          path: shot(`${role}-${stored ? 'control' : 'absent'}-ghidra`),
          fullPage: true,
        })
      }
    }
  }
  // The legacy address redirects to the payload page and lands on the same tab.
  await page.goto(`${base}/ghidra/${ABSENT}`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 25_000)
  await requireSession(page, browser)
  check(
    new URL(page.url()).pathname === `/payloads/${ABSENT}/ghidra`,
    `${role}: /ghidra/<sha> lands on the payload's Ghidra tab`,
    new URL(page.url()).pathname,
  )
  const text = await page.evaluate(() => document.body.innerText)
  check(
    !NOT_FOUND.some((phrase) => text.includes(phrase)),
    `${role}: the redirected page renders the analysis`,
  )
  // Every other tab of an analysis-only payload loads too (none of them may fall back to not-found).
  for (const tab of [
    '',
    '/static',
    '/indicators',
    '/revdeck',
    '/cape',
    '/sandbox',
  ]) {
    await page.goto(`${base}/payloads/${ABSENT}${tab}`, {
      waitUntil: 'load',
      timeout: 90_000,
    })
    await settle(page, 25_000)
    const body = await page.evaluate(() => document.body.innerText)
    const bad =
      ERROR_TITLES.find((title) => body.includes(title)) ??
      NOT_FOUND.find((phrase) => body.includes(phrase))
    check(
      !bad,
      `${role}: file not in the store, tab ${tab || 'overview'} renders`,
      bad ?? '',
    )
  }
  // The payload page's RevDeck tab renders a real run: the answer, not "has not analyzed" and not the error screen.
  for (const sample of REVDECK_RUNS) {
    await page.goto(`${base}/payloads/${sample}/revdeck`, {
      waitUntil: 'load',
      timeout: 90_000,
    })
    await settle(page, 25_000)
    const rd = await page.evaluate(() => document.body.innerText)
    const rdError =
      ERROR_TITLES.find((title) => rd.includes(title)) ??
      (rd.includes('This page failed to load')
        ? 'This page failed to load'
        : undefined)
    check(
      !rdError && !rd.includes('RevDeck has not analyzed this sample'),
      `${role}: the RevDeck tab of ${sample.slice(0, 8)}… renders its completed run`,
      rdError ?? '',
    )
    check(
      /tool calls/.test(rd) && /complete/i.test(rd),
      `${role}: ${sample.slice(0, 8)}… RevDeck tab shows the status and tool-call count`,
    )
  }
  await page.close()
}

await done(browser)
