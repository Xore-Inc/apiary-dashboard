import { describe, expect, it } from 'vitest'
import { netGwOf } from './netgw'

const flow = {
  kind: 'http',
  ts_start: 1000.5,
  ts_end: 1001,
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
  path: '/a?x=1',
  url: 'https://h.test/a?x=1',
  status: 200,
  reason: 'OK',
  content_type: 'text/html',
  request_headers: [
    ['Host', 'h.test'],
    ['User-Agent', 'UA/1'],
  ],
  response_headers: [
    ['Content-Type', 'text/html'],
    ['Set-Cookie', 'a=1'],
    ['Set-Cookie', 'b=2'],
  ],
  request_body: null,
  response_body: {
    size: 5,
    decoded_size: 11,
    sha256: 'ab',
    preview_b64: 'aGVsbG8=',
    truncated: true,
  },
  error: '',
}

describe('netGwOf', () => {
  it('is undefined for a run from before phase 3', () => {
    expect(netGwOf(undefined)).toBeUndefined()
    expect(netGwOf(null)).toBeUndefined()
    expect(netGwOf('x')).toBeUndefined()
  })

  it('maps the gateway record, flows with every header in order, bodies and the keys file', () => {
    const n = netGwOf({
      mode: 'guarded',
      tls_intercept: true,
      tor_exit_country: 'any',
      egress: { verdict: 'allowed', summary: { dest: 3 } },
      guard: { gateway_drops: { rfc1918: 2 }, host_guard_drops: {} },
      mitm: {
        flow_count: 1,
        flows: [flow],
        ssl_keys: { file: 'job.sslkeys.log', bytes: 120 },
      },
    })
    expect(n).toMatchObject({
      mode: 'guarded',
      tlsIntercept: true,
      egress: { verdict: 'allowed' },
      guard: { gatewayDrops: { rfc1918: 2 }, hostGuardDrops: {} },
    })
    expect(n?.mitm?.sslKeys).toEqual({ file: 'job.sslkeys.log', bytes: 120 })
    const f = n?.mitm?.flows[0]
    expect(f).toMatchObject({
      kind: 'http',
      tsStart: 1000.5,
      httpVersion: 'HTTP/2.0',
      status: 200,
      contentType: 'text/html',
      sni: 'h.test',
      tlsVersion: 'TLSv1.3',
      cipher: 'TLS_AES_128_GCM_SHA256',
    })
    expect(f?.requestHeaders).toEqual([
      { name: 'Host', value: 'h.test' },
      { name: 'User-Agent', value: 'UA/1' },
    ])
    expect(f?.responseHeaders.map((h) => h.name)).toEqual([
      'Content-Type',
      'Set-Cookie',
      'Set-Cookie',
    ])
    expect(f?.requestBody).toBeNull()
    expect(f?.responseBody).toEqual({
      size: 5,
      decodedSize: 11,
      sha256: 'ab',
      previewB64: 'aGVsbG8=',
      truncated: true,
    })
  })

  it('reads a null mitm block, null keys and a blank mode safely', () => {
    expect(netGwOf({ mode: '', mitm: null })).toMatchObject({
      mode: 'isolated',
      torExitCountry: 'any',
      mitm: null,
    })
    expect(
      netGwOf({
        mode: 'mitm',
        mitm: { flow_count: 0, flows: [], ssl_keys: null },
      })?.mitm,
    ).toEqual({ flowCount: 0, flows: [], sslKeys: null })
  })

  it('keeps a ts_end of null and a refused-handshake kind', () => {
    const n = netGwOf({
      mode: 'guarded',
      mitm: {
        flows: [
          {
            kind: 'tls_failed_client',
            ts_start: 5,
            ts_end: null,
            error: 'certificate unknown',
            sni: 'p.test',
          },
        ],
        ssl_keys: null,
      },
    })
    expect(n?.mitm?.flows[0]).toMatchObject({
      kind: 'tls_failed_client',
      tsEnd: null,
      error: 'certificate unknown',
      requestHeaders: [],
    })
    expect(n?.mitm?.flowCount).toBe(1)
  })
})
