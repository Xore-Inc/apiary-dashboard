import { describe, expect, it } from 'vitest'
import {
  NAV_SECTIONS,
  navHrefFor,
  navItemFor,
  pageFor,
  sectionFor,
  navSectionsFor,
  isAdminPage,
} from './nav'

describe('navigation metadata', () => {
  it("groups the canonical destinations by the analyst's work, four to six to a group", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual([
      'Monitor',
      'Detections',
      'Activity',
      'Attackers',
      'Evidence & output',
    ])
    for (const section of NAV_SECTIONS)
      expect(section.items.length, section.label).toBeGreaterThanOrEqual(4)
    for (const section of NAV_SECTIONS)
      expect(section.items.length, section.label).toBeLessThanOrEqual(6)
    // 26 since APIARY#4339 added Sigma detections under Detections.
    expect(NAV_SECTIONS.flatMap((s) => s.items)).toHaveLength(26)
  })

  it('has one entry per route, and one icon per meaning', () => {
    const items = NAV_SECTIONS.flatMap((s) => s.items)
    expect(new Set(items.map((i) => i.to)).size).toBe(items.length)
    expect(new Set(items.map((i) => i.icon)).size).toBe(items.length)
  })
})

describe('navHrefFor', () => {
  it.each([
    ['/events', '/events'],
    ['/event/evt-1', '/events'],
    ['/events/evt-1', '/events'],
    ['/events/evt-1/raw', '/events'],
    ['/sources/192.0.2.1', '/ips'],
    ['/sources/192.0.2.1/sessions', '/ips'],
    ['/payloads/abc', '/payloads'],
    ['/payloads/abc/ghidra', '/payloads'],
    ['/sessions/abc', '/events'],
    ['/investigate/ip/192.0.2.1', '/ips'],
    ['/investigate/cidr/192.0.2.0%2F26', '/campaigns'],
    ['/investigate/cluster', '/clusters'],
    ['/networks/192.0.2.0%2F26/sources', '/campaigns'],
    ['/campaigns/192.0.2.0%2F26', '/campaigns'],
    ['/clusters/fingerprint/abc', '/clusters'],
    ['/asn/AS64500', '/clusters'],
    ['/identities/abc/why', '/attackers'],
    ['/sensors/cowrie', '/sensors'],
    ['/tty-replay/abc', '/recordings'],
    ['/ioc/cve/CVE-2017-0144/sources', '/iocs'],
    ['/commands', '/iocs'],
    ['/reports/generated/rpt-1', '/reports/generate'],
    ['/reports/definitions/def-1', '/reports/generate'],
    ['/reports/history', '/reports/generate'],
    ['/reports', '/reports/generate'],
    ['/recordings/abc/attacker', '/recordings'],
    ['/alerts/yara%7Cx/members', '/alerts'],
    ['/ml-anomalies/a1/triage', '/ml-anomalies'],
    ['/llm-analysis/l1', '/llm-analysis'],
    ['/agent-campaigns/c1/rules', '/agent-campaigns'],
    ['/canarytokens/triggers/t1', '/canarytokens'],
    ['/credentials/b1', '/credentials'],
    ['/dead-letters', '/source-health'],
    ['/dead-letters/d1', '/source-health'],
    ['/problem-reports/p1', '/source-health'],
    ['/payload-analysis/abc', '/payloads'],
    // A run report is a result of the analyzers, not the report studio's.
    ['/reports/sandbox/job-1', '/payload-workbench/results'],
    ['/reports/cape/abc/area/network', '/payload-workbench/results'],
    ['/sandbox/abc', '/payload-workbench/results'],
    ['/sandbox/vnc', '/payload-workbench/results'],
    ['/ghidra/abc', '/payload-workbench/results'],
    ['/revdeck', '/payload-workbench/results'],
    ['/revdeck/abc', '/payload-workbench/results'],
    ['/cape', '/payload-workbench/results'],
    ['/github-analysis/abc', '/payload-workbench/results'],
  ])('rolls %s up to %s', (pathname, parent) => {
    expect(navHrefFor(pathname)).toBe(parent)
  })

  it('does not roll up look-alike prefixes', () => {
    expect(navHrefFor('/capex')).toBe('/capex')
    expect(navHrefFor('/revdecks')).toBe('/revdecks')
  })
})

describe('breadcrumb labels', () => {
  it('names nav pages by their label and section', () => {
    expect(pageFor('/alerts')).toBe('Alerts')
    expect(sectionFor('/alerts')).toBe('Monitor')
  })

  it('names drill-downs by their prefix and parent section', () => {
    expect(pageFor('/events/evt-1')).toBe('Event')
    expect(sectionFor('/events/evt-1')).toBe('Activity')
    expect(pageFor('/sources/192.0.2.1/timeline')).toBe('Source IP')
    expect(pageFor('/payloads/abc/sandbox')).toBe('Payload')
    expect(pageFor('/event/evt-1')).toBe('Event')
    expect(sectionFor('/event/evt-1')).toBe('Activity')
    expect(navItemFor('/event/evt-1')?.label).toBe('Event explorer')
    expect(pageFor('/revdeck/abc')).toBe('RevDeck result')
    expect(pageFor('/revdeck')).toBe('RevDeck')
    expect(pageFor('/sandbox/vnc')).toBe('Sandbox live view')
  })

  it('names a sensor page after its sensor', () => {
    expect(pageFor('/sensors/cowrie')).toBe('cowrie')
    expect(pageFor('/sensors/cowrie/exposure')).toBe('cowrie')
  })

  it('labels unlisted pages and falls back for unknown ones', () => {
    expect(pageFor('/settings')).toBe('Settings')
    expect(sectionFor('/settings')).toBe('')
    expect(pageFor('/nowhere')).toBe('Dashboard')
  })
})

describe('navSectionsFor', () => {
  const paths = (isAdmin: boolean) =>
    navSectionsFor(isAdmin).flatMap((s) => s.items.map((i) => i.to))

  it('offers a viewer no link to an admin-only page', () => {
    expect(paths(true)).toContain('/auth-events')
    expect(paths(false)).not.toContain('/auth-events')
    expect(paths(false)).toContain('/alerts')
  })
})

describe('isAdminPage', () => {
  it('knows a page a viewer has no entry for, whatever follows it', () => {
    expect(isAdminPage('/auth-events')).toBe(true)
    expect(isAdminPage('/auth-events/abc?x=1')).toBe(true)
    expect(isAdminPage('/automation-profiles')).toBe(true)
    expect(isAdminPage('/alerts')).toBe(false)
    expect(isAdminPage('/')).toBe(false)
  })
})
