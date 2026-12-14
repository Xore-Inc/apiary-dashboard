// Signs the viewer and administrator test accounts in again and rewrites their
// Playwright storage states before the sessions end (APIARY#4079). Run by the
// systemd user timer in scripts/live-session/; the live checks themselves never
// sign in (run.ts only reports a state that is about to expire).
//
//   BASE_URL=<the dashboard> bun e2e/live/session-refresh.ts [--force]
//
// Accounts: files of `username=` / `password=` lines, mode 0600. Nothing secret
// is read from argv or printed: the log carries one line per account, success
// or failure and the session's end. A failure exits 1 and leaves the old state
// in place (the new one is written beside it and renamed over it).
//
// The probe also keeps a session alive: the dashboard re-checks a session at
// Keycloak once its last answer is a minute old (dash#599), and that refresh
// counts as activity for the realm's 1 h SSO idle timeout. The timer runs
// every 30 minutes for that reason (dash#650).
//
// A state whose cookie is still valid is also probed against the dashboard
// (session-probe.ts, dash#565): the session store is memory-only, so a store
// recreate ends every session while the cookies still look valid. A session
// the dashboard no longer knows is refreshed at once. A probe that cannot tell
// (dashboard down, unexpected answer) keeps the cookie's verdict and says so.
//
//   BASE_URL                  required: the dashboard's address
//   STATE_DIR                 default ~/.config/apiary
//   VIEWER_ACCOUNT_FILE       default $STATE_DIR/uitest-account
//   VIEWER_STATE_OUT          default $STATE_DIR/prod-storage-state.json
//   ADMIN_ACCOUNT_FILE        default $STATE_DIR/uitest-admin-account
//   ADMIN_STATE_OUT           default $STATE_DIR/prod-admin-storage-state.json
//   REFRESH_BELOW_MIN         refresh a state that ends within this many minutes (default 360)
//   CHROME_PATH               default /usr/bin/google-chrome
import { chmodSync, existsSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { isoSeconds, sessionExpiry, stateCookies } from './session-expiry.ts'
import { probeSession } from './session-probe.ts'

const env = (name: string, fallback = ''): string =>
  process.env[name]?.trim() || fallback
const base = env('BASE_URL').replace(/\/+$/, '')
if (!base) {
  console.log('BASE_URL is required')
  process.exit(2)
}
const dir = env('STATE_DIR', join(homedir(), '.config', 'apiary'))
const force = process.argv.includes('--force')
const refreshBelow = Number(env('REFRESH_BELOW_MIN', '360')) * 60
const targets = [
  {
    label: 'viewer',
    account: env('VIEWER_ACCOUNT_FILE', join(dir, 'uitest-account')),
    out: env('VIEWER_STATE_OUT', join(dir, 'prod-storage-state.json')),
  },
  {
    label: 'admin',
    account: env('ADMIN_ACCOUNT_FILE', join(dir, 'uitest-admin-account')),
    out: env('ADMIN_STATE_OUT', join(dir, 'prod-admin-storage-state.json')),
  },
]

async function readAccount(
  path: string,
): Promise<{ username: string; password: string }> {
  if (!existsSync(path)) throw new Error('account file missing')
  if (statSync(path).mode & 0o077)
    throw new Error('account file is readable by others (needs mode 0600)')
  const fields = Object.fromEntries(
    (await Bun.file(path).text())
      .split('\n')
      .filter((line) => line.includes('='))
      .map((line) => [
        line.slice(0, line.indexOf('=')).trim(),
        line.slice(line.indexOf('=') + 1).trim(),
      ]),
  )
  if (!fields.username || !fields.password)
    throw new Error('account file needs username= and password= lines')
  return { username: fields.username, password: fields.password }
}

/** One account's sign-in. Returns the session's end (epoch seconds). */
async function refresh(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  target: (typeof targets)[number],
  account: { username: string; password: string },
): Promise<number> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  try {
    const page = await context.newPage()
    await page.goto(`${base}/auth/login`, {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    })
    await page
      .locator('input[name="username"]')
      .fill(account.username, { timeout: 20_000 })
    // The realm's browser flow may be username-first (the password field stays
    // hidden until the username is submitted); handle both forms.
    if (!(await page.locator('input[name="password"]').isVisible())) {
      await page.locator('#kc-login').click()
      await page
        .locator('input[name="password"]')
        .waitFor({ state: 'visible', timeout: 15_000 })
    }
    await page.locator('input[name="password"]').fill(account.password)
    await Promise.all([
      page.waitForURL((url) => url.origin === new URL(base).origin, {
        timeout: 30_000,
      }),
      page.locator('input[name="password"]').press('Enter'),
    ])
    if (new URL(page.url()).pathname.startsWith('/auth'))
      throw new Error('sign-in did not complete')
    const tmp = `${target.out}.tmp-${process.pid}`
    await Bun.write(tmp, JSON.stringify(await context.storageState()), {
      mode: 0o600,
    })
    chmodSync(tmp, 0o600)
    const ends = await sessionExpiry(tmp)
    if (ends === null)
      throw new Error('the signed-in state holds no dashboard session cookie')
    renameSync(tmp, target.out)
    return ends
  } finally {
    await context.close()
  }
}

let failed = false
const now = Date.now() / 1000
const due: typeof targets = []
for (const target of targets) {
  const ends = existsSync(target.out) ? await sessionExpiry(target.out) : null
  if (force || ends === null || ends - now <= refreshBelow) {
    due.push(target)
    continue
  }
  const probe = await probeSession(base, await stateCookies(target.out))
  if (probe.state === 'gone') {
    console.log(
      `${target.label}: cookie valid until ${isoSeconds(ends)} but the dashboard no longer knows the session (${probe.reason}), refreshing`,
    )
    due.push(target)
  } else if (probe.state === 'unknown') {
    console.log(
      `${target.label}: still valid until ${isoSeconds(ends)} by its cookie; server probe inconclusive (${probe.reason}), not refreshed`,
    )
  } else {
    console.log(
      `${target.label}: still valid until ${isoSeconds(ends)} (server confirms), not refreshed`,
    )
  }
}
if (due.length) {
  const browser = await chromium
    .launch({
      executablePath: env('CHROME_PATH', '/usr/bin/google-chrome'),
      args: ['--no-sandbox'],
    })
    .catch(() => null)
  for (const target of due) {
    let account: { username: string; password: string } | undefined
    try {
      if (!browser) throw new Error('browser did not start')
      account = await readAccount(target.account)
      console.log(
        `${target.label}: refreshed, session ends ${isoSeconds(await refresh(browser, target, account))}`,
      )
    } catch (error) {
      failed = true
      // Never let a credential reach the journal, even inside an error message.
      let reason = (error instanceof Error ? error.message : String(error))
        .split('\n')[0]
        .slice(0, 160)
      for (const secret of [account?.username, account?.password])
        if (secret) reason = reason.split(secret).join('***')
      console.log(`${target.label}: FAILED, ${reason}`)
    }
  }
  await browser?.close()
}
process.exit(failed ? 1 : 0)
