// Links out to the deployment's other tools. Each pivots on the event's
// flow (its Community ID) when it has one, which answers "what happened on
// this connection"; otherwise on the source address, which answers "what
// else did this host do". A tool the deployment does not run gets no link.
import type { DeploymentLinks, HoneypotEvent } from '#/data/types'

export type ToolLink = {
  tool: 'EveBox' | 'Kibana' | 'Arkime' | 'PCAP' | 'VirusTotal'
  href: string
  purpose: string
}

/** RFC 2606 placeholders left in the environment are no deployment. */
function usable(base: string | undefined): base is string {
  if (!base) return false
  try {
    const host = new URL(base).hostname.toLowerCase()
    return host !== 'example' && !host.endsWith('.example')
  } catch {
    return false
  }
}

const trim = (base: string) => base.replace(/\/+$/, '')

/** Five minutes on either side of what was observed. */
const MARGIN_MS = 5 * 60_000

/** The time around an observation, or nothing when its time cannot be read.
 * A Community ID repeats when a client reuses a source port on another day,
 * so a pivot on one is only precise inside such a window. */
function windowAround(first: string, last = first) {
  const from = Date.parse(first)
  const to = Date.parse(last || first)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return undefined
  return {
    from: new Date(from - MARGIN_MS),
    to: new Date(Math.max(from, to) + MARGIN_MS),
  }
}

/** Arkime's own window: whole seconds, or `date=-1` for all it still has. */
const arkimeWindow = (window: ReturnType<typeof windowAround>) =>
  window
    ? `startTime=${Math.floor(window.from.getTime() / 1000)}&stopTime=${Math.ceil(window.to.getTime() / 1000)}`
    : 'date=-1'

/** EveBox, Kibana and Arkime for one event, in that order. */
export function eventToolLinks(
  event: Pick<HoneypotEvent, 'srcIp' | 'timestamp' | 'communityId'>,
  links: DeploymentLinks,
): ToolLink[] {
  const flow = event.communityId
  const ip = event.srcIp
  // An event with neither names nothing to look for.
  if (!flow && !ip) return []
  const window = windowAround(event.timestamp)
  const out: ToolLink[] = []
  // A Community ID is base64 ('+', '/', '='): unencoded, a '+' reads as a
  // space and the search quietly matches nothing.
  if (usable(links.evebox)) {
    const q = flow ? `community_id:"${flow}"` : ip
    out.push({
      tool: 'EveBox',
      href: `${trim(links.evebox)}/#/inbox?q=${encodeURIComponent(q)}`,
      purpose: flow ? 'IDS alerts on this flow' : 'IDS alerts from this source',
    })
  }
  // Without a time there is no moment to look around.
  if (usable(links.kibana) && window) {
    const query = flow ? `network.community_id:"${flow}"` : ip
    const g = encodeURIComponent(
      `(time:(from:'${window.from.toISOString()}',to:'${window.to.toISOString()}'))`,
    )
    const a = encodeURIComponent(`(query:(language:kuery,query:'${query}'))`)
    out.push({
      tool: 'Kibana',
      href: `${trim(links.kibana)}/app/discover#/?_g=${g}&_a=${a}`,
      purpose: 'Every document around this moment',
    })
  }
  if (usable(links.arkime)) {
    // The source search is wide on purpose; the flow search only for want of a time (#572).
    const expression = flow ? `communityId == "${flow}"` : `ip == ${ip}`
    out.push({
      tool: 'Arkime',
      href: `${trim(links.arkime)}/sessions?${arkimeWindow(flow ? window : undefined)}&expression=${encodeURIComponent(expression)}`,
      purpose: !flow
        ? 'Every session of this source, on all days kept'
        : window
          ? 'The packets of this flow'
          : 'Every flow with this id, on all days kept (the event has no time)',
    })
  }
  return out
}

/** APIARY#4075: one network flow of a session (its Community ID and the
 * span the session's records cover) in the tools that hold its packets and
 * alerts. Arkime's time window is the flow's own span with five minutes on
 * either side; the PCAP link downloads exactly those packets. */
export function flowToolLinks(
  flow: { communityId: string; first: string; last: string },
  links: DeploymentLinks,
): ToolLink[] {
  const out: ToolLink[] = []
  const expression = encodeURIComponent(`communityId == "${flow.communityId}"`)
  const window = windowAround(flow.first, flow.last)
  if (usable(links.arkime)) {
    out.push({
      tool: 'Arkime',
      href: `${trim(links.arkime)}/sessions?${arkimeWindow(window)}&expression=${expression}`,
      purpose: window
        ? 'The packets of this flow'
        : 'Every flow with this id, on all days kept',
    })
    // A download names one flow: without its time it could hold others.
    if (window)
      out.push({
        tool: 'PCAP',
        href: `${trim(links.arkime)}/api/sessions/pcap/flow.pcap?${arkimeWindow(window)}&expression=${expression}`,
        purpose: 'Download this flow as PCAP',
      })
  }
  if (usable(links.evebox)) {
    out.push({
      tool: 'EveBox',
      href: `${trim(links.evebox)}/#/inbox?q=${encodeURIComponent(`community_id:"${flow.communityId}"`)}`,
      purpose: 'IDS alerts on this flow',
    })
  }
  return out
}

/** A captured file on VirusTotal, by SHA-256. */
export const virusTotalLink = (sha256: string): ToolLink => ({
  tool: 'VirusTotal',
  href: `https://www.virustotal.com/gui/file/${encodeURIComponent(sha256)}`,
  purpose: 'What other engines say about this file',
})

/** The account console's own pages (Keycloak account console v2 routes). */
export function accountLinks(console: string | undefined) {
  if (!usable(console)) return undefined
  const base = console.endsWith('/') ? console : `${console}/`
  return {
    manageAccount: base,
    profile: `${base}#/personal-info`,
    security: `${base}#/security/signingin`,
    sessions: `${base}#/security/device-activity`,
  }
}
