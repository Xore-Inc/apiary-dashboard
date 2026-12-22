// The automation-profile editor (dash#652, #661), as an administrator with a
// profile of its own that it deletes again: unsaved edits are asked about once
// on Cancel, Escape and Back; an untouched editor closes at once; the URL and
// label lists name each problem by its line and cut nothing; the backend's
// refusal keeps the draft. Desktop and phone. Skipped without an admin session.
import type { Page } from 'playwright-core'
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  fail,
  info,
  launch,
  navigate,
  requireSession,
  shot,
} from './lib'

if (!adminStatePath) {
  console.log('SKIP no BETA_ADMIN_STORAGE_STATE')
  process.exit(0)
}
const NAME = `live check ${new Date().toISOString().slice(0, 19)}`
const browser = await launch()
let pageErrors = 0

const editor = (page: Page) => page.getByLabel(/^Browse/)
const question = (page: Page) =>
  page.locator('dialog[open]').filter({ hasText: 'Discard changes?' })
/** How many questions are on screen: a dialog around another counts once. */
const questions = async (page: Page) =>
  page.getByRole('button', { name: 'Keep editing' }).count()
const closed = (page: Page) =>
  editor(page).waitFor({ state: 'detached', timeout: 5_000 })

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  const context = await adminSignedIn(browser, {
    viewport: { width: vp.width, height: vp.height },
  })
  const page = await context.newPage()
  page.on('pageerror', () => (pageErrors += 1))
  const name = `${NAME} ${vp.name}`
  const label = (text: string) => `${vp.name}: ${text}`
  let saved = false
  try {
    await page.goto(`${base}/reports/library`, { waitUntil: 'load' })
    await requireSession(page, browser)
    await navigate(page, '/automation-profiles')
    const create = page.getByRole('button', { name: 'New profile' })
    await create.waitFor({ timeout: 30_000 })

    await create.click()
    await editor(page).waitFor()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await closed(page)
    check(true, label('an untouched editor closes at once'))

    await create.click()
    await editor(page).fill('https://example.com/')
    await page.keyboard.press('Escape')
    await question(page).last().waitFor({ timeout: 5_000 })
    check(
      (await questions(page)) === 1,
      label('Escape asks after a URL-only edit'),
    )
    await page.getByRole('button', { name: 'Keep editing' }).click()
    check(
      (await editor(page).inputValue()) === 'https://example.com/',
      label('keeping it keeps the text'),
    )
    check(
      await page.evaluate(
        () => document.activeElement?.closest('dialog') !== null,
      ),
      label('the focus is back in the editor'),
    )
    await page.goBack()
    await question(page).last().waitFor({ timeout: 5_000 })
    check((await questions(page)) === 1, label('Back asks once'))
    await page.screenshot({ path: shot(`profile-discard-${vp.name}`) })
    await page.getByRole('button', { name: 'Keep editing' }).click()
    await page.waitForURL(/automation-profiles/)

    await editor(page).fill(
      [
        'https://example.com/',
        'not a url',
        'https://example.com/',
        'https://example.org/',
        'https://example.net/',
        'https://example.edu/',
      ].join('\n'),
    )
    await page.keyboard.press('Tab')
    const text = await page.locator('dialog[open]').first().innerText()
    check(
      /6 of 5: 1 too many\./.test(text) &&
        /Line 2 is not a full/.test(text) &&
        /Line 6 is over the limit of 5/.test(text) &&
        /Line 3 repeats line 1/.test(text),
      label('each problem is named by its line, the excess too'),
    )
    await editor(page).scrollIntoViewIfNeeded()
    await page.screenshot({ path: shot(`profile-lines-${vp.name}`) })

    await page.getByLabel(/^Name/).fill(name)
    await editor(page).fill('https://example.com/\nhttp://10.0.0.1/')
    await page.getByRole('button', { name: 'Save profile' }).click()
    await page
      .getByText(/Line 2 of Browse/)
      .first()
      .waitFor({ timeout: 15_000 })
    check(
      (await editor(page).inputValue()).endsWith('http://10.0.0.1/'),
      label("the backend's refusal names the line and keeps the draft"),
    )
    await editor(page).fill('https://example.org/\nhttps://example.com/')
    await page.getByRole('button', { name: 'Save profile' }).click()
    await closed(page)
    saved = true
    const edit = page.getByRole('button', { name: `Edit ${name}` })
    await edit.click()
    check(
      (await editor(page).inputValue()) ===
        'https://example.org/\nhttps://example.com/',
      label('saved and opened again, the order is the same'),
    )
    await editor(page).fill('https://example.org/')
    await page.goBack()
    await page.getByRole('button', { name: 'Discard' }).click()
    await page.waitForURL(/reports\/library/, { timeout: 15_000 })
    check(true, label('"Discard" goes where Back was going'))
  } catch (error) {
    await page.screenshot({ path: shot(`fail-profile-${vp.name}`) })
    fail(
      label('the walk through'),
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
  }
  if (saved) {
    // A fresh page: whatever state the walk ended in, its profile goes.
    const clean = await context.newPage()
    await clean.goto(`${base}/automation-profiles`, { waitUntil: 'load' })
    const remove = clean.getByRole('button', { name: `Delete ${name}` })
    await remove.click({ timeout: 30_000 })
    await remove.waitFor({ state: 'detached', timeout: 15_000 }).catch(() => {})
    check((await remove.count()) === 0, label('the profile is deleted again'))
  }
  await context.close()
}

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
