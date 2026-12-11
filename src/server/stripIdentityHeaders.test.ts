// APIARY#4422: a browser cannot hand the BFF an identity through its headers.
import { describe, expect, it } from 'vitest'
import {
  stripIdentityHeaders,
  strippedEventFields,
} from './stripIdentityHeaders'

// An unsigned alg-none assertion claiming admin, built at run time.
const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')
const unsigned = `${b64({ alg: 'none' })}.${b64({ role: 'admin' })}.`
const forged = {
  'X-Actor-Assertion': unsigned,
  'x-actor-role': 'admin',
  'x-actor-username': 'root',
  'x-actor-subject': 'sub-root',
  'x-service-assertion': 'forged.service.assertion',
  'x-user': 'admin',
  'x-auth-user': 'admin',
  'x-webauth-user': 'admin',
  'x-remote-user': 'admin',
  'x-remote-email': 'admin@example.test',
  'x-remote-groups': 'apiary-admin',
  'remote-user': 'admin',
  'x-forwarded-user': 'admin',
  'x-forwarded-email': 'admin@example.test',
  'x-forwarded-groups': 'apiary-admin',
  'x-forwarded-preferred-username': 'admin',
  'x-forwarded-access-token': 'token',
  'x-auth-request-user': 'admin',
  'x-auth-request-groups': 'apiary-admin',
  'x-authentik-username': 'admin',
  'cf-access-authenticated-user-email': 'admin@example.test',
  'x-amzn-oidc-identity': 'admin',
  'x-ms-client-principal-name': 'admin',
  'x-goog-authenticated-user-email': 'admin@example.test',
  'x-internal': '1',
  'x-apiary-internal': 'true',
}
// Credentials the dashboard checks itself (/metrics, the VPS blocklist
// route) and transport headers that are never an identity.
const kept = {
  cookie: 'session=abc',
  'x-service-token': 'scrape-credential',
  'x-export-token': 'export-credential',
  'x-live-internal': 'per-process-value',
  'x-forwarded-for': '198.51.100.7, 203.0.113.1',
  'x-request-id': 'req-1',
  'user-agent': 'test',
}

describe('stripIdentityHeaders', () => {
  it('removes every identity header, whatever its case, and keeps the rest', () => {
    const headers = new Headers({ ...forged, ...kept })
    const stripped = stripIdentityHeaders(headers)
    expect(stripped).toEqual(
      Object.keys(forged)
        .map((name) => name.toLowerCase())
        .sort(),
    )
    for (const name of Object.keys(forged))
      expect(headers.has(name)).toBe(false)
    for (const [name, value] of Object.entries(kept))
      expect(headers.get(name)).toBe(value)
  })

  it('reports nothing for a clean request', () => {
    expect(stripIdentityHeaders(new Headers(kept))).toEqual([])
  })

  it('cleans an incoming request in place, so every later reader sees it clean', () => {
    const request = new Request(
      'http://dashboard.invalid/api/artifact/sandbox/j/j.pcap',
      { headers: { ...forged, ...kept } },
    )
    stripIdentityHeaders(request.headers)
    expect(request.headers.get('x-actor-role')).toBeNull()
    expect(request.headers.get('cookie')).toBe('session=abc')
  })

  it('throws on headers that cannot be changed, so the middleware can fail closed', () => {
    const immutable = new Response('', { headers: { 'x-actor-role': 'admin' } })
    const frozen = new Proxy(immutable.headers, {
      get(target, prop) {
        if (prop === 'delete')
          return () => {
            throw new TypeError('immutable')
          }
        const value = Reflect.get(target, prop, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    expect(() => stripIdentityHeaders(frozen)).toThrow()
  })
})

describe('strippedEventFields', () => {
  it('names at most 20 headers of at most 64 characters, never a value', () => {
    const names = Array.from(
      { length: 30 },
      (_, i) => `x-actor-${'j'.repeat(200)}${i}`,
    )
    const fields = strippedEventFields(names, '/api/export/history.json')
    expect(fields['http.request.headers']).toHaveLength(20)
    for (const name of fields['http.request.headers'] as string[])
      expect(name.length).toBeLessThanOrEqual(64)
    expect(fields['http.request.headers_count']).toBe(30)
    const line = JSON.stringify(
      strippedEventFields(stripIdentityHeaders(new Headers(forged)), '/x'),
    )
    for (const value of [
      'forged.service.assertion',
      unsigned.slice(0, 12),
      'sub-root',
      'apiary-admin',
      'admin@example.test',
      '"root"',
    ])
      expect(line).not.toContain(value)
  })

  it('never logs a share link token', () => {
    expect(strippedEventFields(['x-user'], '/shared/abc.def')['url.path']).toBe(
      '/shared/[token]',
    )
    expect(
      strippedEventFields(['x-user'], '/a'.repeat(400))['url.path'],
    ).toHaveLength(256)
  })
})
