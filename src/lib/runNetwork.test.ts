import { describe, expect, it } from 'vitest'
import {
  bodyPreview,
  capeNetwork,
  eveEpoch,
  gatewayNote,
  idsNotes,
  idsThreats,
  linuxNetwork,
  matchesFilter,
  mergeHttpRows,
  mitmRows,
  offsetLabel,
  parseRequest,
  sslKeysLink,
  urlOf,
} from './runNetwork'
import { idsOf } from '#/data/adapters/evidence'
import { netGwOf } from '#/data/adapters/netgw'
import type { SandboxRun } from '#/data/types'

describe('parseRequest', () => {
  it('returns the request line and every header in order, stopping at the blank line', () => {
    const raw =
      'GET /a.txt HTTP/1.1\r\nHost: example.test\r\nUser-Agent: agent/1\r\nX-Multi: one: two\r\n\r\nbody'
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
    expect(urlOf({ host: 'h.test', uri: 'http://h.test/a' })).toBe(
      'http://h.test/a',
    )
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
      {
        name: 'stealth_network',
        severity: 1,
        description: 'Network activity',
        categories: ['stealth'],
      },
      {
        name: 'c2_beacon',
        severity: 3,
        description: 'Beacon',
        categories: ['network', 'c2'],
      },
      {
        name: 'packer_themida',
        severity: 2,
        description: 'Packed',
        categories: ['packer'],
      },
    ],
    network: {
      http: [
        {
          first_seen: 1000 + 2.5,
          host: 'h.test',
          uri: '/p',
          path: '/p',
          method: 'GET',
          port: 80,
          version: '1.1',
          'user-agent': 'UA',
          count: 2,
          data: 'GET /p HTTP/1.1\r\nHost: h.test\r\n\r\n',
        },
      ],
      tcp: [
        {
          src: '10.0.0.5',
          sport: 49671,
          dst: '10.0.0.9',
          dport: 80,
          time: 4.66,
        },
      ],
      udp: [
        {
          src: '10.0.0.5',
          sport: 137,
          dst: '10.0.0.255',
          dport: 137,
          time: 1.07,
        },
      ],
      dns: [
        {
          request: 'h.test',
          type: 'A',
          first_seen: 1000,
          answers: [{ data: '10.40.50.2', type: 'A' }],
        },
      ],
    },
  }

  it('turns CAPE records into rows with offsets from the run start', () => {
    // The DNS rows come written out by the backend (APIARY#4734).
    const view = capeNetwork(report, 1000, 'abc', undefined, undefined, [
      {
        id: 'dns-0',
        offset: '+0.00 s',
        query: 'h.test',
        type: 'A',
        answers: 'A 10.40.50.2',
        origin: 'synthetic',
        origin_label: 'Synthetic answer',
      },
    ])
    expect(view.http[0]).toMatchObject({
      offset: '+2.50 s',
      method: 'GET',
      host: 'h.test',
      uri: '/p',
      version: 'HTTP/1.1',
      count: 2,
    })
    expect(view.connections.map((c) => c.proto)).toEqual(['TCP', 'UDP'])
    expect(view.connections[0]).toMatchObject({
      offset: '+4.66 s',
      dst: '10.0.0.9',
      dport: 80,
    })
    expect(view.dns[0]).toMatchObject({
      query: 'h.test',
      type: 'A',
      answers: 'A 10.40.50.2',
      offset: '+0.00 s',
      origin: 'Synthetic answer',
    })
  })

  it('shows only the network signatures as threats, and says the task had no Suricata pass', () => {
    const view = capeNetwork(report, 1000, 'abc')
    expect(view.threats.map((t) => t.signature)).toEqual([
      'stealth_network',
      'c2_beacon',
    ])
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
      {
        id: 'attempt-0',
        offset: '19:28:23.670373',
        proto: 'UDP',
        src: '—',
        sport: null,
        dst: '192.0.2.2',
        dport: 53,
        result: '0',
      },
      {
        id: 'attempt-1',
        offset: '19:28:24.000000',
        proto: 'TCP',
        src: '—',
        sport: null,
        dst: '203.0.113.7',
        dport: 443,
        result: '-1 ENETUNREACH',
      },
    ])
    expect(view.pcaps.map((p) => p.label)).toEqual([
      'Host capture (PCAP)',
      'Guest capture (PCAP)',
    ])
    expect(view.pcaps[0].href).toContain(
      `/api/artifact/sandbox/${run.job}/${run.job}.host.pcap`,
    )
  })

  it('records HTTP and threats as not recorded, with the reason', () => {
    const view = linuxNetwork(run, run.job)
    expect(view.http).toEqual([])
    expect(view.notes.http[0]).toContain('does not parse HTTP')
    expect(view.threats).toEqual([])
    expect(view.notes.threats[0]).toContain(
      'from before the sandbox runs had a Suricata pass',
    )
    expect(view.dns[0]).toMatchObject({
      query: 'api.snapcraft.io',
      answers: '—',
    })
  })
})

const mitmFlow = (over: Record<string, unknown> = {}) => ({
  kind: 'http',
  ts_start: 1002.5,
  ts_end: 1003,
  client: '10.0.0.5:4000',
  server_addr: '203.0.113.7:443',
  sni: 'h.test',
  tls_version: 'TLSv1.3',
  cipher: 'TLS_AES_128_GCM_SHA256',
  http_version: 'HTTP/2.0',
  method: 'GET',
  scheme: 'https',
  host: 'h.test',
  port: 443,
  path: '/p?x=1',
  url: 'https://h.test/p?x=1',
  status: 200,
  reason: 'OK',
  content_type: 'text/html',
  request_headers: [
    ['Host', 'h.test'],
    ['User-Agent', 'UA/9'],
  ],
  response_headers: [['Content-Type', 'text/html']],
  request_body: null,
  response_body: {
    size: 5,
    decoded_size: 5,
    sha256: 'ab',
    preview_b64: 'aGVsbG8=',
    truncated: false,
  },
  error: '',
  ...over,
})
const netgw = (flows: unknown[], over: Record<string, unknown> = {}) =>
  netGwOf({
    mode: 'guarded',
    tls_intercept: true,
    tor_exit_country: 'any',
    egress: { verdict: 'allowed: 2 destinations', summary: {} },
    guard: {},
    mitm: {
      flow_count: flows.length,
      flows,
      ssl_keys: { file: 'k.sslkeys.log', bytes: 9 },
    },
    ...over,
  })

describe('mitmRows', () => {
  it('maps an http flow to a row with the offset from the run start, version, status, size and type', () => {
    const [row] = mitmRows(netgw([mitmFlow()]), 1000)
    expect(row).toMatchObject({
      offset: '+2.50 s',
      version: 'HTTP/2.0',
      method: 'GET',
      host: 'h.test',
      uri: 'https://h.test/p?x=1',
      status: 200,
      responseSize: 5,
      contentType: 'text/html',
      userAgent: 'UA/9',
      source: 'mitm',
      flag: '',
    })
    expect(row.mitm?.requestHeaders).toHaveLength(2)
  })

  it('flags a refused TLS handshake with its error and no method or status', () => {
    const rows = mitmRows(
      netgw([
        mitmFlow({
          kind: 'tls_failed_client',
          method: '',
          status: 0,
          error: 'client does not trust the CA',
          http_version: '',
          response_body: null,
        }),
      ]),
      1000,
    )
    expect(rows[0]).toMatchObject({
      flag: 'TLS handshake refused',
      error: 'client does not trust the CA',
      host: 'h.test',
      method: '',
      status: null,
      responseSize: null,
    })
    expect(
      mitmRows(netgw([mitmFlow({ kind: 'tls_failed_server' })]), 1000)[0].flag,
    ).toBe('TLS handshake refused')
  })

  it('leaves the offset unknown without a start, and gives no rows without flows', () => {
    expect(mitmRows(netgw([mitmFlow()]), null)[0].offset).toBe('—')
    expect(mitmRows(undefined, 1000)).toEqual([])
    expect(mitmRows(netGwOf({ mode: 'isolated', mitm: null }), 1000)).toEqual(
      [],
    )
  })
})

describe('mergeHttpRows', () => {
  const report = {
    network: {
      http: [
        {
          first_seen: 1002,
          host: 'h.test',
          uri: 'https://h.test/p?x=2',
          path: '/p',
          method: 'get',
          port: 443,
          version: '1.1',
          count: 1,
          data: 'GET /p HTTP/1.1\r\n\r\n',
        },
        {
          first_seen: 1004,
          host: 'other.test',
          uri: '/q',
          path: '/q',
          method: 'GET',
          port: 80,
          version: '1.1',
          count: 1,
          data: '',
        },
      ],
    },
  }

  it('puts the intercepted rows first and drops the sandbox rows that repeat method, host and path', () => {
    const view = capeNetwork(report, 1000, 'abc', netgw([mitmFlow()]))
    expect(view.http.map((r) => [r.source, r.host, r.uri])).toEqual([
      ['mitm', 'h.test', 'https://h.test/p?x=1'],
      ['sandbox', 'other.test', '/q'],
    ])
    expect(view.notes.http[0]).toContain('intercepting proxy')
  })

  it('keeps a sandbox row whose method differs, and never drops an intercepted row', () => {
    const post = capeNetwork(
      report,
      1000,
      'abc',
      netgw([mitmFlow({ method: 'POST' })]),
    )
    expect(post.http).toHaveLength(3)
    const twice = mergeHttpRows(
      mitmRows(netgw([mitmFlow(), mitmFlow()]), 1000),
      [],
    )
    expect(twice).toHaveLength(2)
  })

  it('shows the sandbox rows unchanged when nothing was intercepted', () => {
    expect(capeNetwork(report, 1000, 'abc').http).toHaveLength(2)
    expect(capeNetwork(report, 1000, 'abc', netgw([])).http).toHaveLength(2)
  })

  it('does not let a refused handshake hide a sandbox row for the same host', () => {
    const view = capeNetwork(
      report,
      1000,
      'abc',
      netgw([mitmFlow({ kind: 'tls_failed_client', method: '', path: '' })]),
    )
    expect(view.http.map((r) => r.source)).toEqual([
      'mitm',
      'sandbox',
      'sandbox',
    ])
  })
})

describe('linuxNetwork with a gateway record', () => {
  const run = (g: unknown) =>
    ({
      job: 'linux-1',
      startedAt: '1970-01-01T00:16:40Z',
      network: { attempts: [] },
      dns: [],
      netgw: g,
    }) as unknown as SandboxRun

  it('shows the intercepted flows as the HTTP rows and a real SSL keys link on the PCAP route', () => {
    const view = linuxNetwork(run(netgw([mitmFlow()])), 'linux-1')
    expect(view.http).toHaveLength(1)
    expect(view.http[0].offset).toBe('+2.50 s')
    expect(view.sslKeys).toEqual({
      href: '/api/artifact/sandbox/linux-1/k.sslkeys.log',
      label: 'SSL keys',
    })
    expect(view.gateway).toBe(
      'Network mode: Guarded internet. HTTPS decrypted. Egress verdict: allowed: 2 destinations.',
    )
  })

  it('keeps the existing wording for a run from before network modes', () => {
    const view = linuxNetwork(run(undefined), 'linux-1')
    expect(view.http).toEqual([])
    expect(view.notes.http[0]).toContain('does not parse HTTP')
    expect(view.sslKeys).toEqual({
      href: null,
      reason: 'TLS keys come from MITM mode.',
    })
    expect(view.gateway).toBe('')
  })
})

describe('sslKeysLink', () => {
  it('uses the sample sha256 as the key for CAPE', () => {
    const sha = 'a'.repeat(64)
    expect(sslKeysLink(netgw([]), sha)).toEqual({
      href: `/api/artifact/sandbox/${sha}/k.sslkeys.log`,
      label: 'SSL keys',
    })
    expect(capeNetwork({}, null, sha, netgw([])).sslKeys).toMatchObject({
      href: `/api/artifact/sandbox/${sha}/k.sslkeys.log`,
    })
  })

  it('encodes the file name as one path segment', () => {
    const odd = netGwOf({
      mode: 'guarded',
      mitm: { flows: [], ssl_keys: { file: '../x y.sslkeys.log', bytes: 1 } },
    })
    expect(sslKeysLink(odd, 'job')).toMatchObject({
      href: '/api/artifact/sandbox/job/..%2Fx%20y.sslkeys.log',
    })
  })

  it('says which mode did not intercept TLS when there are no keys', () => {
    expect(
      sslKeysLink(
        netGwOf({ mode: 'fakenet', tls_intercept: false, mitm: null }),
        'j',
      ),
    ).toEqual({
      href: null,
      reason:
        'This run did not intercept TLS (network mode: Simulated internet).',
    })
    expect(sslKeysLink(netGwOf({ mode: 'isolated' }), 'j')).toEqual({
      href: null,
      reason: 'This run did not intercept TLS (network mode: Isolated).',
    })
    expect(
      sslKeysLink(
        netGwOf({
          mode: 'guarded',
          tls_intercept: true,
          mitm: { flows: [], ssl_keys: null },
        }),
        'j',
      ),
    ).toMatchObject({ href: null })
  })
})

describe('gatewayNote', () => {
  it('names the mode, and the egress verdict only for internet modes', () => {
    expect(
      gatewayNote(netGwOf({ mode: 'isolated', egress: { verdict: 'none' } })),
    ).toBe('Network mode: Isolated.')
    expect(
      gatewayNote(netGwOf({ mode: 'fakenet', egress: { verdict: 'none' } })),
    ).toBe('Network mode: Simulated internet.')
    expect(
      gatewayNote(
        netGwOf({
          mode: 'tor',
          tor_exit_country: 'de',
          egress: { verdict: 'clean' },
        }),
      ),
    ).toBe('Network mode: Tor. Tor exit: DE. Egress verdict: clean.')
    expect(gatewayNote(undefined)).toBe('')
  })
})

describe('bodyPreview', () => {
  const body = (b64: string, over: Record<string, unknown> = {}) => ({
    size: 5,
    decodedSize: 5,
    sha256: '',
    previewB64: b64,
    truncated: false,
    ...over,
  })

  it('decodes valid UTF-8 as text', () => {
    expect(bodyPreview(body('aGVsbG8='))).toEqual({
      kind: 'text',
      text: 'hello',
      size: 5,
      truncated: false,
    })
    expect(
      bodyPreview(
        body(btoa(String.fromCharCode(0xc3, 0xa9)), {
          size: 2,
          decodedSize: 2,
        }),
      ),
    ).toMatchObject({ kind: 'text', text: 'é' })
  })

  it('shows hex and the size when the preview is not UTF-8', () => {
    expect(
      bodyPreview(
        body(btoa(String.fromCharCode(0xff, 0x00, 0x10)), {
          size: 3,
          decodedSize: 3,
        }),
      ),
    ).toEqual({ kind: 'hex', hex: 'ff 00 10', size: 3, truncated: false })
  })

  it('treats a preview cut mid-character as text, and a short preview as truncated', () => {
    const cut = btoa(String.fromCharCode(0x61, 0xc3))
    expect(
      bodyPreview(body(cut, { size: 10, decodedSize: 10, truncated: true })),
    ).toEqual({ kind: 'text', text: 'a', size: 10, truncated: true })
    expect(
      bodyPreview(body('aGVsbG8=', { size: 9, decodedSize: 9 })),
    ).toMatchObject({ truncated: true })
  })

  it('is empty for no body or a zero-size body, and survives bad base64', () => {
    expect(bodyPreview(null)).toEqual({ kind: 'empty' })
    expect(bodyPreview(body('', { size: 0, decodedSize: 0 }))).toEqual({
      kind: 'empty',
    })
    expect(bodyPreview(body('***'))).toMatchObject({ kind: 'hex', size: 5 })
  })
})

// APIARY#4369: the run's own Suricata pass (sbx_ids.py summary.json).
const idsWire = {
  status: 'ok',
  mode: 'live',
  error: '',
  home_net: '192.0.2.2',
  engine: {
    name: 'Suricata',
    version: '8.0.8',
    image: 'ghcr.io/xore-inc/base-suricata:8.0.8@sha256:00c4',
  },
  ruleset: {
    version: '20261206T041837Z-00af0e8e9277',
    sha256: '00af0e8e9277',
    rules: 65018,
    built_at: '2026-12-06T04:18:37Z',
    sources: ['et/open', 'apiary/sandbox.rules'],
  },
  capture: { file: 'network.pcap', bytes: 4096 },
  ready_seconds: 35.5,
  start_overhead_ms: 3,
  alerts_total: 2,
  alerts_truncated: false,
  alerts: [
    {
      timestamp: '2026-12-06T04:20:10.500000+0000',
      src_ip: '192.0.2.2',
      src_port: 40000,
      dest_ip: '192.0.2.1',
      dest_port: 53,
      proto: 'UDP',
      app_proto: 'dns',
      alert: {
        signature_id: 9436901,
        signature: 'APIARY sandbox IDS self-test',
        category: 'Misc activity',
        severity: 3,
      },
    },
    {
      timestamp: '2026-12-06T04:20:11.000000+0000',
      src_ip: '192.0.2.2',
      src_port: 40001,
      dest_ip: '192.0.2.1',
      dest_port: 80,
      proto: 'TCP',
      app_proto: 'http',
      alert: {
        signature_id: 2013028,
        signature: 'ET POLICY curl User-Agent Outbound',
        category: 'Attempted Information Leak',
        severity: 1,
      },
    },
  ],
}

describe("the run's Suricata alerts", () => {
  const ids = idsOf(idsWire)
  const started = Date.parse('2026-12-06T04:20:00Z') / 1000

  it('reads EVE timestamps with microseconds and a +0000 offset', () => {
    expect(eveEpoch('2026-12-06T04:20:10.500000+0000')).toBe(started + 10.5)
    expect(eveEpoch('garbage')).toBeNull()
  })

  it('turns every alert into a row with its offset, flow, rule and full record', () => {
    const rows = idsThreats(ids, started)
    expect(
      rows.map((r) => [
        r.signature,
        r.offset,
        r.flow,
        r.sid,
        r.level,
        r.source,
      ]),
    ).toEqual([
      [
        'APIARY sandbox IDS self-test',
        '+10.50 s',
        'UDP 192.0.2.2:40000 → 192.0.2.1:53',
        9436901,
        'low',
        'suricata',
      ],
      [
        'ET POLICY curl User-Agent Outbound',
        '+11.00 s',
        'TCP 192.0.2.2:40001 → 192.0.2.1:80',
        2013028,
        'high',
        'suricata',
      ],
    ])
    // Suricata's 1 (high) sorts as malicious in the findings matrix, 3 (low) as key.
    expect(rows.map((r) => r.severity)).toEqual([1, 3])
    expect(rows[1].raw).toBe(ids.alerts[1])
  })

  it('states the engine, the ruleset release and how the pass ran', () => {
    const notes = idsNotes(ids).join(' ')
    expect(notes).toContain(
      'Suricata 8.0.8 with ruleset 20261206T041837Z-00af0e8e9277 (65,018 rules: et/open, apiary/sandbox.rules)',
    )
    expect(notes).toContain('while the guest ran (network.pcap)')
    expect(
      idsNotes(idsOf({ ...idsWire, alerts: [], alerts_total: 0 })).join(' '),
    ).toContain('no alert')
    expect(
      idsNotes(
        idsOf({ ...idsWire, alerts_total: 1500, alerts_truncated: true }),
      ).join(' '),
    ).toContain('1,500 alerts in all; the first 2')
    expect(idsNotes(idsOf({ status: 'no-ruleset' }))[0]).toContain('no ruleset')
  })

  it("shows them in the Linux and Windows report, and beside CAPE's own signatures", () => {
    const linux = linuxNetwork(
      {
        job: 'linux-1',
        network: { attempts: [] },
        dns: [],
        startedAt: '2026-12-06T04:20:00Z',
        ids,
      } as unknown as SandboxRun,
      'linux-1',
    )
    expect(linux.threats).toHaveLength(2)
    const cape = capeNetwork(
      {
        signatures: [
          {
            name: 'network_cnc',
            categories: ['network'],
            severity: 3,
            description: 'C2',
          },
        ],
      },
      started,
      'abc',
      undefined,
      ids,
    )
    expect(cape.threats.map((t) => t.source)).toEqual([
      'suricata',
      'suricata',
      'cape',
    ])
    expect(cape.notes.threats.join(' ')).toContain(
      "CAPE's own network signatures",
    )
  })
})
