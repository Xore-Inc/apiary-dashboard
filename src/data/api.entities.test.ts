// The entity drill-down reads (#221): the events-derived source and session
// reads, the source identity and network, the identity and campaign pages, the
// blocklist, and the queries no backend route serves yet. Every list failure must throw, never answer [];
// every unavailable query must throw without calling the backend at all.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './errors'
import { liveQuery } from './api'
import type { Backend } from './backend'
import { activeBlockIps, sessionSummaries } from './adapters/sources'
import fixtures from './__fixtures__/entity-reads.json'
import groups from './__fixtures__/entity-groups.json'

type Failure = { status: number }
type Route = unknown | Failure | ((url: URL) => unknown)

/** Serves one body per path (longest prefix wins), and records each URL. */
function stub(routes: Record<string, Route>) {
  const calls: string[] = []
  const prefixes = Object.entries(routes).sort(
    ([a], [b]) => b.length - a.length,
  )
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url)
      const path = new URL(url).pathname
      const match = prefixes.find(([prefix]) => path.startsWith(prefix))
      if (!match) throw new TypeError(`no fixture for ${path}`)
      const value =
        typeof match[1] === 'function'
          ? (match[1] as (url: URL) => unknown)(new URL(url))
          : match[1]
      if (
        typeof value === 'object' &&
        value !== null &&
        'status' in value &&
        Object.keys(value).length === 1
      ) {
        return new Response('boom', { status: (value as Failure).status })
      }
      return Response.json(value)
    }),
  )
  return calls
}

const params = (url: string) => Object.fromEntries(new URL(url).searchParams)
/** The backend's /sources: the listing, or, when `ips=` names addresses, a row (with `org`) for each of
 * `known` that was asked for. `seen` records every `ips` value. */
const sourcesRoute =
  (listing: unknown, known: string[] = [], seen: string[] = []) =>
  (url: URL) => {
    const asked = url.searchParams.get('ips')
    if (asked === null) return listing
    seen.push(asked)
    const rows = asked
      .split(',')
      .filter((ip) => known.includes(ip))
      .map((ip) => ({
        ip,
        country: 'NL',
        events: 7,
        logins: 0,
        sessions: 2,
        sensors: ['cowrie', 'zeek'],
        first: '2026-10-01T00:00:00Z',
        last: '2026-10-09T00:00:00Z',
        org: `Net of ${ip}`,
      }))
    return { total_unique: rows.length, truncated: false, rows }
  }
/** The live query, typed as the seam function it stands in for. */
const live = <TQuery extends keyof Backend>(name: TQuery): Backend[TQuery] =>
  liveQuery(name, undefined) as Backend[TQuery]
/** The same, by name from a table: its arguments are checked by the table. */
const liveNamed = (name: string) =>
  liveQuery(name, undefined) as (...args: unknown[]) => Promise<unknown>

beforeEach(() => {
  process.env.SERVICE_TOKEN = 'test-token'
  process.env.BACKEND_URL = 'http://backend-service'
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.BACKEND_URL
  delete process.env.SERVICE_TOKEN
})

describe('the events-derived reads', () => {
  it("reads a source's events from the events list, windowed by the page range", async () => {
    const calls = stub({ '/api/v1/events': fixtures.eventsIp })
    const events = await live('getSourceEvents')('203.0.113.4', '6h')
    expect(new URL(calls[0]).pathname).toBe('/api/v1/events')
    expect(params(calls[0])).toEqual({
      offset: '0',
      size: '100',
      ip: '203.0.113.4',
      since: '6h',
    })
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({
      id: fixtures.eventsIp.rows[0].id,
      srcIp: '203.0.113.4',
      timestamp: fixtures.eventsIp.rows[0].time,
    })
  })

  it("takes the event type from the row's kind (APIARY#3561), splitting a login by the sensor's own name", async () => {
    const base = fixtures.eventsIp.rows[0]
    const rows = [
      {
        ...base,
        id: 'k1',
        kind: 'login',
        record: { honeypot: { eventid: 'cowrie.login.success' } },
      },
      {
        ...base,
        id: 'k2',
        kind: 'login',
        record: { honeypot: { event: 'auth_attempt' } },
      },
      {
        ...base,
        id: 'k3',
        kind: 'download',
        record: { honeypot: { eventid: 'cowrie.session.file_download' } },
      },
      { ...base, id: 'k4', kind: 'http', record: { honeypot: {} } },
      {
        ...base,
        id: 'k5',
        record: { honeypot: { eventid: 'cowrie.command.input' } },
      },
    ]
    stub({ '/api/v1/events': { ...fixtures.eventsIp, rows } })
    const events = await live('getSourceEvents')('203.0.113.4', '24h')
    expect(events.map((e) => e.type)).toEqual([
      'login.success',
      'login.failed',
      'file.download',
      'http.request',
      'command.input',
    ])
  })

  it('sends All time as since=all and a custom span as absolute bounds, and an absent range to the 24-hour default', async () => {
    const calls = stub({ '/api/v1/events': fixtures.eventsIp })
    await live('getSourceEvents')('203.0.113.4', 'all')
    await live('getSourceEvents')(
      '203.0.113.4',
      '2026-11-01T00:00Z..2026-11-08T00:00Z',
    )
    await live('getSourceEvents')('203.0.113.4')
    expect(params(calls[0]).since).toBe('all')
    expect(params(calls[1])).toMatchObject({
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-08T00:00:00.000Z',
    })
    expect(params(calls[1]).since).toBeUndefined()
    expect(params(calls[2]).since).toBe('24h')
  })

  it("reads one session's events by session id, with the 365-day window", async () => {
    const calls = stub({ '/api/v1/events': fixtures.eventsSession })
    const events = await live('getSessionEvents')('ca4616fbf9f0')
    expect(params(calls[0])).toEqual({
      offset: '0',
      size: '100',
      session: 'ca4616fbf9f0',
      since: '365d',
    })
    expect(events.map((e) => e.id)).toEqual(
      fixtures.eventsSession.rows.map((r) => r.id),
    )
  })

  it('derives the session summaries from the events that carry a session id', async () => {
    stub({ '/api/v1/events': fixtures.eventsSession })
    const events = await live('getSessionEvents')('ca4616fbf9f0')
    const [session] = sessionSummaries(events)
    expect(session).toMatchObject({
      id: 'ca4616fbf9f0',
      events: 3,
      sensors: ['cowrie'],
      last: '2026-09-30T19:25:19.795Z',
    })
    expect(session).not.toHaveProperty('recordingShasum')
  })

  it("reads a source's sessions from the server-side aggregation (APIARY#3557), with exact per-kind counts only when the events hold the whole session", async () => {
    const calls = stub({
      '/api/v1/events': fixtures.eventsSession,
      '/api/v1/sources/203.0.113.4/sessions': {
        total: 2,
        rows: [
          {
            session: 'ca4616fbf9f0',
            events: 3,
            first: '2026-09-30T19:25:00.000Z',
            last: '2026-09-30T19:25:19.795Z',
          },
          {
            session: 'older-session',
            events: 40,
            first: '2026-09-29T10:00:00.000Z',
            last: '2026-09-29T10:05:00.000Z',
          },
        ],
      },
    })
    const sessions = await live('getSourceSessions')('203.0.113.4', '7d')
    const aggregation = calls.find((url) => url.includes('/sessions'))!
    expect(params(aggregation)).toEqual({ range: '7d' })
    expect(sessions.map((s) => s.id)).toEqual(['ca4616fbf9f0', 'older-session'])
    // All three events of the first session are in the rows: exact counts.
    expect(sessions[0]).toMatchObject({
      srcIp: '203.0.113.4',
      events: 3,
      sensors: ['cowrie'],
      first: '2026-09-30T19:25:00.000Z',
    })
    expect(typeof sessions[0].commands).toBe('number')
    // The second is past the event window: it is listed with its real event
    // count, and its per-kind counts are absent rather than a placeholder 0.
    expect(sessions[1]).toMatchObject({ events: 40, sensors: [] })
    expect(sessions[1]).not.toHaveProperty('logins')
    expect(sessions[1]).not.toHaveProperty('commands')
  })

  it("reads a source's sessions at the 30-day preset for All time, which the aggregation does not take", async () => {
    const calls = stub({
      '/api/v1/events': fixtures.eventsIp,
      '/api/v1/sources/203.0.113.4/sessions': { total: 0, rows: [] },
    })
    await live('getSourceSessions')('203.0.113.4', 'all')
    const aggregation = calls.find((url) => url.includes('/sessions'))!
    expect(params(aggregation)).toEqual({ range: '30d' })
  })

  it("reads a payload's delivery in one read: the rows, and the sessions and sources the backend counted (#578)", async () => {
    const calls = stub({
      '/api/v1/payloads/': {
        events: fixtures.eventsIp.rows,
        sessions: [
          {
            id: 's1',
            srcIp: '',
            sensors: [],
            first: '2026-10-01T00:00:00Z',
            last: '2026-10-01T00:01:00Z',
            events: 7,
          },
        ],
        sources: [
          { id: '203.0.113.4', label: '203.0.113.4', count: 100 },
          { id: '198.51.100.7', label: '198.51.100.7', count: 20 },
        ],
      },
    })
    const delivery = await live('getPayloadDelivery')(
      'd41d8cd98f00b204e9800998ecf8427e',
    )
    expect(calls.map((url) => new URL(url).pathname)).toEqual([
      '/api/v1/payloads/d41d8cd98f00b204e9800998ecf8427e/delivery/page',
    ])
    expect(delivery.events).toHaveLength(2)
    expect(delivery.events[0]).toMatchObject({ srcIp: '203.0.113.4' })
    expect(delivery.sources).toEqual([
      { id: '203.0.113.4', label: '203.0.113.4', count: 100 },
      { id: '198.51.100.7', label: '198.51.100.7', count: 20 },
    ])
    expect(delivery.sessions).toEqual([
      {
        id: 's1',
        srcIp: '',
        sensors: [],
        first: '2026-10-01T00:00:00Z',
        last: '2026-10-01T00:01:00Z',
        events: 7,
      },
    ])
  })
})

describe('the single-entity reads', () => {
  it("reads a source's attacker identity, typed as the page entity", async () => {
    const calls = stub({
      '/api/v1/sources/203.0.113.4/identities': fixtures.identity,
    })
    const identity = await live('getSourceIdentity')('203.0.113.4')
    expect(new URL(calls[0]).pathname).toBe(
      '/api/v1/sources/203.0.113.4/identities',
    )
    expect(identity).toMatchObject({
      id: fixtures.identity.id,
      ips: ['203.0.113.4'],
      destIps: 1,
      portsTouched: 1,
    })
    expect(identity).not.toHaveProperty('dest_ips')
  })

  it('answers null for an address with no identity: the 404 is the answer, not a failure', async () => {
    stub({ '/api/v1/sources/203.0.113.9/identities': { status: 404 } })
    expect(await live('getSourceIdentity')('203.0.113.9')).toBeNull()
  })

  it("reads a source's network document (APIARY#3557): the AS number, organization and country", async () => {
    const calls = stub({
      '/api/v1/sources/203.0.113.4/network': {
        ip: '203.0.113.4',
        asn: 64496,
        organization: 'Example Net',
        provider: 'hosting',
        country: 'NL',
        events: 12,
      },
      '/api/v1/sources': fixtures.sources,
      '/api/v1/campaigns': fixtures.campaignsEmpty,
    })
    const network = await live('getSourceNetwork')('203.0.113.4')
    expect(calls.map((url) => new URL(url).pathname).sort()).toEqual([
      '/api/v1/campaigns',
      '/api/v1/sources',
      '/api/v1/sources/203.0.113.4/network',
    ])
    expect(network).toMatchObject({
      cidr: '203.0.113.0/24',
      asn: 'AS64496',
      org: 'Example Net',
      country: 'NL',
    })
    expect(network!.neighbours.map((n) => n.ip)).toEqual(['203.0.113.5'])
  })

  it("falls back to the ip profile for a source's network when the network document 404s", async () => {
    const calls = stub({
      '/api/v1/sources/203.0.113.4/network': { status: 404 },
      '/api/v1/investigate/ip/': fixtures.ipProfile,
      '/api/v1/sources': fixtures.sources,
      '/api/v1/campaigns': fixtures.campaignsEmpty,
    })
    const network = await live('getSourceNetwork')('203.0.113.4')
    expect(calls.map((url) => new URL(url).pathname).sort()).toEqual([
      '/api/v1/campaigns',
      '/api/v1/investigate/ip/203.0.113.4',
      '/api/v1/sources',
      '/api/v1/sources/203.0.113.4/network',
    ])
    expect(params(calls.find((url) => url.includes('/sources?'))!)).toEqual({
      offset: '0',
      size: '1000',
    })
    expect(network).toMatchObject({
      cidr: '203.0.113.0/24',
      org: fixtures.ipProfile.asn,
      country: fixtures.ipProfile.country,
    })
    expect(network!.neighbours.map((n) => n.ip)).toEqual(['203.0.113.5'])
    expect(network).not.toHaveProperty('campaign')
    // The profile's `as_number` (APIARY#3696) names the AS.
    expect(network).toMatchObject({ asn: 'AS8560' })
  })

  it('answers null for a network whose address has no events', async () => {
    stub({
      '/api/v1/sources/203.0.113.9/network': { status: 404 },
      '/api/v1/investigate/ip/': { status: 404 },
      '/api/v1/sources': fixtures.sources,
      '/api/v1/campaigns': fixtures.campaignsEmpty,
    })
    expect(await live('getSourceNetwork')('203.0.113.9')).toBeNull()
  })

  it("reads an AS from its aggregation (APIARY#3557): organization, members, the AS's own events and first/last seen", async () => {
    const calls = stub({
      '/api/v1/investigate/asn/': {
        asn: 64496,
        organization: 'Example Net',
        provider: 'hosting',
        events: 512,
        sources_total: 2,
        first: '2026-09-01T00:00:00Z',
        last: '2026-10-01T00:00:00Z',
        sources: [
          { key: '203.0.113.4', count: 500 },
          { key: '203.0.113.5', count: 12 },
        ],
      },
      '/api/v1/events': fixtures.eventsIp,
      '/api/v1/sources': fixtures.sources,
    })
    const asn = await live('getAsn')('64496')
    expect(new URL(calls[0]).pathname).toBe('/api/v1/investigate/asn/AS64496')
    expect(params(calls.find((url) => url.includes('/events'))!)).toMatchObject(
      { asn: '64496', since: '365d' },
    )
    expect(asn).toMatchObject({ asn: 'AS64496', orgs: ['Example Net'] })
    expect(asn!.group.members.map((m) => m.ip).sort()).toEqual([
      '203.0.113.4',
      '203.0.113.5',
    ])
    expect(asn!.group).toMatchObject({
      totalMatches: 512,
      first: '2026-09-01T00:00:00Z',
      last: '2026-10-01T00:00:00Z',
    })
  })

  it("profiles an AS's members the top 1000 lacks through `ips=`", async () => {
    const seen: string[] = []
    const calls = stub({
      '/api/v1/investigate/asn/': {
        asn: 64496,
        organization: 'Example Net',
        provider: 'hosting',
        events: 512,
        sources_total: 3,
        first: '2026-09-01T00:00:00Z',
        last: '2026-10-01T00:00:00Z',
        sources: [
          { key: '203.0.113.4', count: 500 },
          { key: '198.51.100.7', count: 8 },
          { key: '198.51.100.8', count: 4 },
        ],
      },
      '/api/v1/events': fixtures.eventsIp,
      '/api/v1/sources': sourcesRoute(
        fixtures.sources,
        ['198.51.100.7', '198.51.100.8'],
        seen,
      ),
    })
    const asn = await live('getAsn')('64496')
    expect(seen).toEqual(['198.51.100.7,198.51.100.8'])
    expect(
      calls.filter((url) =>
        new URL(url).pathname.startsWith('/api/v1/investigate/ip/'),
      ),
    ).toEqual([])
    expect(asn!.group.members.map((m) => m.ip)).toEqual([
      '203.0.113.4',
      '198.51.100.7',
      '198.51.100.8',
    ])
    expect(asn!.group.members[1]).toMatchObject({
      org: 'Net of 198.51.100.7',
      events: 7,
    })
  })

  it('answers null for an AS with no events, and for an id that is not an AS number, without calling the backend for the latter', async () => {
    const calls = stub({ '/api/v1/investigate/asn/': { status: 404 } })
    expect(await live('getAsn')('AS64511')).toBeNull()
    expect(await live('getAsn')('Example Net')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('reads a session summary from its aggregation', async () => {
    stub({
      '/api/v1/investigate/session/': {
        id: 's1',
        events: 9,
        first: '2026-10-01T00:00:00Z',
        last: '2026-10-01T00:02:00Z',
        sensors: [{ key: 'cowrie', count: 9 }],
        commands: [{ key: 'uname -a', count: 2 }],
        sources: [{ key: '203.0.113.4', count: 9 }],
      },
    })
    expect(await live('getSessionSummary')('s1')).toEqual({
      id: 's1',
      srcIp: '203.0.113.4',
      sensors: ['cowrie'],
      first: '2026-10-01T00:00:00Z',
      last: '2026-10-01T00:02:00Z',
      events: 9,
    })
  })
})

describe('the identity and campaign pages', () => {
  const [listed, ...unlisted] = groups.memberIps
  const sources = {
    total_unique: 1,
    truncated: false,
    rows: [
      {
        ip: listed,
        country: 'NL',
        events: 12,
        logins: 0,
        sessions: 0,
        sensors: ['zeek'],
        first: '2026-10-01T00:00:00Z',
        last: '2026-10-09T00:00:00Z',
      },
    ],
  }

  it('builds an identity from its document, its events and a profile for every member', async () => {
    const seen: string[] = []
    const calls = stub({
      '/api/v1/investigate/identity/': groups.identity,
      '/api/v1/events': groups.events,
      '/api/v1/sources': sourcesRoute(sources, unlisted, seen),
    })
    const entity = await live('getIdentity')(groups.identity.id)
    const paths = calls.map((url) => new URL(url).pathname)
    expect(paths[0]).toBe(`/api/v1/investigate/identity/${groups.identity.id}`)
    expect(params(calls.find((url) => url.includes('/events?'))!)).toEqual({
      offset: '0',
      size: '100',
      ips: groups.memberIps.join(','),
      since: '365d',
    })
    // APIARY#3909: the members the top 1000 does not hold are one `ips=` call, never one investigate/ip each.
    expect(
      paths.filter((path) => path.startsWith('/api/v1/investigate/ip/')),
    ).toEqual([])
    expect(seen).toEqual([unlisted.join(',')])
    expect(entity!.identity).toMatchObject({
      id: groups.identity.id,
      ips: groups.memberIps,
    })
    expect(entity!.group.members.map((m) => m.ip)).toEqual(groups.memberIps)
    expect(entity!.group.members[0]).toMatchObject({
      ip: listed,
      country: 'NL',
      events: 12,
      org: '',
    })
    expect(entity!.group.members[1]).toEqual({
      ip: unlisted[0],
      country: 'NL',
      org: `Net of ${unlisted[0]}`,
      events: 7,
      logins: 0,
      sessions: 2,
      sensors: ['cowrie', 'zeek'],
      first: '2026-10-01T00:00:00Z',
      last: '2026-10-09T00:00:00Z',
    })
    expect(entity!.group.totalMatches).toBe(groups.events.total)
    expect(entity!.group.events).toHaveLength(groups.events.rows.length)
    expect(entity!.group.tunnelConnections).toBe(0)
  })

  it('makes no `ips=` call when the top 1000 holds every member', async () => {
    const seen: string[] = []
    const all = {
      ...sources,
      rows: groups.memberIps.map((ip) => ({ ...sources.rows[0], ip })),
    }
    const calls = stub({
      '/api/v1/investigate/identity/': groups.identity,
      '/api/v1/events': groups.events,
      '/api/v1/sources': sourcesRoute(all, [], seen),
    })
    const entity = await live('getIdentity')(groups.identity.id)
    expect(seen).toEqual([])
    expect(
      calls.filter((url) => new URL(url).pathname === '/api/v1/sources'),
    ).toHaveLength(1)
    expect(entity!.group.members).toHaveLength(groups.memberIps.length)
  })

  it('reads at most 50 members of a wider identity in one `ips=` call and drops a member the backend has no row for', async () => {
    const wide = {
      ...groups.identity,
      ips: Array.from({ length: 80 }, (_, i) => `198.51.100.${i + 1}`),
    }
    const seen: string[] = []
    // The backend knows 10 of the 50 addresses asked for (and one past them).
    const known = [...wide.ips.slice(0, 10), wide.ips[60]]
    const calls = stub({
      '/api/v1/investigate/identity/': wide,
      '/api/v1/events': groups.events,
      '/api/v1/sources': sourcesRoute(sources, known, seen),
    })
    const entity = await live('getIdentity')(groups.identity.id)
    expect(
      params(calls.find((url) => url.includes('/events?'))!).ips.split(','),
    ).toHaveLength(50)
    expect(seen).toHaveLength(1)
    expect(seen[0].split(',')).toEqual(wide.ips.slice(0, 50))
    expect(entity!.identity.ips).toHaveLength(80)
    expect(entity!.group.members.map((m) => m.ip)).toEqual(
      wide.ips.slice(0, 10),
    )
  })

  it('answers an identity none of whose members has events with no members', async () => {
    stub({
      '/api/v1/investigate/identity/': groups.identity,
      '/api/v1/events': groups.events,
      '/api/v1/sources': sourcesRoute({ ...sources, rows: [] }),
    })
    expect(
      (await live('getIdentity')(groups.identity.id))!.group.members,
    ).toEqual([])
  })

  it('answers null for an unknown identity, and throws when the events read fails', async () => {
    stub({ '/api/v1/investigate/identity/': { status: 404 } })
    expect(await live('getIdentity')('missing')).toBeNull()
    stub({
      '/api/v1/investigate/identity/': groups.identity,
      '/api/v1/events': { status: 502 },
      '/api/v1/sources': sources,
    })
    await expect(
      live('getIdentity')(groups.identity.id),
    ).rejects.toBeInstanceOf(ApiError)
  })

  it('builds a campaign from the one read the backend composes and folds (#578)', async () => {
    const records = groups.cidr.correlation.records
    const calls = stub({
      '/api/v1/campaigns/': {
        campaign: groups.campaign,
        events: records,
        correlation: {
          total: groups.cidr.correlation.total,
          tunnel_connections: 0,
          tunnel_os_guesses: [],
          sensors: [{ id: 'cowrie', label: 'cowrie', count: 2 }],
          sensors_total: 1,
        },
        group: {
          members: [
            {
              ip: '198.51.100.73',
              country: '',
              org: '',
              events: 1,
              logins: 0,
              sessions: 1,
              sensors: ['cowrie'],
              first: 'a',
              last: 'a',
            },
            {
              ip: '198.51.100.75',
              country: '',
              org: '',
              events: 1,
              logins: 0,
              sessions: 1,
              sensors: ['cowrie'],
              first: 'b',
              last: 'b',
            },
          ],
          countries: [],
          networks: [
            { id: '198.51.100.0/24', label: '198.51.100.0/24', count: 2 },
          ],
          ports: [],
          credentials: [],
          commands: [],
          payloads: [],
        },
        shared: [],
      },
    })
    const entity = await live('getCampaign')('198.51.100.0/24')
    expect(calls.map((url) => new URL(url).pathname)).toEqual([
      '/api/v1/campaigns/198.51.100.0%2F24/page',
    ])
    expect(entity!.campaign).toMatchObject({
      cidr: '198.51.100.0/24',
      score: groups.campaign.score,
      uniqueIps: groups.campaign.unique_ips,
    })
    expect(entity!.group.members.map((m) => m.ip)).toEqual([
      '198.51.100.73',
      '198.51.100.75',
    ])
    expect(entity!.group.events).toHaveLength(records.length)
    expect(entity!.group.totalMatches).toBe(groups.cidr.correlation.total)
    expect(entity!.group.sensorsTotal).toBe(1)
  })

  it('answers null for an unknown campaign, and an error for a failed read', async () => {
    stub({ '/api/v1/campaigns/': { status: 404 } })
    expect(await live('getCampaign')('192.0.2.0/24')).toBeNull()
    stub({ '/api/v1/campaigns/': { status: 502 } })
    await expect(live('getCampaign')('192.0.2.0/24')).rejects.toBeInstanceOf(
      ApiError,
    )
  })
})

describe('the blocklist', () => {
  it('reads the block list and keeps only the blocks that hold now', async () => {
    const calls = stub({
      '/api/v1/investigate/blocked-ips': fixtures.blockedEmpty,
    })
    expect(await live('getBlockedIps')()).toEqual([])
    expect(new URL(calls[0]).pathname).toBe('/api/v1/investigate/blocked-ips')
  })

  it('applies the backend rule: blocked with no expiry or a future one, and nothing lapsed or unblocked', () => {
    const now = Date.parse('2026-10-09T12:00:00Z')
    const wire = {
      total: 4,
      rows: [
        {
          IP: '203.0.113.1',
          Blocked: true,
          BlockedBy: 'ops',
          BlockedAt: '2026-10-01T00:00:00Z',
          ExpiresAt: null,
        },
        {
          IP: '203.0.113.2',
          Blocked: true,
          BlockedBy: 'ops',
          BlockedAt: '2026-10-01T00:00:00Z',
          ExpiresAt: '2026-10-20T00:00:00Z',
        },
        {
          IP: '203.0.113.3',
          Blocked: true,
          BlockedBy: 'ops',
          BlockedAt: '2026-09-01T00:00:00Z',
          ExpiresAt: '2026-10-01T00:00:00Z',
        },
        { IP: '203.0.113.4', Blocked: false, ExpiresAt: null },
      ],
    }
    expect(activeBlockIps(wire, now)).toEqual(['203.0.113.1', '203.0.113.2'])
  })
})

describe('a list read that fails throws, and never answers empty', () => {
  it.each([
    ['getSourceEvents', ['203.0.113.4', '24h'], '/api/v1/events'],
    ['getSourceSessions', ['203.0.113.4', '24h'], '/api/v1/events'],
    ['getSessionEvents', ['ca4616fbf9f0'], '/api/v1/events'],
    [
      'getPayloadDelivery',
      ['d41d8cd98f00b204e9800998ecf8427e'],
      '/api/v1/events',
    ],
    ['getBlockedIps', [], '/api/v1/investigate/blocked-ips'],
  ] as const)('%s throws on a 404 and on a 502', async (name, args, path) => {
    stub({ [path]: { status: 404 } })
    await expect(liveNamed(name)(...args)).rejects.toMatchObject({
      kind: 'unavailable',
    })
    stub({ [path]: { status: 502 } })
    await expect(liveNamed(name)(...args)).rejects.toBeInstanceOf(ApiError)
  })

  it('throws when the source list behind a network read is missing', async () => {
    stub({
      '/api/v1/investigate/ip/': fixtures.ipProfile,
      '/api/v1/sources': { status: 404 },
      '/api/v1/campaigns': fixtures.campaignsEmpty,
    })
    await expect(live('getSourceNetwork')('203.0.113.4')).rejects.toMatchObject(
      { kind: 'unavailable' },
    )
  })
})

describe('the IOC and entity reads (APIARY#3572)', () => {
  const iocDetail = {
    id: 'command:uname -a',
    kind: 'command',
    value: 'uname -a',
    range: '30d',
    events: 240,
    first_seen: '2026-09-10T00:00:00Z',
    last_seen: '2026-10-08T00:00:00Z',
    sources_total: 3,
    sessions_total: 90,
    sensors: [{ key: 'cowrie', count: 240 }],
    sources: [{ key: '203.0.113.4', count: 200 }],
    sessions: [
      {
        session: 'ca4616fbf9f0',
        events: 3,
        first: '2026-10-08T00:00:00Z',
        last: '2026-10-08T00:00:05Z',
      },
    ],
    payloads: [{ key: 'd41d8cd98f00b204e9800998ecf8427e', count: 2 }],
    recent_events: [
      {
        id: 'ev1',
        time: '2026-10-08T00:00:05Z',
        sensor: 'cowrie',
        src_ip: '203.0.113.4',
        country: 'DE',
        kind: 'command',
        proto: 'ssh',
        detail: 'uname -a',
        session: 'ca4616fbf9f0',
      },
    ],
  }

  it('reads one indicator: exact totals, its events, sessions and payloads, in one call', async () => {
    const calls = stub({ '/api/v1/ioc/': iocDetail })
    const ioc = await live('getIoc')('command', 'uname -a')
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]).pathname).toBe('/api/v1/ioc/command/uname%20-a')
    expect(params(calls[0])).toEqual({ range: '30d' })
    expect(ioc!.events).toHaveLength(1)
    expect(ioc!.events[0]).toMatchObject({
      id: 'ev1',
      type: 'command.input',
      srcIp: '203.0.113.4',
      sessionId: 'ca4616fbf9f0',
    })
    expect(ioc!.group).toMatchObject({
      totalMatches: 240,
      first: '2026-09-10T00:00:00Z',
      last: '2026-10-08T00:00:00Z',
    })
    // The addresses, profiled, are getIocMembers' (apiary-dashboard#634).
    expect(ioc!.group.members).toEqual([])
    expect(ioc!.sessions).toEqual([
      expect.objectContaining({ id: 'ca4616fbf9f0', events: 3 }),
    ])
    expect(ioc!.payloads).toEqual([
      {
        id: 'd41d8cd98f00b204e9800998ecf8427e',
        label: 'd41d8cd98f00b204e9800998ecf8427e',
        count: 2,
      },
    ])
  })

  it("reads an indicator's addresses as the backend profiled them, with their networks (apiary-dashboard#634)", async () => {
    const row = fixtures.sources.rows[0]
    const networks = [
      { id: '203.0.113.0/24', label: '203.0.113.0/24', count: 1 },
    ]
    const calls = stub({
      '/api/v1/ioc/': { rows: [{ ...row, org: 'Example Net' }], networks },
    })
    const members = await live('getIocMembers')('command', 'uname -a')
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]).pathname).toBe(
      '/api/v1/ioc/command/uname%20-a/members',
    )
    expect(params(calls[0])).toEqual({ range: '30d' })
    expect(members!.members).toEqual([
      expect.objectContaining({ ip: row.ip, org: 'Example Net' }),
    ])
    expect(members!.networks).toEqual(networks)
    expect(await live('getIocMembers')('persona', 'x')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('answers null for an indicator not seen, and for a kind the backend has no such thing as, without asking', async () => {
    const calls = stub({ '/api/v1/ioc/': { status: 404 } })
    expect(await live('getIoc')('command', 'never-seen')).toBeNull()
    expect(await live('getIoc')('persona', 'x')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('reads the IOC catalog: every kind, last seen when known', async () => {
    const empty = {
      hash: [],
      domain: [],
      url: [],
      credential: [],
      command: [],
      fingerprint: [],
      cve: [],
      signature: [],
      username: [],
      password: [],
    }
    const calls = stub({
      '/api/v1/ioc/catalog': {
        range: '30d',
        size: 100,
        truncated: [],
        kinds: {
          ...empty,
          cve: [
            {
              id: 'cve:CVE-2026-24061',
              kind: 'cve',
              value: 'CVE-2026-24061',
              events: 9,
              sources: 2,
              sessions: 3,
              first_seen: null,
              last_seen: '2026-10-08T00:00:00Z',
            },
          ],
        },
      },
    })
    const catalog = await live('getIocCatalog')()
    expect(params(calls[0])).toEqual({ size: '100', range: '30d' })
    expect(Object.keys(catalog)).toHaveLength(11)
    expect(catalog.cve).toEqual([
      {
        id: 'cve:CVE-2026-24061',
        kind: 'cve',
        value: 'CVE-2026-24061',
        events: 9,
        sources: 2,
        sessions: 3,
        last: '2026-10-08T00:00:00Z',
      },
    ])
    expect(catalog.hash).toEqual([])
  })

  it.each([
    ['source', '203.0.113.4', 'ip:203.0.113.4'],
    ['network', '203.0.113.0/24', 'cidr:203.0.113.0/24'],
    ['asn', 'AS64496', 'asn:64496'],
    // An AS label with the org after the number (older documents' `asn`).
    ['asn', 'AS9541 Cyber Internet Services (Pvt) Ltd.', 'asn:9541'],
    // Payload and AS clusters are backend entities of their own.
    [
      'cluster',
      'payload:d41d8cd98f00b204e9800998ecf8427e',
      'payload:d41d8cd98f00b204e9800998ecf8427e',
    ],
    ['cluster', 'asn:AS64496', 'asn:64496'],
    ['cluster', 'provider:hosting', 'cluster:provider:hosting'],
    ['cluster', 'fingerprint:abc', 'cluster:fingerprint:abc'],
    ['ioc', 'command:uname -a', 'ioc:command:uname -a'],
  ] as const)(
    'reads a %s timeline under the backend entity id',
    async (kind, id, entity) => {
      const calls = stub({
        '/api/v1/entities/': {
          id: entity,
          entity: { kind, value: id },
          range: '30d',
          total: 2,
          items: [
            {
              id: 'a1',
              at: '2026-10-08T00:00:05Z',
              kind: 'alert',
              title: 'ET SCAN',
              detail: '203.0.113.4 · suricata',
              severity: 'high',
              href: '/events/a1',
            },
            {
              id: 'e1',
              at: '2026-10-08T00:00:00Z',
              kind: 'event',
              title: 'login',
              detail: '',
              severity: null,
              href: '/events/e1',
            },
          ],
        },
      })
      const items = await live('getEntityTimeline')(kind, id, 'all')
      expect(decodeURIComponent(new URL(calls[0]).pathname)).toBe(
        `/api/v1/entities/${entity}/timeline`,
      )
      expect(params(calls[0])).toEqual({ range: '30d', limit: '500' })
      expect(items[0]).toEqual({
        id: 'a1',
        at: '2026-10-08T00:00:05Z',
        kind: 'alert',
        title: 'ET SCAN',
        detail: '203.0.113.4 · suricata',
        severity: 'high',
        href: '/events/a1',
      })
      // Unrated, empty detail: absent, never `info` or ''.
      expect(items[1]).not.toHaveProperty('severity')
      expect(items[1]).not.toHaveProperty('detail')
    },
  )

  it('reads one page of a timeline as the backend cut and counted it (#450)', async () => {
    const calls = stub({
      '/api/v1/entities/': {
        id: 'ip:203.0.113.4',
        entity: { kind: 'ip', value: '203.0.113.4' },
        range: '7d',
        total: 720,
        items: [],
        paging: {
          page: 2,
          pages: 10,
          size: 50,
          total: 500,
          next: 'n',
          prev: 'p',
          range_text: '51–100 of 500',
        },
        kinds: [{ value: 'all', label: 'All (500)' }],
        kind: 'all',
        note: 'The timeline lists the newest 500 entries.',
      },
    })
    const read = live('getTimelinePage')
    const span = '2026-11-01T00:00Z..2026-11-08T00:00Z'
    const page = await read('source', '203.0.113.4', span, {
      kind: 'all',
      page: 2,
      cursor: 'n1',
    })
    await read('asn', 'AS64496', span, { kind: 'alert', page: 1 })
    // A source reads the span itself; the others the widest window they take.
    expect(params(calls[0])).toEqual({
      range: span,
      size: '50',
      kind: 'all',
      page: '2',
      cursor: 'n1',
    })
    expect(params(calls[1])).toEqual({
      range: '30d',
      size: '50',
      kind: 'alert',
      page: '1',
    })
    expect(page).toMatchObject({
      paging: { page: 2, total: 500, next: 'n', rangeText: '51–100 of 500' },
      kinds: [{ value: 'all', label: 'All (500)' }],
      note: 'The timeline lists the newest 500 entries.',
    })
  })

  it('reads related entities, keeping the reason as the note when the backend gives no note', async () => {
    stub({
      '/api/v1/entities/': {
        id: 'ip:203.0.113.4',
        entity: { kind: 'ip', value: '203.0.113.4' },
        range: '30d',
        groups: [
          {
            kind: 'payload',
            label: 'Payloads',
            items: [
              {
                id: 'd41d8',
                label: 'd41d8…',
                note: null,
                count: 2,
                reason: 'downloaded by this source',
              },
            ],
          },
          { kind: 'session', label: 'Sessions', items: [] },
        ],
      },
    })
    expect(await live('getRelated')('source', '203.0.113.4')).toEqual([
      {
        kind: 'payload',
        label: 'Payloads',
        items: [
          { id: 'd41d8', label: 'd41d8…', note: 'downloaded by this source' },
        ],
      },
    ])
  })

  it('reads related entities over the backend default 7-day window, which stays under the gateway timeout', async () => {
    const calls = stub({
      '/api/v1/entities/': {
        id: 'asn:21859',
        entity: { kind: 'asn', value: '21859' },
        range: '7d',
        groups: [],
      },
    })
    await live('getRelated')('asn', 'AS21859')
    expect(params(calls[0])).toEqual({ range: '7d' })
  })

  it('relates an event through its own source, session and sensor, then what its source relates to', async () => {
    const calls = stub({
      '/api/v1/event/': {
        id: 'ev1',
        time: '2026-10-08T00:00:00Z',
        sensor: 'cowrie',
        src_ip: '203.0.113.4',
        session: 'ca4616fbf9f0',
        record: {},
      },
      '/api/v1/entities/': {
        id: 'ip:203.0.113.4',
        entity: { kind: 'ip', value: '203.0.113.4' },
        range: '30d',
        groups: [
          {
            kind: 'asn',
            label: 'Autonomous system',
            items: [
              {
                id: '64496',
                label: 'AS64496',
                note: null,
                count: 9,
                reason: '',
              },
            ],
          },
        ],
      },
    })
    const related = await live('getRelated')('event', 'ev1')
    expect(related.map((g) => g.kind)).toEqual([
      'source',
      'session',
      'sensor',
      'asn',
    ])
    expect(decodeURIComponent(new URL(calls[1]).pathname)).toBe(
      '/api/v1/entities/ip:203.0.113.4/related',
    )
  })

  it("reads the event facets over the explorer's own filters", async () => {
    const list = (value: string) => [{ value, count: 3 }]
    const calls = stub({
      '/api/v1/facets/events': {
        kind: 'events',
        total: 3,
        sensors: list('cowrie'),
        sources: list('203.0.113.4'),
        countries: list('DE'),
        protocols: list('ssh'),
        ports: list('22'),
        signatures: [],
        kinds: list('login'),
        personas: [],
        providers: list('hosting'),
        cities: list('Berlin'),
      },
    })
    const facets = await live('getFacets')('events', { sensor: 'cowrie' })
    expect(params(calls[0])).toMatchObject({ sensor: 'cowrie' })
    expect(facets.sensors).toEqual([{ value: 'cowrie', count: 3 }])
    expect(facets.signatures).toEqual([])
  })
})
