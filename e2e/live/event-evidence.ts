// What an event page says its evidence is (dash#571 to #574), as a viewer:
//
// - HASSH: a client fingerprint links to its lookup; a server fingerprint
//   (Zeek records both sides) is shown as the decoy's software, without one.
// - RDP: the name from the mstshash cookie reads as claimed, before any
//   authentication, never as a login.
// - MQTT: the reading says what the packet asked for, and the fields have names.
// - Flow pivots: Arkime and Kibana open ten minutes around the event.
//
// The events are found by Event history's search (the explorer has no filter
// for them); EVENT_RDP, EVENT_SERVER_HASSH and
// EVENT_MQTT name one (an event id) instead. Read-only.
import {
  SKELETON,
  base,
  check,
  discover,
  done,
  fail,
  info,
  launch,
  requireSession,
  shot,
  signedIn,
} from './lib'

const browser = await launch()
const page = await (await signedIn(browser)).newPage()
let pageErrors = 0
page.on('pageerror', () => (pageErrors += 1))
await page.goto(`${base}/events`, { waitUntil: 'domcontentloaded' })
await requireSession(page, browser)

async function open(href: string): Promise<string> {
  await page.goto(base + href, { waitUntil: 'domcontentloaded' })
  await page
    .waitForFunction(
      (s) => document.querySelectorAll(s).length === 0,
      SKELETON,
      { timeout: 60_000 },
    )
    .catch(() => {})
  await page.waitForTimeout(800)
  return page.locator('body').innerText()
}

/** The first event of `list` (or the one named by `env`) whose page has `sign`. */
async function eventWith(env: string, list: string, sign: RegExp) {
  const named = process.env[env]?.trim()
  const hrefs = named
    ? [`/events/${encodeURIComponent(named)}`]
    : await discover(page, list, /^\/events\/[^/?]+(\?|$)/, 15)
  for (const href of hrefs) {
    const text = await open(href)
    if (sign.test(text)) return { href, text }
  }
  fail(`an event with ${sign}`, `none of ${hrefs.length} at ${list}`)
  return undefined
}

/** The page's links whose address holds `path`. */
const linksTo = (path: string) =>
  page.evaluate(
    (part) =>
      [...document.querySelectorAll('a[href]')]
        .map((a) => (a as HTMLAnchorElement).href)
        .filter((href) => href.includes(part)),
    path,
  )

/** The address the "Open in" menu opens for `tool`. No tool is really opened. */
async function openIn(tool: string): Promise<string | undefined> {
  await page.evaluate(() => {
    const w = window as unknown as { opened: string[] }
    w.opened = []
    window.open = (href) => {
      w.opened.push(String(href))
      return null
    }
  })
  await page.getByRole('button', { name: 'Open in', exact: true }).click()
  const item = page
    .getByRole('menuitem', { name: new RegExp(`^${tool}`) })
    .filter({ visible: true })
    .first()
  const isThere = await item
    .waitFor({ timeout: 5_000 })
    .then(() => true)
    .catch(() => false)
  if (isThere) await item.click()
  else await page.keyboard.press('Escape')
  return page.evaluate(
    () => (window as unknown as { opened: string[] }).opened[0],
  )
}

const client = await eventWith(
  'EVENT_CLIENT_HASSH',
  '/history?q=cowrie.client.kex',
  /SSH client offered/,
)
if (client) {
  const links = await linksTo('fingerprint')
  check(links.length > 0, 'HASSH: the client fingerprint has its lookup')
  await page.screenshot({ path: shot('hassh-client'), fullPage: true })
}

const server = await eventWith(
  'EVENT_SERVER_HASSH',
  '/history?q=zeek_log%3Assh',
  /SSH server offered/,
)
if (server) {
  check(
    /HASSH server: .*not the visitor/s.test(server.text),
    'HASSH: the server fingerprint is described as the software that answered',
  )
  const digest = await page.evaluate(() => {
    const note = [...document.querySelectorAll('*')].find(
      (el) =>
        el.children.length === 0 &&
        el.textContent.startsWith('HASSH server: MD5'),
    )
    const block = note?.parentElement
    return {
      digest: /[0-9a-f]{32}/.exec(block?.textContent ?? '')?.[0] ?? '',
      links: block?.querySelectorAll('a[href]').length ?? -1,
    }
  })
  check(
    digest.digest !== '' && digest.links === 0,
    'HASSH: the server digest is shown without a link',
    `${digest.links} links`,
  )
  await page.screenshot({ path: shot('hassh-server'), fullPage: true })
}

const rdp = await eventWith(
  'EVENT_RDP',
  '/events?sensor=rdp-honeypot&range=30d',
  /Claimed name/,
)
if (rdp) {
  check(
    /before any authentication/.test(rdp.text),
    'RDP: the page says the name was claimed before any authentication',
  )
  check(
    !/credentials? tried|password tried/i.test(rdp.text),
    'RDP: nothing on the page calls the name a credential',
  )
  await page.screenshot({ path: shot('rdp-claimed-name'), fullPage: true })
}

const mqtt = await eventWith(
  'EVENT_MQTT',
  '/history?q=mqtt_connect',
  /MQTT client id/,
)
if (mqtt) {
  check(
    /Broker answer|Protocol version/.test(mqtt.text),
    'MQTT: the fields have names',
  )
  check(
    /MQTT (connect|publish|subscribe)/i.test(mqtt.text),
    'MQTT: the reading says what the packet asked for',
  )
  await page.screenshot({ path: shot('mqtt'), fullPage: true })
}

// A fingerprint is no captured file.
if (client) {
  await open(client.href)
  check(
    (await openIn('VirusTotal')) === undefined,
    'an event without a file has no VirusTotal entry',
  )
}

// The pivots of a record that names its flow: ten minutes, both ends named.
if (mqtt) {
  await open(mqtt.href)
  const arkime = new URL((await openIn('Arkime')) ?? 'about:blank').searchParams
  const span = Number(arkime.get('stopTime')) - Number(arkime.get('startTime'))
  check(
    /communityId/.test(arkime.get('expression') ?? '') &&
      span >= 600 &&
      span <= 601 &&
      !arkime.has('date'),
    "Arkime opens the flow's ten minutes",
    `${span} s, ${arkime.get('expression') ?? 'no Arkime entry'}`,
  )
  const kibana = decodeURIComponent((await openIn('Kibana')) ?? '')
  check(
    /from:'[^']+Z',to:'[^']+Z'/.test(kibana),
    'Kibana opens a window with both ends named',
    /time:\([^)]*\)/.exec(kibana)?.[0] ?? 'no Kibana entry',
  )
}

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
