// The Ctrl+K palette (APIARY#430 follow-up), as a viewer:
//   - a credential result leads to that account's logins (kind=login&username=),
//     or to the one event when exactly one event matches;
//   - an HTTP path result leads to the explorer filtered to that path;
//   - a long result is held to two lines, the palette never scrolls sideways,
//     and an entity result offers a copy action.
//
//   BETA_URL=… BETA_STORAGE_STATE=… PALETTE_ACCOUNT=<username> bun e2e/live/palette.ts
import { base, check, done, info, launch, requireSession, settle, shot, signedIn } from './lib'

const account = process.env.PALETTE_ACCOUNT?.trim() || 'root'
const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()
const palette = () => page.locator('dialog, [role="dialog"]').filter({ has: page.getByRole('combobox', { name: 'Search…' }) }).first()

await page.goto(`${base}/`, { waitUntil: 'load', timeout: 90_000 })
await settle(page, 20_000)
await requireSession(page, browser)

const search = async (query: string) => {
  await page.keyboard.press('Control+k')
  await palette().waitFor({ timeout: 15_000 })
  // The palette reopens with its last query: clear it, then type.
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(query, { delay: 30 })
  // Results arrive after the search; a row has a Copy action or a " · count" label.
  await page.waitForFunction(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((d) => d.querySelector('[role="combobox"]'))
    return !!dialog && (dialog as HTMLElement).innerText.includes(' · ')
  }, undefined, { timeout: 30_000 }).catch(() => {})
  await settle(page, 5_000)
}
// Each result row: its text, and whether it carries a Copy action.
const rows = () =>
  page.evaluate(() => {
    const input = [...document.querySelectorAll('[role="combobox"]')].find((c) => c.getAttribute('aria-label') === 'Search…')
    const dialog = input?.closest('dialog, [role="dialog"]') as HTMLElement | null | undefined
    if (!dialog) return []
    const out: Array<{ text: string; copy: boolean; height: number }> = []
    for (const label of dialog.querySelectorAll('div, li, span')) {
      const el = label as HTMLElement
      const text = el.innerText?.trim() ?? ''
      if (!text.includes(' · ') || el.children.length > 4 || el.innerText.split('\n').length > 3) continue
      const copy = [...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Copy')
      if (!out.some((r) => r.text === text)) out.push({ text, copy, height: el.getBoundingClientRect().height })
    }
    return out
  })

// 1. A credential result: the account's logins, or its one event.
await search(account)
const credential = (await rows()).find((r) => r.text.startsWith(`${account} · `))
check(credential !== undefined, `the palette offers a credential result for ${account}`, credential?.text ?? 'none')
if (credential) {
  const count = Number(credential.text.split(' · ')[1]?.replace(/,/g, '').trim())
  await palette().getByText(`${account} · `, { exact: false }).first().click()
  await settle(page, 15_000)
  const url = new URL(page.url())
  if (count === 1) {
    check(/^\/events\/[^/]+$/.test(url.pathname), 'a one-event account opens that event', url.pathname)
  } else {
    check(url.pathname === '/events' && url.searchParams.get('kind') === 'login' && url.searchParams.get('username') === account, 'an account opens the logins filtered to it', `${url.pathname}${url.search}`)
  }
  await page.screenshot({ path: shot('palette-credential-result'), fullPage: false })
}

// 2. A long result, and the layout the palette holds it to.
await search('/_serverFn')
const layout = await page.evaluate(() => {
  const input = [...document.querySelectorAll('[role="combobox"]')].find((c) => c.getAttribute('aria-label') === 'Search…')
  const dialog = input?.closest('dialog, [role="dialog"]') as HTMLElement | null | undefined
  if (!dialog) return { overflow: -1, offenders: [] as string[] }
  const offenders: string[] = []
  let overflow = 0
  for (const el of [dialog, ...dialog.querySelectorAll('*')] as HTMLElement[]) {
    const x = getComputedStyle(el).overflowX
    const spill = el.scrollWidth - el.clientWidth
    if (spill > 1 && (x === 'auto' || x === 'scroll' || el === dialog)) {
      overflow = Math.max(overflow, spill)
      offenders.push(`${el.tagName}.${String(el.className).slice(0, 40)} +${spill}px`)
    }
  }
  return { overflow, offenders }
})
check(layout.overflow <= 1, 'the palette does not scroll sideways', layout.overflow > 1 ? layout.offenders.slice(0, 3).join('; ') : `no horizontal overflow`)
const longRows = (await rows()).filter((r) => r.text.includes('/_serverFn'))
check(longRows.length > 0, 'a long HTTP path result is listed', `${longRows.length} rows`)
if (longRows.length > 0) {
  check(longRows.every((r) => r.height < 120), 'a long result is held to two lines', `tallest ${Math.round(Math.max(...longRows.map((r) => r.height)))}px`)
  check(longRows.every((r) => r.copy), 'a result carries a copy action', `${longRows.filter((r) => r.copy).length}/${longRows.length} rows`)
}
await page.screenshot({ path: shot('palette-long-result'), fullPage: false })

// 3. An HTTP path result leads to the explorer filtered to that path.
if (longRows.length > 0) {
  await palette().getByText('/_serverFn', { exact: false }).first().click()
  await settle(page, 15_000)
  const url = new URL(page.url())
  const path = url.pathname === '/events' ? url.searchParams.get('path') : null
  check(path !== null && path.startsWith('/_serverFn'), 'an HTTP path result opens the explorer filtered to that path', `${url.pathname}${url.search.slice(0, 100)}`)
} else {
  info('no HTTP path result on this data; the path check was not run')
}

await done(browser)
