// The payload inventory's kind and platform filters, as a viewer (APIARY#430):
// one kind returns only that kind, its count is the count its option shows, the
// filter is kept in the URL, and the list's own count agrees with the server.
//
//   BETA_URL=… BETA_STORAGE_STATE=… bun e2e/live/payload-filters.ts
import { callServerFn, check, done, info, launch, requireSession, settle, shot, signedIn, base, ERROR_TITLES } from './lib'

type Option = { value: string; label: string; count: number }
type Listed = { payloads: Array<{ kind?: string; platform?: string }>; total: number; kinds: Option[]; platforms: Option[] }

const browser = await launch()
const context = await signedIn(browser)
const page = await context.newPage()

const open = async (path: string) => {
  await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 90_000 })
  await settle(page, 20_000)
  await requireSession(page, browser)
  return page.evaluate(() => document.body.innerText)
}
const shownOf = (text: string) => {
  const match = text.match(/Showing ([\d,]+) of ([\d,]+) payloads/)
  return match ? { shown: Number(match[1].replace(/,/g, '')), total: Number(match[2].replace(/,/g, '')) } : undefined
}

// 1. The unfiltered list, with its option counts over the whole history.
let text = await open('/payloads?range=all')
const errorTitle = ERROR_TITLES.find((title) => text.includes(title))
check(!errorTitle, 'the payloads list loads', errorTitle ?? '')
const listed = shownOf(text)
check(listed !== undefined, 'the payloads list shows its count (All time)', listed ? `total ${listed.total}` : 'no count line')

const all = await callServerFn(page, 'getPayloads', undefined, { window: { since: 'all' } })
const unfiltered = all.value as Listed | undefined
check(all.ok && unfiltered !== undefined, 'the payload list answers with its option counts', all.error ?? '')
if (!unfiltered) {
  await done(browser)
}
check(unfiltered!.total === listed?.total, 'the list count agrees with the server', `page ${listed?.total} server ${unfiltered!.total}`)
check(unfiltered!.kinds.length > 0, 'the kind options carry counts', `${unfiltered!.kinds.map((k) => `${k.label} ${k.count}`).join('; ')}`)
check(unfiltered!.platforms.length > 0, 'the platform options carry counts', `${unfiltered!.platforms.map((p) => `${p.label} ${p.count}`).join('; ')}`)

// 2. One kind: the server returns only that kind, and the count matches its option.
const pick = [...unfiltered!.kinds].sort((a, b) => a.count - b.count).find((option) => option.count > 0)
if (!pick) {
  check(false, 'a kind option with payloads exists to filter by')
  await done(browser)
}
const one = await callServerFn(page, 'getPayloads', undefined, { window: { since: 'all' }, kinds: [pick!.value] })
const onlyKind = one.value as Listed | undefined
check(one.ok && onlyKind !== undefined, `filtering to ${pick!.label} answers`, one.error ?? '')
check(onlyKind!.total === pick!.count, `the ${pick!.label} count matches its option`, `filtered ${onlyKind!.total} option ${pick!.count}`)
const foreign = onlyKind!.payloads.filter((payload) => payload.kind !== pick!.label)
check(foreign.length === 0, `every shown payload is a ${pick!.label}`, foreign.length ? `${foreign.length} other rows` : `${onlyKind!.payloads.length} rows`)

// 3. The same filter in the URL: the page keeps it and shows the same count.
text = await open(`/payloads?range=all&kind=${encodeURIComponent(pick!.value)}`)
const urlCount = shownOf(text)
check(urlCount !== undefined && urlCount.total === pick!.count, 'the URL filter shows the same count on the page', `page ${urlCount?.total} option ${pick!.count}`)
const others = unfiltered!.kinds.filter((option) => option.value !== pick!.value && option.count > 0)
const leaked = others.filter((option) => text.includes(option.label))
check(leaked.length === 0, 'the list names only the filtered kind', leaked.map((o) => o.label).join(', '))
await page.screenshot({ path: shot('payloads-kind-filter'), fullPage: false })
info(`kind ${pick!.label} (${pick!.value}): ${pick!.count} payloads`)

// 4. The platform filter is the same mechanism: its option count is what the server returns.
const platform = [...unfiltered!.platforms].find((option) => option.count > 0)
if (platform) {
  const byPlatform = await callServerFn(page, 'getPayloads', undefined, { window: { since: 'all' }, platforms: [platform.value] })
  const answer = byPlatform.value as Listed | undefined
  check(answer !== undefined && answer.total === platform.count, `the ${platform.label} platform count matches its option`, `filtered ${answer?.total} option ${platform.count}`)
}

await done(browser)
