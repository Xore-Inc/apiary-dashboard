// Privacy and caching rules by response class, through the deployed edge
// (dash#721), with a viewer's session and, when there is one, an
// administrator's: whatever is answered from a session is never stored by a
// cache, hashed assets stay reusable, every page has its own CSP nonce, and
// one account is never handed the other's page. Only the class of a response
// and the rule are printed: no bodies, cookies or full addresses.
import {
  adminStatePath,
  base,
  check,
  cookieHeader,
  done,
  info,
  launch,
  requireSession,
  signedIn,
  statePath,
} from './lib'

const cookie = await cookieHeader()
const answer = (path: string, withSession = true) =>
  fetch(base + path, {
    redirect: 'manual',
    headers: withSession ? { cookie } : {},
  })

/** What every answer of the app itself has to carry. */
function guarded(label: string, response: Response) {
  const header = (name: string) => response.headers.get(name) ?? ''
  check(
    header('x-content-type-options') === 'nosniff' &&
      header('referrer-policy') !== '' &&
      header('x-frame-options') !== '',
    `${label}: no sniffing, a referrer policy and a frame rule`,
  )
  check(
    header('cf-cache-status') !== 'HIT',
    `${label}: not answered from a shared cache`,
    header('cf-cache-status') || 'no cache header',
  )
}

const unstored = (response: Response) =>
  /\bno-store\b/.test(response.headers.get('cache-control') ?? '')

for (const [label, path, withSession] of [
  ['page', '/events', true],
  ['page without a session', '/events', false],
  ['missing page', '/no-such-page', true],
  ['share view', '/shared/not-a-share', false],
  ['sign-in redirect', '/auth/login', false],
  ['export refused', '/api/export/events.csv', false],
  ['attachment', '/api/export/events.csv?since=1h', true],
  ['refused artifact', '/api/artifact/x/y/z', true],
  ['missing asset', '/assets/not-there.js', false],
  ['health probe', '/healthz', false],
  ['metrics', '/metrics', false],
] as const) {
  const response = await answer(path, withSession)
  guarded(label, response)
  check(
    unstored(response),
    `${label}: never stored`,
    `${response.status} ${response.headers.get('cache-control') ?? 'no cache-control'}`,
  )
  await response.body?.cancel()
}

// Two loads of one page: each its own nonce, the one its scripts carry.
const nonces: string[] = []
let asset = ''
for (let i = 0; i < 2; i++) {
  const response = await answer('/events')
  const policy = response.headers.get('content-security-policy') ?? ''
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1] ?? ''
  const html = await response.text()
  check(
    nonce !== '' && html.includes(`nonce="${nonce}"`),
    `page load ${i + 1}: its scripts carry the policy's nonce`,
  )
  nonces.push(nonce)
  asset = /\/assets\/[\w.-]+\.js/.exec(html)?.[0] ?? ''
}
check(nonces[0] !== nonces[1], 'two loads have two nonces')

const file = await answer(asset, false)
check(
  /max-age=31536000.*immutable/.test(file.headers.get('cache-control') ?? ''),
  'hashed asset: reusable for good',
  file.headers.get('cache-control') ?? 'none',
)
await file.body?.cancel()

// A server function, as the page itself calls it.
const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()
const functions: string[] = []
page.on('response', (response) => {
  if (new URL(response.url()).pathname.startsWith('/_serverFn/'))
    functions.push(response.headers()['cache-control'] ?? '')
})
await page.goto(`${base}/`, { waitUntil: 'load' })
await requireSession(page, browser)
await page.getByRole('link', { name: 'Alerts', exact: true }).first().click()
await page.waitForTimeout(5_000)
check(
  functions.length > 0 && functions.every((rule) => /no-store/.test(rule)),
  'server functions: never stored',
  `${functions.length} answers`,
)

// Two sessions side by side: the server's own HTML names its account only.
if (adminStatePath) {
  const account = async (state: string) => {
    const own = await browser.newContext({
      storageState: state,
      javaScriptEnabled: false,
    })
    const rendered = await own.newPage()
    await rendered.goto(`${base}/events`, { waitUntil: 'domcontentloaded' })
    const name = await rendered
      .locator('button[aria-haspopup="menu"]', { hasText: /\S/ })
      .last()
      .innerText()
    await own.close()
    return name.trim()
  }
  const seen = [
    await account(statePath),
    await account(adminStatePath),
    await account(statePath),
  ]
  check(
    seen[0] !== '' && seen[0] === seen[2] && seen[1] !== seen[0],
    'two sessions: each is rendered for its own account',
  )
} else info('no administrator session: the two-session check is skipped')

await done(browser)
