// The full-record fixes (dash#357 and #358), against the live dashboard.
//
// Event: a Suricata event whose stored record carries its captured packet
// (PACKET_EVENT, found in the live data by run.ts) shows the decoded packet
// bytes (hex and printable) on the Overview, and the Raw tab holds the complete
// stored document, the packet's base64 included. What the pages must show is
// read from the event's own record (getEventDetail), not written down here:
// a fixed event ages out of the index.
//
// Payload picker: the analysis dialog opened from a payload's own page keeps
// that sample selected and passes its first step (no "Pick a captured payload
// to analyze."), and the picker finds a sample by typing part of its hash, by
// kind in any case. The check never queues a run: it stops at the picker.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/run.ts
//   ONLY=records bun e2e/live/run.ts
import { editorOf } from './run-dialog-lib'
import type { Page } from 'playwright-core'
import {
  SKELETON,
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  fail,
  info,
  launch,
  readServerFn,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const EVENT = process.env.PACKET_EVENT?.trim() || ''
const PAYLOAD =
  '12013662c71da69de977c04cd7021f13a70cf7bed4ca6c82acbc100464d4b0ef'
const PAYLOAD_KIND = 'Linux ELF executable'

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()
const pageErrors: string[] = []
page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))

async function settledPage(label: string) {
  const t = Date.now()
  try {
    await page.waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    check(true, `${label}: loaded`, `${Date.now() - t} ms`)
  } catch {
    fail(label, `${await page.locator(SKELETON).count()} skeletons after 60 s`)
  }
}

// ---- Event -----------------------------------------------------------------
if (!EVENT)
  fail(
    'event',
    'PACKET_EVENT is unset and no Suricata event with a captured packet was found',
  )
else {
  await page.goto(`${base}/events/${EVENT}`, { waitUntil: 'domcontentloaded' })
  await requireSession(page, browser)
  await settledPage('event overview')
  // The oracle: the event's stored record, read through the dashboard's own server function.
  const stored = JSON.stringify(
    await readServerFn(page, 'getEventDetail', EVENT),
  )
  const b64 = stored.match(/"packet":"([A-Za-z0-9+/=]+)"/)?.[1] ?? ''
  const at = stored.match(/"@timestamp":"([^"]+)"/)?.[1] ?? ''
  const bytes = Buffer.from(b64, 'base64')
  const hex = [...bytes.subarray(0, 16)].map((b) =>
    b.toString(16).padStart(2, '0'),
  )
  const firstRow =
    `${hex.slice(0, 8).join(' ')}  ${hex.slice(8).join(' ')}`.trim()
  info(`event ${EVENT}: ${bytes.length} packet bytes, @timestamp ${at}`)
  const overview = (await page.textContent('body')) ?? ''
  check(
    bytes.length > 0 &&
      overview.includes(`Packet capture · ${bytes.length} bytes`),
    'event: packet capture section names the captured packet',
    `Packet capture · ${bytes.length} bytes`,
  )
  check(
    bytes.length > 0 && overview.includes(firstRow),
    'event: hex dump shows the decoded packet bytes',
    firstRow,
  )
  check(
    !overview.includes('full record on the event page'),
    'event: the summary no longer points at a page that does not show the bytes',
  )
  await page.screenshot({
    path: shot('event-overview-captured-bytes'),
    fullPage: true,
  })

  await page.goto(`${base}/events/${EVENT}/raw`, {
    waitUntil: 'domcontentloaded',
  })
  await settledPage('event raw tab')
  const raw = (await page.textContent('body')) ?? ''
  check(
    b64 !== '' && raw.includes(`"packet": "${b64}"`),
    'event raw: the complete stored record shows the packet field',
    'suricata.eve.packet',
  )
  check(
    at !== '' && raw.includes(`"@timestamp": "${at}"`),
    'event raw: the stored @timestamp is in the record',
    at,
  )
  await page.screenshot({ path: shot('event-raw-record'), fullPage: true })
}

// ---- Payload picker --------------------------------------------------------
// The analysis dialog is administrator-only on both pages that open it
// (PayloadBlocks and the payload index use useIsAdmin). The viewer session
// cannot reach it: the picker runs in the administrator's session only, when
// BETA_ADMIN_STORAGE_STATE names one, and is skipped otherwise.
if (!adminStatePath) {
  info(
    'picker: SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE to run it)',
  )
} else {
  const adminContext = await adminSignedIn(browser)
  const adminPage = await adminContext.newPage()
  adminPage.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 160)))
  await adminPage.goto(`${base}/payloads/${PAYLOAD}`, {
    waitUntil: 'domcontentloaded',
  })
  await requireSession(adminPage, browser)
  await settledPageOf(adminPage, 'admin payload page')
  if (
    (await adminPage
      .getByRole('button', { name: 'Operator actions' })
      .count()) === 0
  ) {
    fail(
      'picker',
      'administrator session shows no Operator actions: it is not an administrator',
    )
  } else {
    await pickerChecks(adminPage)
  }
  await adminContext.close()
}

async function settledPageOf(target: Page, label: string) {
  try {
    await target.waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    check(true, `${label}: loaded`)
  } catch {
    fail(
      label,
      `${await target.locator(SKELETON).count()} skeletons after 60 s`,
    )
  }
}

async function pickerChecks(target: Page) {
  await target.getByRole('button', { name: 'Operator actions' }).click()
  // The visible menu only: the right-click menu on the same control keeps its items in the DOM.
  await target
    .locator('[role="menu"]:visible')
    .getByText('New analysis run', { exact: false })
    .first()
    .click()
  const dialog = editorOf(target)
  await dialog.waitFor({ timeout: 30_000 })
  await dialog.getByText(PAYLOAD_KIND).first().waitFor({ timeout: 30_000 })
  const opened = (await dialog.textContent()) ?? ''
  check(
    opened.includes(PAYLOAD.slice(0, 16)),
    'picker: opened from the payload page, its sample is selected',
  )
  await target
    .waitForFunction(
      () =>
        !/Reading the analyzers|Reading the sample/.test(
          document.querySelector('[role="main"]')?.textContent ?? '',
        ),
      null,
      { timeout: 45_000 },
    )
    .catch(() => {})
  const stepped = (await dialog.textContent()) ?? ''
  check(
    !stepped.includes('Pick a captured sample to analyze.'),
    'picker: the deep-linked sample is the target, no further pick needed',
  )
  check(
    stepped.includes('What to run'),
    'picker: Simple mode shows what to run beside the target',
  )

  // Search the whole inventory by a hash prefix and by kind.
  await dialog.locator('button', { hasText: PAYLOAD_KIND }).first().click()
  const search = target.getByPlaceholder(
    'Hash prefix, kind, platform, MIME type, source',
  )
  await search.waitFor({ timeout: 15_000 })
  await search.fill('elf')
  await target.waitForTimeout(1500)
  await settle(target)
  const byKind = (await target.textContent('body')) ?? ''
  check(
    byKind.includes(PAYLOAD.slice(0, 16)),
    'picker: typing a kind (case-insensitive) finds the sample',
    'elf',
  )
  await search.fill('12013662c')
  await target.waitForTimeout(1500)
  await settle(target)
  const byPrefix = (await target.textContent('body')) ?? ''
  check(
    byPrefix.includes(PAYLOAD.slice(0, 16)) && byPrefix.includes('found'),
    'picker: typing a hash prefix finds the sample',
    '12013662c',
  )
  await target.screenshot({
    path: shot('payload-picker-search'),
    fullPage: true,
  })
  // Close without queuing: Escape out of the picker, then away from the editor.
  await target.keyboard.press('Escape')
  await target.goBack()
}

info(`page errors=${pageErrors.length}`)
for (const e of pageErrors) fail('uncaught page error', e)
await done(browser)
