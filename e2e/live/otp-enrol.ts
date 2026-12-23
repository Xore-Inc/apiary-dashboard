// Gives a test account its one-time code: signs it in, opens the identity
// provider's own set-up page, stores the secret in the account's 0600 file and
// signs in once more with a code. Run by an operator, once per account:
//
//   BASE_URL=<the dashboard> bun e2e/live/otp-enrol.ts viewer|admin
//
// Works before and after the realm requires a code of every account. The secret
// is stored before it is submitted, as otp_secret_pending=, and becomes
// otp_secret= when the provider accepted it, so an interruption loses nothing.
// Nothing secret is printed. The account's other sessions stay.
//
//   STATE_DIR: where the account files are, default ~/.config/apiary
//   CHROME_PATH: default /usr/bin/google-chrome
import { chromium } from 'playwright-core'
import type { Label } from './accounts.ts'
import {
  enterStateDir,
  readAccount,
  setAccountLines,
  takeCode,
} from './accounts.ts'
import { toBase32 } from './one-time-code.ts'
import type { Account } from './sign-in.ts'
import {
  codeField,
  secretsOf,
  setUpField,
  signIn,
  submitPassword,
} from './sign-in.ts'

const base = (process.env.BASE_URL ?? '').trim().replace(/\/+$/, '')
const label = process.argv[2] as Label
if (!base || !['viewer', 'admin'].includes(label)) {
  console.log('usage: BASE_URL=<the dashboard> otp-enrol.ts viewer|admin')
  process.exit(2)
}

enterStateDir()
let account: Account | undefined
let secret = ''
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
try {
  account = await readAccount(label)
  if (account.otpSecret)
    throw new Error('the account file already has an otp_secret= line')

  const context = await browser.newContext()
  const page = await context.newPage()
  // The dashboard's own sign-in, with the provider's "set up a code" asked for
  // along the way (kc_action). The request shares the context's cookies.
  const start = await context.request.get(`${base}/auth/login`, {
    maxRedirects: 0,
  })
  const location = start.headers().location
  if (!location) throw new Error('the dashboard did not lead to a sign-in')
  const address = new URL(location, base)
  address.searchParams.set('kc_action', 'CONFIGURE_TOTP')
  await page.goto(address.href, { waitUntil: 'domcontentloaded' })
  await submitPassword(page, account)
  if (await page.locator(codeField).isVisible())
    throw new Error('the account has a one-time code already')
  if (!(await page.locator(setUpField).isVisible()))
    throw new Error('the set-up page did not open')

  // The page carries the secret as text; an app is given it in base32.
  secret = toBase32(
    Buffer.from(
      await page.locator('input[name="totpSecret"]').inputValue(),
      'utf8',
    ),
  )
  await setAccountLines(label, { otp_secret_pending: secret })
  const others = page.locator('input[name="logout-sessions"]')
  if (await others.isVisible()) await others.uncheck()
  const name = page.locator('input[name="userLabel"]')
  if (await name.isVisible()) await name.fill('live checks')
  await page.locator(setUpField).fill(await takeCode(label, secret))
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30_000 }),
    page.locator(setUpField).press('Enter'),
  ])
  if (new URL(page.url()).origin !== new URL(base).origin)
    throw new Error('the provider did not accept the code')
  await setAccountLines(label, {
    otp_secret_pending: undefined,
    otp_secret: secret,
  })
  console.log(`${label}: one-time code registered, secret stored`)
  await context.close()

  account = await readAccount(label)
  const again = await browser.newContext()
  const { codeAsked } = await signIn(await again.newPage(), base, account)
  if (!codeAsked) throw new Error('signed in, but no code was asked for')
  console.log(`${label}: signed in with password and code`)
} catch (error) {
  let reason = (error instanceof Error ? error.message : String(error)).split(
    '\n',
  )[0]
  for (const hidden of [...secretsOf(account), secret])
    if (hidden) reason = reason.split(hidden).join('***')
  console.log(`${label}: FAILED, ${reason.slice(0, 200)}`)
  process.exitCode = 1
} finally {
  await browser.close()
}
