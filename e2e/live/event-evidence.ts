// What an event page says its evidence is (dash#571 to #574), as a viewer:
//
// - HASSH: a client fingerprint links to its lookup; a server fingerprint
//   (Zeek records both sides) is shown as the decoy's software, without one.
// - RDP: the name from the mstshash cookie reads as claimed, before any
//   authentication, never as a login.
// - MQTT: the reading says what the packet asked for, and the fields have names.
// - Flow pivots: Arkime and Kibana open ten minutes around the event.
//
// The events are found in the explorer; EVENT_RDP, EVENT_SERVER_HASSH and
// EVENT_MQTT name one (an event id) instead. Read-only.
import type { Page } from 'playwright-core'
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

/** A pivot's address, without the tool's origin. */
const pivots = (on: Page, tool: string) =>
  on.evaluate(
    (path) =>
      [...document.querySelectorAll('a[href]')]
        .map((a) => (a as HTMLAnchorElement).href)
        .filter((href) => href.includes(path)),
    tool,
  )

const client = await eventWith(
  'EVENT_CLIENT_HASSH',
  '/events?sensor=cowrie&range=7d',
  /SSH client offered/,
)
if (client) {
  const links = await pivots(page, 'fingerprint')
  check(links.length > 0, 'HASSH: the client fingerprint has its lookup')
  await page.screenshot({ path: shot('hassh-client'), fullPage: true })
}

const server = await eventWith(
  'EVENT_SERVER_HASSH',
  '/events?sensor=zeek-proxy,zeek&proto=ssh&range=7d',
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
      digest: /\b[0-9a-f]{32}\b/.exec(block?.textContent ?? '')?.[0] ?? '',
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
  '/events?sensor=zeek&proto=mqtt&range=30d',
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

// The pivots of the client's event: ten minutes, both ends named.
if (client) {
  await open(client.href)
  const arkime = (await pivots(page, '/sessions?')).filter((href) =>
    href.includes('communityId'),
  )
  for (const href of arkime) {
    const query = new URL(href).searchParams
    const span = Number(query.get('stopTime')) - Number(query.get('startTime'))
    check(
      span >= 600 && span <= 601 && !query.has('date'),
      "Arkime opens the flow's ten minutes",
      `${span} s`,
    )
  }
  if (!arkime.length)
    fail('the event has an Arkime flow pivot', `none on ${client.href}`)
  const kibana = await pivots(page, '_g=')
  check(
    kibana.length > 0 &&
      kibana.every((href) => /from(:|%3A)/.test(href) && !/now-/.test(href)),
    'Kibana opens a window with both ends named',
    `${kibana.length} links`,
  )
}

info(`page errors=${pageErrors}`)
if (pageErrors) fail('uncaught page error', String(pageErrors))
await done(browser)
