// A viewer reads accounts, never passwords (APIARY#3976). With the
// administrator's session the check first collects real captured passwords
// from the pages that show them (an identity's credential pairs, the login
// events); then it opens the same pages, and the other pages a password can
// reach, with the viewer's session and requires that none of those values is
// in anything the browser received (server renders and server-function
// answers), that the account half is still there as `user / [redacted]`, and
// that a password indicator page is refused.
//
//   BETA_URL=… BETA_STORAGE_STATE=<viewer> BETA_ADMIN_STORAGE_STATE=<admin> bun e2e/live/viewer-credentials.ts
import type { BrowserContext, Page } from 'playwright-core'
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  discover,
  done,
  info,
  launch,
  origin,
  requireSession,
  settle,
  shot,
  signedIn,
  SKELETON,
} from './lib'

if (!adminStatePath) {
  console.log(
    'SKIP needs BETA_ADMIN_STORAGE_STATE: the passwords to look for come from the administrator view',
  )
  process.exit(2)
}

const REDACTED = '[redacted]'
/** A probe is a value long and plain enough that finding it means the password itself leaked: no
 * escaping differences between JSON and HTML, and not a word the UI or an account name uses. */
const PROBE = /^[A-Za-z0-9@._!#$%*-]{6,64}$/

/** Everything the browser receives from the dashboard while `visit` runs: documents and server-function answers. */
async function received(
  context: BrowserContext,
  visit: (page: Page) => Promise<void>,
): Promise<string> {
  const bodies: string[] = []
  const page = await context.newPage()
  page.on('response', (response) => {
    if (!response.url().startsWith(origin)) return
    // Static bundles are the app's code, the same for every role: a probe found there is a word, not a leak.
    if (new URL(response.url()).pathname.startsWith('/assets/')) return
    const type = response.headers()['content-type'] ?? ''
    if (
      !/json|html|text|javascript|seroval|event-stream/.test(type) &&
      !response.url().includes('/_serverFn/')
    )
      return
    bodies.push(`\n--- ${response.url()}\n`)
    response.text().then(
      (text) => bodies.push(text),
      () => {},
    )
  })
  await visit(page)
  await settle(page)
  await page.waitForTimeout(1_500)
  await page.close()
  return bodies.join('')
}

const open = async (page: Page, path: string) => {
  await page.goto(base + path, { waitUntil: 'load', timeout: 90_000 })
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 45_000 },
    )
    .catch(() => {})
  await settle(page)
}

/** A value counts as leaked where it stands as a whole value: a JSON string of its own, or the
 * password half of `user / pass` or `user:pass`. Inside a longer word (a domain, an IDS signature
 * that names a Mirai default, an account that happens to equal someone's password) it is not. */
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const standsAlone = (body: string, value: string) =>
  new RegExp(`(?:["\\[:]|/ )${escape(value)}(?:["\\]\\\\])`).test(body)

const browser = await launch()

// 1. Pages to compare, found with the viewer's session.
const viewer = await signedIn(browser)
const finder = await viewer.newPage()
await finder.goto(`${base}/events`, { waitUntil: 'load', timeout: 90_000 })
await requireSession(finder, browser)
const identities = await discover(
  finder,
  '/attackers',
  /^\/identities\/[^/?#]+$/,
  2,
)
const sessions = await discover(
  finder,
  '/events?kind=login',
  /^\/sessions\/[^/?#]+$/,
  2,
)
const events = await discover(
  finder,
  '/events?kind=login',
  /^\/events\/[^/?#]+$/,
  2,
)
await finder.close()
// The identities' indicator pages carry the captured passwords an administrator reads;
// without one the check would prove nothing, so finding none is a failure, not a pass.
check(
  identities.length > 0,
  'attacker identities to compare are listed on /attackers',
  identities.join(', ') || 'none found',
)
const pages = [
  '/events?kind=login',
  '/iocs?kind=credential',
  '/attackers',
  // The overview's credential pairs (admin only) and the credentials page (the
  // admin-only state for a viewer, the captured accounts and passwords for an admin).
  '/?view=behavior',
  '/credentials',
  ...identities.map((p) => `${p}/indicators`),
  ...sessions.map((p) => `${p}/credentials`),
  ...events,
]
info(`pages: ${pages.join(', ')}`)

// 2. The passwords, as the administrator sees them on those pages.
const admin = await adminSignedIn(browser)
const adminBody = await received(admin, async (page) => {
  for (const path of pages) await open(page, path)
})
const pairs = [
  ...adminBody.matchAll(/([^\s"'\\<>]{1,64}) \/ ([^\s"'\\<>]{1,64})/g),
].map((m) => ({ user: m[1], pass: m[2] }))
const fields = [
  ...adminBody.matchAll(
    /\\?"(?:password|canonical_pass|pass)\\?"\s*:\s*\\?"([^"\\]{1,64})\\?"/g,
  ),
].map((m) => m[1])
const accounts = new Set(pairs.map((p) => p.user))
const probes = [...new Set([...pairs.map((p) => p.pass), ...fields])].filter(
  (p) =>
    p !== REDACTED &&
    PROBE.test(p) &&
    !accounts.has(p) &&
    !/^(admin|root|user|guest|password|login)$/i.test(p) &&
    standsAlone(adminBody, p),
)
info(`${probes.length} distinct captured password(s) seen by the administrator`)
check(
  probes.length > 0,
  'the administrator reads captured passwords on these pages',
  `${probes.length} probe value(s)`,
)
await admin.close()

// 3. The same pages, and a password indicator, as the viewer.
const viewerBody = await received(viewer, async (page) => {
  for (const path of pages) await open(page, path)
  await page.screenshot({ path: shot('viewer-last-page'), fullPage: false })
})
const leaked = probes.filter((p) => standsAlone(viewerBody, p))
for (const value of leaked.slice(0, 8)) {
  const at =
    viewerBody.search(
      new RegExp(`(?:["\\[:]|/ )${escape(value)}(?:["\\]\\\\])`),
    ) + 1
  info(
    `leak context on ${leakSite(viewerBody, value)}: …${viewerBody.slice(Math.max(0, at - 90), at).replace(/\s+/g, ' ')}<value>${viewerBody.slice(at + value.length, at + value.length + 40).replace(/\s+/g, ' ')}…`,
  )
}
check(
  leaked.length === 0,
  'no captured password reaches the viewer',
  leaked.length
    ? `${leaked.length} leaked, e.g. on ${leakSite(viewerBody, leaked[0])}`
    : `${probes.length} value(s) absent`,
)
check(
  viewerBody.includes(`/ ${REDACTED}`) || !pairs.length,
  'the viewer still reads the accounts, as user / [redacted]',
)

const refusal = await viewer.newPage()
const probe = probes[0]
if (probe) {
  await open(refusal, `/ioc/password/${encodeURIComponent(probe)}`)
  const text = await refusal.evaluate(() => document.body.innerText)
  check(
    !text.includes(probe) ||
      /administrator|not allowed|forbidden|admin/i.test(text),
    'a password indicator page shows the viewer no password',
    text.slice(0, 120).replace(/\s+/g, ' '),
  )
  await refusal.screenshot({
    path: shot('viewer-password-indicator'),
    fullPage: false,
  })
}
await viewer.close()
await done(browser)

/** The response a leaked value was found in, for the failure line (the value itself is not printed). */
function leakSite(body: string, value: string): string {
  const at = body.indexOf(value)
  const header = body.lastIndexOf('\n--- ', at)
  return header >= 0
    ? body.slice(header + 5, body.indexOf('\n', header + 5)).split('?')[0]
    : 'an unknown response'
}
