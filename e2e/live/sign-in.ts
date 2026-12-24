// Signs a test account in at the identity provider, with a one-time code when
// the provider asks for one. Used by session-refresh.ts and otp-enrol.ts; the
// live checks themselves never sign in. Everything is handed in: this file
// opens no file and reads no setting.
import type { Page } from 'playwright-core'

export type Account = {
  username: string
  password: string
  /** base32, absent while the account has no one-time code. */
  otpSecret?: string
  /** A code of this secret that was not used before. */
  takeCode: (secret: string) => Promise<string>
}

export const secretsOf = (account?: Account): string[] =>
  [account?.username, account?.password, account?.otpSecret].filter(
    (value): value is string => !!value,
  )

export const passwordField = 'input[name="password"]'
export const codeField = 'input[name="otp"]'
export const setUpField = 'input[name="totp"]'

/** Fills in user name and password on the provider's page and submits them. */
export async function submitPassword(
  page: Page,
  account: Account,
): Promise<void> {
  await page
    .locator('input[name="username"]')
    .fill(account.username, { timeout: 20_000 })
  // The realm's browser flow may be username-first (the password field stays
  // hidden until the username is submitted); handle both forms.
  if (!(await page.locator(passwordField).isVisible())) {
    await page.locator('#kc-login').click()
    await page
      .locator(passwordField)
      .waitFor({ state: 'visible', timeout: 15_000 })
  }
  await page.locator(passwordField).fill(account.password)
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30_000 }),
    page.locator(passwordField).press('Enter'),
  ])
}

/** The whole sign-in, from the dashboard and back to it. Says whether a
 * one-time code was asked for. */
export async function signIn(
  page: Page,
  base: string,
  account: Account,
): Promise<{ codeAsked: boolean }> {
  const { origin } = new URL(base)
  const back = () => new URL(page.url()).origin === origin
  await page.goto(`${base}/auth/login`, {
    waitUntil: 'domcontentloaded',
    timeout: 30_000,
  })
  await submitPassword(page, account)
  let codeAsked = false
  if (!back()) {
    if (await page.locator(setUpField).isVisible())
      throw new Error(
        'the account has to set up a one-time code first (otp-enrol.ts)',
      )
    if (await page.locator(codeField).isVisible()) {
      codeAsked = true
      if (!account.otpSecret)
        throw new Error(
          'a one-time code is asked for and the account file has no otp_secret= line',
        )
      await page
        .locator(codeField)
        .fill(await account.takeCode(account.otpSecret))
      await Promise.all([
        page.waitForNavigation({
          waitUntil: 'domcontentloaded',
          timeout: 30_000,
        }),
        page.locator(codeField).press('Enter'),
      ])
      // One attempt only: wrong codes count towards the realm's lockout.
      if (!back()) throw new Error('the one-time code was not accepted')
    } else throw new Error('user name or password was not accepted')
  }
  if (new URL(page.url()).pathname.startsWith('/auth'))
    throw new Error('sign-in did not complete')
  return { codeAsked }
}
