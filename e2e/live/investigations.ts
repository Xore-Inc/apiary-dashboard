// Saved investigations of the event explorer (dash#575), as a viewer, at
// desktop and phone widths: a view is saved rolling and fixed, opened again
// after its filters were left, renamed and deleted. Everything stays in this
// check's own browser storage; nothing is written to the dashboard.
import {
  base,
  check,
  done,
  fail,
  hydrated,
  info,
  launch,
  requireSession,
  shot,
  signedIn,
} from './lib'

const browser = await launch()
let pageErrors = 0

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  const context = await signedIn(browser, {
    viewport: { width: vp.width, height: vp.height },
  })
  const page = await context.newPage()
  page.on('pageerror', () => (pageErrors += 1))
  const label = (text: string) => `${vp.name}: ${text}`
  const search = () => new URL(page.url()).searchParams
  const openDialog = async () => {
    await hydrated(page)
    await page
      .getByRole('button', { name: /^(Investigations|Saved investigations)/ })
      .click()
    await page.getByText('Save this view as').waitFor({ timeout: 10_000 })
  }
  const save = async (name: string, mode: 'Rolling' | 'Fixed') => {
    await page.getByLabel('Save this view as').fill(name)
    await page.getByRole('radio', { name: new RegExp(`^${mode}`) }).click()
    await page.getByRole('button', { name: 'Save investigation' }).click()
    await page
      .getByRole('link', { name: `Open ${name}` })
      .waitFor({ timeout: 5_000 })
  }
  try {
    await page.goto(`${base}/events?sensor=cowrie&kind=login&range=1h`, {
      waitUntil: 'load',
    })
    await requireSession(page, browser)
    await openDialog()
    await save('Rolling logins', 'Rolling')
    await save('Fixed logins', 'Fixed')
    const text = await page.locator('dialog[open]').first().innerText()
    check(
      /Rolling: /.test(text) && /Fixed: /.test(text),
      label('the list says which window moves and which stands'),
    )
    await page.screenshot({ path: shot(`investigations-${vp.name}`) })
    await page.keyboard.press('Escape')

    // Another view, a reload, and back.
    await page.goto(`${base}/events?range=24h`, { waitUntil: 'load' })
    await openDialog()
    await page.getByRole('link', { name: 'Open Rolling logins' }).click()
    await page.waitForURL(/sensor=cowrie/, { timeout: 10_000 })
    check(
      search().get('sensor') === 'cowrie' &&
        search().get('kind') === 'login' &&
        search().get('range') === '1h',
      label('the rolling view opens with its filters and preset'),
      page.url().split('?')[1],
    )
    await openDialog()
    await page.getByRole('link', { name: 'Open Fixed logins' }).click()
    await page.waitForURL((url) => url.searchParams.get('range') !== '1h', {
      timeout: 10_000,
    })
    check(
      /\d{4}-\d{2}-\d{2}T/.test(search().get('range') ?? ''),
      label('the fixed view opens with its two instants'),
      search().get('range') ?? 'none',
    )

    await openDialog()
    await page.getByRole('button', { name: 'Rename Fixed logins' }).click()
    await page.getByLabel('New name for Fixed logins').fill('The incident')
    await page.getByRole('button', { name: 'Save name' }).click()
    await page.getByRole('link', { name: 'Open The incident' }).waitFor()
    await page.getByRole('button', { name: 'Delete The incident' }).click()
    await page
      .getByRole('link', { name: 'Open The incident' })
      .waitFor({ state: 'detached', timeout: 5_000 })
    check(
      (await page
        .getByRole('link', { name: 'Open Rolling logins' })
        .count()) === 1,
      label('renamed and deleted, the other one stays'),
    )
  } catch (error) {
    await page.screenshot({ path: shot(`fail-investigations-${vp.name}`) })
    fail(
      label('the walk through'),
      error instanceof Error ? error.message.split('\n')[0] : String(error),
    )
  }
  await context.close()
}

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
