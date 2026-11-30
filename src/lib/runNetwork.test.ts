import { describe, expect, it } from 'vitest'
import { capeNetwork, linuxNetwork, matchesFilter, offsetLabel, parseRequest, urlOf } from './runNetwork'
import type { SandboxRun } from '#/data/types'

describe('parseRequest', () => {
  it('returns the request line and every header in order, stopping at the blank line', () => {
    const raw = 'GET /a.txt HTTP/1.1\r\nHost: example.test\r\nUser-Agent: agent/1\r\nX-Multi: one: two\r\n\r\nbody'
    expect(parseRequest(raw)).toEqual({
      requestLine: 'GET /a.txt HTTP/1.1',
      headers: [
        { name: 'Host', value: 'example.test' },
        { name: 'User-Agent', value: 'agent/1' },
        { name: 'X-Multi', value: 'one: two' },
      ],
    })
  })
})

describe('matchesFilter', () => {
  it('keeps every row for an empty filter and matches any field case-insensitively', () => {
    expect(matchesFilter(['a'], '  ')).toBe(true)
    expect(matchesFilter(['Example.TEST', '/x'], 'example')).toBe(true)
    expect(matchesFilter(['host', 443], '443')).toBe(true)
    expect(matchesFilter(['host', null], 'nope')).toBe(false)
  })
})

describe('urlOf', () => {
  it('uses the full URL as recorded, or joins host and path', () => {
    expect(urlOf({ host: 'h.test', uri: 'http://h.test/a' })).toBe('http://h.test/a')
    expect(urlOf({ host: 'h.test', uri: '/a' })).toBe('h.test/a')
  })
})

describe('offsetLabel', () => {
  it('shows the offset from the start, or a dash when it is unknown', () => {
    expect(offsetLabel(4.664)).toBe('+4.66 s')
    expect(offsetLabel(null)).toBe('—')
  })
})

describe('capeNetwork', () => {
  const report = {
    signatures: [
      { name: 'stealth_network', severity: 1, description: 'Network activity', categories: ['stealth'] },
      { name: 'c2_beacon', severity: 3, description: 'Beacon', categories: ['network', 'c2'] },
      { name: 'packer_themida', severity: 2, description: 'Packed', categories: ['packer'] },
    ],
    network: {
      http: [{ first_seen: 1000 + 2.5, host: 'h.test', uri: '/p', path: '/p', method: 'GET', port: 80, version: '1.1', 'user-agent': 'UA', count: 2, data: 'GET /p HTTP/1.1\r\nHost: h.test\r\n\r\n' }],
      tcp: [{ src: '10.0.0.5', sport: 49671, dst: '10.0.0.9', dport: 80, time: 4.66 }],
      udp: [{ src: '10.0.0.5', sport: 137, dst: '10.0.0.255', dport: 137, time: 1.07 }],
      dns: [{ request: 'h.test', type: 'A', first_seen: 1000, answers: [{ data: '10.40.50.2', type: 'A' }] }],
    },
  }

  it('turns CAPE records into rows with offsets from the run start', () => {
    const view = capeNetwork(report, 1000, 'abc')
    expect(view.http[0]).toMatchObject({ offset: '+2.50 s', method: 'GET', host: 'h.test', uri: '/p', version: 'HTTP/1.1', count: 2 })
    expect(view.connections.map((c) => c.proto)).toEqual(['TCP', 'UDP'])
    expect(view.connections[0]).toMatchObject({ offset: '+4.66 s', dst: '10.0.0.9', dport: 80 })
    expect(view.dns[0]).toMatchObject({ query: 'h.test', type: 'A', answers: '10.40.50.2', offset: '+0.00 s' })
  })

  it('shows only the network signatures as threats, and says Suricata is not run', () => {
    const view = capeNetwork(report, 1000, 'abc')
    expect(view.threats.map((t) => t.signature)).toEqual(['stealth_network', 'c2_beacon'])
    expect(view.notes.threats.join(' ')).toContain('Suricata')
  })

  it('leaves offsets unknown when the run start is unknown', () => {
    expect(capeNetwork(report, null, 'abc').http[0].offset).toBe('—')
  })
})

describe('linuxNetwork', () => {
  const run = {
    job: 'linux-20261130T192721Z-12013662c71d',
    network: {
      attempts: [
        '19:28:23.670373 connect(5<UDP:[14145]>, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("192.0.2.2")}, 16) = 0',
        '19:28:24.000000 connect(6<TCP:[9]>, {sa_family=AF_INET, sin_port=htons(443), sin_addr=inet_addr("203.0.113.7")}, 16) = -1 ENETUNREACH',
        'not a connect line',
      ],
    },
    dns: ['api.snapcraft.io'],
  } as unknown as SandboxRun

  it('parses the connect() attempts into connections and names the PCAP downloads', () => {
    const view = linuxNetwork(run, run.job)
    expect(view.connections).toEqual([
      { id: 'attempt-0', offset: '19:28:23.670373', proto: 'UDP', src: '—', sport: null, dst: '192.0.2.2', dport: 53, result: '0' },
      { id: 'attempt-1', offset: '19:28:24.000000', proto: 'TCP', src: '—', sport: null, dst: '203.0.113.7', dport: 443, result: '-1 ENETUNREACH' },
    ])
    expect(view.pcaps.map((p) => p.label)).toEqual(['Host capture (PCAP)', 'Guest capture (PCAP)'])
    expect(view.pcaps[0].href).toContain(`/api/artifact/sandbox/${run.job}/${run.job}.host.pcap`)
  })

  it('records HTTP and threats as not recorded, with the reason', () => {
    const view = linuxNetwork(run, run.job)
    expect(view.http).toEqual([])
    expect(view.notes.http[0]).toContain('does not parse HTTP')
    expect(view.threats).toEqual([])
    expect(view.dns[0]).toMatchObject({ query: 'api.snapcraft.io', answers: '—' })
  })
})
