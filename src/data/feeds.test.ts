// APIARY#4339: the feed freshness and Sigma detections adapters.
import { describe, expect, it } from 'vitest'
import { detectionsOf, feedFreshnessOf } from './api'

describe('feedFreshnessOf', () => {
  it('maps every source and keeps unknown states from reading fresh', () => {
    const page = feedFreshnessOf({
      checked_at: '2026-12-05T12:00:00Z',
      available: true,
      stale: ['yara-active'],
      sources: [
        {
          source: 'cisa-kev',
          kind: 'knowledge',
          version: '2026.12.04',
          synced_at: '2026-12-05T05:30:00Z',
          status: 'ok',
          state: 'fresh',
          age_hours: 6.5,
          stale_after_hours: 36,
          licence: 'CC0 1.0 Universal',
          rows: 1811,
          counts: { vulnerabilities: 1811 },
        },
        {
          source: 'yara-active',
          kind: 'yara-active',
          state: 'stale',
          age_hours: 80,
          stale_after_hours: 36,
          counts: { active: 14935, note: 'x' },
        },
        { source: 'odd', state: 'weird', age_hours: null },
      ],
    })
    expect(page.available).toBe(true)
    expect(page.stale).toEqual(['yara-active'])
    expect(page.sources[0]).toMatchObject({
      source: 'cisa-kev',
      ageHours: 6.5,
      staleAfterHours: 36,
      rows: 1811,
      licence: 'CC0 1.0 Universal',
    })
    expect(page.sources[1].counts).toEqual({ active: 14935 })
    expect(page.sources[2].state).toBe('stale')
    expect(page.sources[2].ageHours).toBeNull()
    expect(feedFreshnessOf(null)).toEqual({
      checkedAt: '',
      available: false,
      stale: [],
      sources: [],
    })
  })
})

describe('detectionsOf', () => {
  it('flattens a stored hit and the rule rollup', () => {
    const page = detectionsOf({
      range: '7d',
      total: 2,
      levels: [{ key: 'critical', count: 2 }],
      rules: [
        {
          id: 'r1',
          title: 'Log4j RCE CVE-2021-44228 in Fields',
          level: 'critical',
          attack: ['T1190'],
          license: 'DRL 1.1',
          source: 'sigmahq',
          package: 'sigma_emerging_threats_addon',
          release: 'r2026-07-01',
          count: 2,
          sessions: 1,
          sources: 1,
          last: '2026-12-04T10:00:00Z',
        },
      ],
      detections: [
        {
          id: 'd1',
          '@timestamp': '2026-12-04T10:00:00Z',
          rule: {
            id: 'r1',
            title: 'Log4j RCE CVE-2021-44228 in Fields',
            level: 'critical',
            attack: ['T1190'],
          },
          event: {
            index: 'zeek-v1-http-2026.12.04',
            id: 'e1',
            sensor: 'zeek',
            category: 'http',
          },
          session: { id: 'fabc' },
          source: { ip: '192.0.2.7' },
          destination: { port: 8080 },
          detection: { target: 'zeek-http' },
          excerpt: {
            'zeek.uri': '/${jndi:ldap://x}',
            'destination.port': 8080,
          },
        },
      ],
    })
    expect(page.total).toBe(2)
    expect(page.rules[0]).toMatchObject({
      id: 'r1',
      level: 'critical',
      attack: ['T1190'],
      count: 2,
    })
    expect(page.detections[0]).toMatchObject({
      id: 'd1',
      ruleId: 'r1',
      eventId: 'e1',
      sessionId: 'fabc',
      srcIp: '192.0.2.7',
      dstPort: 8080,
      target: 'zeek-http',
    })
    expect(page.detections[0].excerpt['zeek.uri']).toBe('/${jndi:ldap://x}')
    expect(page.detections[0].excerpt['destination.port']).toBe('8080')
    expect(detectionsOf(null)).toEqual({
      range: '',
      total: 0,
      levels: [],
      rules: [],
      detections: [],
      paging: null,
    })
  })
})
