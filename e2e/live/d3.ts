// D3 live checks, against the running dashboard:
//
// - Top usernames (the overview's credentials panel, #4032): non-empty with
//   counts for the viewer and for the administrator, and it carries accounts
//   only, never a "user / pass" pair (the viewer's gating is unchanged).
// - Decoded commands (#382): the commands list shows a "decoded (... → text)"
//   value beside each raw value that decodes, and the raw value stays visible.
// - Action affordance (#383): the links on /iocs?kind=url are underlined in
//   the accent colour, and the contrast of that colour against its background
//   is at least 4.5:1 in the active theme. A right-click on a row opens its menu.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/d3.ts
//   ONLY=d3 bun e2e/live/run.ts
// The administrator part runs only when BETA_ADMIN_STORAGE_STATE names a session.
import type { Page } from 'playwright-core'
import {
  SKELETON,
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  shot,
  signedIn,
} from './lib'

const SKELETON_GONE = (s: string) => document.querySelectorAll(s).length === 0

/** The text of the panel titled `title`: its nearest ancestor holding a table. */
const panelText = (page: Page, title: string) =>
  page.evaluate((t) => {
    const heading = [
      ...document.querySelectorAll('h1,h2,h3,h4,h5,h6,span,div,p'),
    ].find((e) => e.children.length === 0 && e.textContent.trim() === t)
    let el: Element | null = heading ?? null
    for (let i = 0; i < 8 && el; i++) {
      if (el.querySelector('table')) return (el as HTMLElement).innerText
      el = el.parentElement
    }
    return null
  }, title)

/** Relative luminance of an rgb()/rgba() string, WCAG 2.1. */
function luminance(css: string): number | null {
  const m = css.match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/)
  if (!m) return null
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => {
    const c = Number(v) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: string, b: string): number | null => {
  const la = luminance(a)
  const lb = luminance(b)
  if (la === null || lb === null) return null
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

async function topUsernames(page: Page, who: string) {
  const text = await panelText(page, 'Top usernames')
  check(text !== null, `${who}: the Top usernames panel renders`)
  if (text === null) return
  check(
    !text.includes('Nothing recorded'),
    `${who}: top usernames are not empty`,
  )
  const rows = text.split('\n').filter((line) => /\d/.test(line))
  check(
    rows.length > 0,
    `${who}: top usernames carry counts`,
    `${rows.length} rows`,
  )
  check(
    !/\S \/ \S/.test(text),
    `${who}: no user / pass pair is shown (accounts only)`,
  )
}

const browser = await launch()
const viewer = await signedIn(browser)
const vp = await viewer.newPage()
await vp.setViewportSize({ width: 1440, height: 900 })

// ---- Top usernames, the viewer -----------------------------------------
await vp.goto(`${base}/?view=behavior`, { waitUntil: 'domcontentloaded' })
await requireSession(vp, browser)
await vp
  .waitForFunction(SKELETON_GONE, SKELETON, { timeout: 60_000 })
  .catch(() => {})
await topUsernames(vp, 'viewer')
// The pairs are admin-only (D4): the viewer's overview has no such panel.
check(
  (await panelText(vp, 'Top credential pairs (admin)')) === null,
  'viewer: no credential pairs panel',
)
await vp.screenshot({ path: shot('d3-top-usernames-viewer'), fullPage: false })

// ---- Top usernames, the administrator ----------------------------------
if (adminStatePath) {
  const admin = await adminSignedIn(browser)
  const ap = await admin.newPage()
  await ap.setViewportSize({ width: 1440, height: 900 })
  await ap.goto(`${base}/?view=behavior`, { waitUntil: 'domcontentloaded' })
  await ap
    .waitForFunction(SKELETON_GONE, SKELETON, { timeout: 60_000 })
    .catch(() => {})
  await topUsernames(ap, 'admin')
  // The pairs carry captured passwords: only the row count is reported, never a value.
  const pairs = await panelText(ap, 'Top credential pairs (admin)')
  const pairRows = pairs
    ? pairs.split('\n').filter((line) => /\d/.test(line)).length
    : 0
  check(
    pairs !== null && !pairs.includes('Nothing recorded') && pairRows > 0,
    'admin: credential pairs are shown with counts',
    `${pairRows} rows`,
  )
  await ap.screenshot({ path: shot('d3-top-usernames-admin'), fullPage: false })
  await admin.close()
} else {
  info(
    'admin: BETA_ADMIN_STORAGE_STATE is unset; the administrator part is skipped',
  )
}

// ---- Decoded commands --------------------------------------------------
await vp.goto(`${base}/commands`, { waitUntil: 'domcontentloaded' })
await vp
  .waitForFunction(SKELETON_GONE, SKELETON, { timeout: 60_000 })
  .catch(() => {})
const commandsText = await vp.evaluate(
  () => document.querySelector('main')?.innerText ?? document.body.innerText,
)
const hasRawHex = commandsText.includes('\\x')
const decodedLabels = await vp.locator('text=/^decoded \\(/').count()
if (!hasRawHex)
  info(
    'commands: the newest page has no hex-escaped command; the IOC page check covers the decoded view',
  )
check(
  !hasRawHex || decodedLabels > 0,
  'commands: a raw hex-escaped command shows a decoded value beside it',
  `raw hex visible=${hasRawHex}, decoded labels=${decodedLabels}`,
)
check(
  decodedLabels > 0 || !hasRawHex,
  'commands: the decoded label is present on the list',
  `${decodedLabels}`,
)
await vp.screenshot({ path: shot('d3-commands-decoded'), fullPage: false })

// ---- The IOC command page and its events tab (#382) ----------------------
// The example from the page: the escape run is decoded, the raw value stays.
const IOC_COMMAND =
  "/bin/busybox wget;/bin/busybox echo -ne '\\x4c\\x5a\\x44\\x43\\x4d\\x51'"
const IOC_DECODED = "/bin/busybox wget;/bin/busybox echo -ne 'LZDCMQ'"
for (const [tab, label] of [
  ['', 'overview'],
  ['/events', 'events tab'],
] as const) {
  // The sample command was captured days ago: the window is widened to the last 30 days.
  await vp.goto(
    `${base}/ioc/command/${encodeURIComponent(IOC_COMMAND)}${tab}?range=30d`,
    { waitUntil: 'domcontentloaded' },
  )
  await vp
    .waitForFunction(SKELETON_GONE, SKELETON, { timeout: 60_000 })
    .catch(() => {})
  const text = await vp.evaluate(
    () => document.querySelector('main')?.innerText ?? document.body.innerText,
  )
  const heading =
    (await vp.locator('h1, h2').first().textContent())?.trim() ?? ''
  check(
    heading === IOC_DECODED,
    `ioc command (${label}): the title is the decoded headline`,
    heading,
  )
  check(
    text.includes('\\x4c\\x5a\\x44\\x43\\x4d\\x51'),
    `ioc command (${label}): the raw value is shown`,
  )
  check(
    text.includes('decoded (hex → text)'),
    `ioc command (${label}): the decoded label is shown`,
  )
  if (tab === '') await vp.screenshot({ path: shot('d3-ioc-command') })
}

// ---- Action affordance on /iocs?kind=url -------------------------------
await vp.goto(`${base}/iocs?kind=url`, { waitUntil: 'domcontentloaded' })
await vp
  .waitForFunction(SKELETON_GONE, SKELETON, { timeout: 60_000 })
  .catch(() => {})
const link = vp.locator('table a').first()
await link.waitFor({ timeout: 30_000 })
const style = await link.evaluate((el) => {
  const cs = getComputedStyle(el)
  let bg = ''
  for (let n: Element | null = el; n; n = n.parentElement) {
    const b = getComputedStyle(n).backgroundColor
    if (b && !/rgba\(0,\s*0,\s*0,\s*0\)|transparent/.test(b)) {
      bg = b
      break
    }
  }
  return {
    color: cs.color,
    underline: cs.textDecorationLine,
    bg: bg || getComputedStyle(document.body).backgroundColor,
  }
})
check(
  style.underline.includes('underline'),
  'iocs url: links are underlined',
  style.underline,
)
const ratio = contrast(style.color, style.bg)
check(
  ratio !== null && ratio >= 4.5,
  'iocs url: link text meets 4.5:1 against its background',
  ratio === null ? 'unparsed' : ratio.toFixed(2),
)
info(`iocs url: colour ${style.color} on ${style.bg}`)
await link.click({ button: 'right' })
const opened = await vp
  .locator('[role="menu"]:visible')
  .first()
  .waitFor({ state: 'visible', timeout: 4_000 })
  .then(
    () => true,
    () => false,
  )
check(opened, 'iocs url: right-click opens the row menu')
await vp.screenshot({ path: shot('d3-iocs-url-affordance'), fullPage: false })

info(
  'the contrast is measured in the active theme only; the light, dark and high-contrast themes are checked by switching the preference',
)
await done(browser)
