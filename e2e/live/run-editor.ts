// The run editor as a page inside the shell (apiary-dashboard#676), as an
// administrator. Read-only: nothing is queued.
//
//   BETA_URL=… BETA_STORAGE_STATE=… BETA_ADMIN_STORAGE_STATE=… bun e2e/live/run-editor.ts
//
// Entry points: the New analysis page (an address, a captured sample), the
// payload list and the analysis results with their filters, and an old
// `?new=true` link. The address never shows in the URL, the history state or
// the browser's storage; Cancel and Back return to where it was opened; what
// was entered survives the Simple / Pro switch and asks before it is dropped;
// a reload says what must be chosen again; the shell stays the same document
// and nothing covers the page; a phone and 200% zoom do not scroll sideways.
import {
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
} from './lib'
import { editorOf, toPro, toSimple } from './run-dialog-lib'

if (!adminStatePath) {
  info(
    'run-editor: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
  process.exit(0)
}
const ADDRESS = 'https://example.com/run-editor-check'
const LISTS = [
  '/payloads?kind=elf',
  '/payload-workbench/results?runs=all',
  '/payload-workbench/results/all?status=failed',
  '/payload-workbench/results/sandbox?status=failed',
]

const browser = await launch()
const context = await adminSignedIn(browser)
const page = await context.newPage()
const editor = editorOf(page)
const open = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await requireSession(page, browser)
  await settle(page, 15_000)
}
const at = () => {
  const url = new URL(page.url())
  return url.pathname + url.search
}
const shown = () =>
  editor.waitFor({ timeout: 20_000 }).then(
    () => true,
    () => false,
  )
const asks = page.getByRole('heading', { name: 'Discard this setup?' })

await open('/analysis/new')
await page.evaluate(() => {
  ;(window as unknown as { sameDocument?: true }).sameDocument = true
})
await page.getByLabel('Address', { exact: true }).fill(ADDRESS)
await page.getByRole('button', { name: 'Analyze URL' }).click()
check(await shown(), 'an address opens the editor')
check(at() === '/analysis/new?edit=url', 'the URL names the kind only', at())
const stored = await page.evaluate(() =>
  JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }]),
)
check(
  !stored.includes('run-editor-check'),
  'the address is not stored in the browser',
)
const field = editor.getByLabel('Address').first()
check((await field.inputValue()) === ADDRESS, 'the editor has the address')
check(
  (await page.locator('dialog[open]').count()) === 0 &&
    (await page.getByRole('navigation').first().isVisible()),
  'the shell stays and nothing covers the page',
)
await toPro(editor)
await page.screenshot({ path: shot('run-editor-pro'), fullPage: true })
await field.fill(`${ADDRESS}/2`)
await toSimple(editor)
check(
  (await field.inputValue()) === `${ADDRESS}/2`,
  'an edit survives the Simple / Pro switch',
)
await page.goBack()
check(
  await asks.waitFor({ timeout: 5000 }).then(
    () => true,
    () => false,
  ),
  'Back asks before the edit is dropped',
)
await page.getByRole('button', { name: 'Discard', exact: true }).click()
await editor.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {})
check(at() === '/analysis/new', 'Back returns to the choice', at())
check(
  await page.evaluate(
    () => (window as unknown as { sameDocument?: true }).sameDocument === true,
  ),
  'the page was never loaded again',
)

for (const list of LISTS) {
  await open(list)
  await page.getByRole('link', { name: 'New analysis run' }).first().click()
  check(await shown(), `${list}: opens the editor`)
  await page.getByRole('link', { name: 'Cancel' }).click()
  await page
    .waitForURL((url) => url.pathname !== '/analysis/new', { timeout: 15_000 })
    .catch(() => {})
  check(at() === list, `${list}: Cancel returns to it as it was`, at())
}

await open('/payload-workbench/results/all?status=failed&new=true')
check(await shown(), 'an old ?new=true link opens the editor')
check(
  new URL(page.url()).searchParams.get('back') ===
    '/payload-workbench/results/all?status=failed',
  'and keeps the way back to the filtered list',
  at(),
)

await open('/analysis/new?edit=url')
check(
  await page.getByText('Choose what to analyze again').isVisible(),
  'a reload says what must be given again',
)

for (const [name, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['200% zoom', { width: 640, height: 400 }],
] as const) {
  await page.setViewportSize(viewport)
  await open('/analysis/new?edit=url')
  await toPro(editor)
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  check(over <= 1, `${name}: no sideways scroll`, `${over}px`)
  const run = page.getByRole('button', { name: 'Run analysis' })
  check(await run.isVisible(), `${name}: the submit area is on screen`)
  await editor.getByLabel('Address').first().focus()
  check(
    await editor.getByLabel('Address').first().isVisible(),
    `${name}: the first field can be reached`,
  )
  await page.screenshot({ path: shot(`run-editor-${name.slice(0, 5)}`) })
}
await done(browser)
