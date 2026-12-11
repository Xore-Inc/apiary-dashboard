// APIARY#4339 feeds-2: the reputation adapters (list badges, per-source answer, lookup quota).
import { describe, expect, it } from 'vitest'
import { feedFreshnessOf } from './api'
import { iocCatalog, reputation } from './adapters/entities'
import { sourceProfiles } from './adapters/sources'

describe('reputation badges on lists', () => {
  it('carries the badge on a source row only when the backend sent one', () => {
    const row = {
      ip: '203.0.113.42',
      country: 'NL',
      events: 5,
      logins: 1,
      sessions: 1,
      sensors: ['cowrie'],
      first: '2026-12-01T00:00:00Z',
      last: '2026-12-05T00:00:00Z',
    }
    const [flagged, clean] = sourceProfiles({
      total_unique: 2,
      truncated: false,
      rows: [
        {
          ...row,
          rep: {
            level: 'malicious',
            flagged: 3,
            names: ['cins-army', 'feodo-tracker', 'otx'],
          },
        },
        { ...row, ip: '203.0.113.43' },
      ],
    })
    expect(flagged.rep).toEqual({
      level: 'malicious',
      flagged: 3,
      names: ['cins-army', 'feodo-tracker', 'otx'],
    })
    expect('rep' in clean).toBe(false)
  })

  it('carries the badge on hash and domain rows of the IOC catalog', () => {
    const sha =
      'ca076102fad87da50fd422d479fd2c8f0ed5ec8466b6d4282a36c99b236b7354'
    const rows = iocCatalog({
      range: '30d',
      size: 100,
      kinds: {
        hash: [
          {
            id: `hash:${sha}`,
            kind: 'hash',
            value: sha,
            events: 9,
            sources: 2,
            sessions: 3,
            first_seen: null,
            last_seen: '2026-12-05T00:00:00Z',
            rep: {
              level: 'suspicious',
              flagged: 2,
              names: ['misp-circl', 'virustotal'],
            },
          },
        ],
        domain: [
          {
            id: 'domain:evil.example.net',
            kind: 'domain',
            value: 'evil.example.net',
            events: 1,
            sources: 1,
            sessions: 1,
            first_seen: null,
            last_seen: null,
          },
        ],
      },
      truncated: [],
    })
    expect(rows.hash[0].rep?.level).toBe('suspicious')
    expect(rows.domain[0].rep).toBeUndefined()
    expect(rows.url).toEqual([])
  })
})

describe('reputation', () => {
  it('maps every source of an indicator with its version and pulses', () => {
    const map = reputation({
      checked_at: '2026-12-05T12:00:00Z',
      rows: {
        '203.0.113.42': {
          level: 'malicious',
          flagged: 2,
          sources: [
            {
              source: 'feodo-tracker',
              kind: 'feed',
              verdict: 'malicious',
              score: null,
              summary: 'botnet C2',
              version: '2026-12-05T0321Z',
              looked_up_at: '',
              reference: 'https://feodotracker.abuse.ch/',
              malware: ['Emotet'],
              tags: [],
              pulses: [],
              ports: [],
              cves: [],
              details: null,
            },
            {
              source: 'otx',
              kind: 'lookup',
              verdict: 'suspicious',
              score: 20,
              summary: 'member of 2 OTX pulse(s)',
              version: 'v1',
              looked_up_at: '2026-12-05T11:00:00Z',
              reference: '',
              malware: [],
              tags: [],
              pulses: [
                {
                  id: 'p1',
                  name: 'Campaign',
                  url: 'https://otx.alienvault.com/pulse/p1',
                },
              ],
              ports: [22],
              cves: ['CVE-2021-44228'],
              details: {},
            },
          ],
        },
      },
    })
    const rep = map['203.0.113.42']
    expect(rep.level).toBe('malicious')
    expect(rep.sources[0]).toMatchObject({
      source: 'feodo-tracker',
      kind: 'feed',
      version: '2026-12-05T0321Z',
      malware: ['Emotet'],
      score: null,
    })
    expect(rep.sources[1]).toMatchObject({
      source: 'otx',
      lookedUpAt: '2026-12-05T11:00:00Z',
      pulses: [{ id: 'p1', name: 'Campaign' }],
      ports: [22],
      cves: ['CVE-2021-44228'],
    })
    expect(reputation({ checked_at: '', rows: {} })).toEqual({})
  })
})

describe('lookup quota in the feed rows', () => {
  it('reads the budget of a lookup service and leaves feeds without one', () => {
    const page = feedFreshnessOf({
      available: true,
      sources: [
        {
          source: 'virustotal',
          kind: 'lookup',
          state: 'fresh',
          status: 'ok',
          version: 'v3',
          stale_after_hours: 6,
          age_hours: 0.2,
          quota: {
            window: 'day',
            limit: 480,
            used: 12,
            remaining: 468,
            interval_s: 15.5,
            backoff_until: null,
            provider_limit: null,
          },
        },
        {
          source: 'greynoise',
          kind: 'lookup',
          state: 'failed',
          quota: {
            window: 'week',
            limit: 40,
            used: 40,
            backoff_until: '2026-12-06T00:00:00Z',
          },
        },
        {
          source: 'cins-army',
          kind: 'ioc',
          state: 'fresh',
          counts: { iocs: 15000 },
        },
      ],
    })
    expect(page.sources[0].quota).toEqual({
      window: 'day',
      limit: 480,
      used: 12,
      remaining: 468,
      intervalS: 15.5,
      backoffUntil: null,
    })
    expect(page.sources[1].quota).toMatchObject({
      window: 'week',
      remaining: 0,
      backoffUntil: '2026-12-06T00:00:00Z',
    })
    expect(page.sources[2].quota).toBeNull()
  })
})
