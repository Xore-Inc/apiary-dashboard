// Analysis results, one tab at a time (APIARY#4091): each analyzer tab lists the
// runs of its kind in the range, the tab's count (the badge) is every run of
// it, the table lists the first page of them (the backend pages by cursor,
// PAGE_SIZE rows at a time, dash#579), and the known runs are there. The
// default range is All time.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/results-tabs.ts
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

// The fewest runs each tab must list, from the runs on record (a floor, not the total).
// Workbench runs are their owner's: these floors are the administrator's runs, checked as the administrator.
const FLOOR: Record<string, { label: string; min: number }> = {
  // The deterministic runs of the administrator's own workbench; one more belongs to another account, which owner scoping keeps out of this list.
  static: { label: 'Static analysis', min: 4 },
  sandbox: { label: 'Sandbox', min: 1 },
  cape: { label: 'CAPE', min: 4 },
  ghidra: { label: 'Ghidra', min: 2 },
  revdeck: { label: 'RevDeck', min: 1 },
}

// The backend's page size for the runs list (analysis_runs.rs, dash#579).
const PAGE_SIZE = 50

const browser = await launch()
const roles: Array<{
  role: string
  context: Awaited<ReturnType<typeof signedIn>>
  floors: boolean
}> = [{ role: 'viewer', context: await signedIn(browser), floors: false }]
if (adminStatePath)
  roles.push({
    role: 'admin',
    context: await adminSignedIn(browser),
    floors: true,
  })
else
  info(
    'results-tabs: admin pass SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE)',
  )

// The tab's badge is "Label (count)" in the view tabs.
const badgeOf = (text: string, label: string): number | undefined => {
  const match = text.match(
    new RegExp(
      `${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(([\\d,]+)\\)`,
    ),
  )
  return match ? Number(match[1].replace(/,/g, '')) : undefined
}

for (const { role, context, floors } of roles) {
  const page = await context.newPage()
  for (const [tab, { label, min }] of Object.entries(FLOOR)) {
    await page.goto(`${base}/payload-workbench/results/${tab}`, {
      waitUntil: 'load',
      timeout: 90_000,
    })
    await settle(page, 20_000)
    await requireSession(page, browser)
    const text = await page.evaluate(() => document.body.innerText)
    const errorTitle = ERROR_TITLES.find((title) => text.includes(title))
    check(!errorTitle, `${role}: ${label} tab loads`, errorTitle ?? '')
    const badge = badgeOf(text, label)
    if (floors)
      check(
        badge !== undefined && badge >= min,
        `${role}: ${label} counts at least ${min} runs`,
        `badge=${badge}`,
      )
    // The rows the tab lists: the body rows of its runs table, or none when it says so.
    const table = page.getByRole('table', { name: `${label} runs` })
    const rows =
      (await table.count()) > 0 ? (await table.getByRole('row').count()) - 1 : 0
    check(
      badge !== undefined && rows === Math.min(badge, PAGE_SIZE),
      `${role}: ${label} lists the first page of the runs its badge counts`,
      `badge=${badge} rows=${rows} page size=${PAGE_SIZE}`,
    )
    info(`${role} ${label}: ${rows} run rows, badge ${badge}`)
    await page.screenshot({
      path: shot(`${role}-results-${tab}`),
      fullPage: true,
    })
  }
  await page.close()
}

await done(browser)
