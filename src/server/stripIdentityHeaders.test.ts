// APIARY#4422: a browser cannot hand the BFF an identity through its headers.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logStrippedIdentityHeaders, stripIdentityHeaders, withoutIdentityHeaders } from './stripIdentityHeaders'

// An unsigned alg-none assertion claiming admin, built at run time.
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const unsigned = `${b64({ alg: 'none' })}.${b64({ role: 'admin' })}.`
const forged = {
  'X-Actor-Assertion': unsigned,
  'x-actor-role': 'admin',
  'x-actor-username': 'root',
  'x-actor-subject': 'sub-root',
  'x-service-token': 'guessed-bearer',
  'x-service-assertion': 'forged.service.assertion',
  'x-user': 'admin',
  'x-remote-user': 'admin',
  'remote-user': 'admin',
  'x-forwarded-user': 'admin',
  'x-forwarded-email': 'admin@example.test',
  'x-forwarded-groups': 'apiary-admin',
  'x-forwarded-preferred-username': 'admin',
  'x-auth-request-user': 'admin',
  'x-auth-request-groups': 'apiary-admin',
  'x-internal': '1',
  'x-apiary-internal': 'true',
}
const kept = {
  cookie: 'session=abc',
  'x-export-token': 'export-credential',
  'x-live-internal': 'per-process-value',
  'x-forwarded-for': '198.51.100.7, 203.0.113.1',
  'x-request-id': 'req-1',
  'user-agent': 'test',
}

afterEach(() => vi.restoreAllMocks())

describe('stripIdentityHeaders', () => {
  it('removes every identity header, whatever its case, and keeps the rest', () => {
    const headers = new Headers({ ...forged, ...kept })
    const stripped = stripIdentityHeaders(headers)
    expect(stripped).toEqual(Object.keys(forged).map((name) => name.toLowerCase()).sort())
    for (const name of Object.keys(forged)) expect(headers.has(name)).toBe(false)
    for (const [name, value] of Object.entries(kept)) expect(headers.get(name)).toBe(value)
  })

  it('reports nothing for a clean request', () => {
    expect(stripIdentityHeaders(new Headers(kept))).toEqual([])
  })

  it('cleans an incoming request in place, so every later reader sees it clean', () => {
    const request = new Request('http://dashboard.invalid/api/artifact/sandbox/j/j.pcap', { headers: { ...forged, ...kept } })
    const out = withoutIdentityHeaders(request)
    expect(out.request).toBe(request)
    expect(request.headers.get('x-actor-role')).toBeNull()
    expect(request.headers.get('cookie')).toBe('session=abc')
  })

  it('copies a request whose headers cannot be changed in place', () => {
    const request = new Request('http://dashboard.invalid/x', { headers: { ...forged, ...kept } })
    const frozen = new Proxy(request.headers, {
      get(target, prop) {
        if (prop === 'delete') return () => { throw new TypeError('immutable') }
        const value = Reflect.get(target, prop, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    Object.defineProperty(request, 'headers', { value: frozen })
    const out = withoutIdentityHeaders(request)
    expect(out.request).not.toBe(request)
    expect(out.request.headers.get('x-actor-assertion')).toBeNull()
    expect(out.request.headers.get('cookie')).toBe('session=abc')
    expect(out.stripped).toContain('x-actor-assertion')
  })

  it('logs the names and the path, never a value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const headers = new Headers({ ...forged, ...kept })
    logStrippedIdentityHeaders(stripIdentityHeaders(headers), '/api/export/history.json')
    expect(warn).toHaveBeenCalledTimes(1)
    const line = String(warn.mock.calls[0][0])
    expect(JSON.parse(line)).toMatchObject({ 'event.action': 'identity_headers_stripped', 'url.path': '/api/export/history.json' })
    for (const value of ['guessed-bearer', 'forged.service.assertion', unsigned.slice(0, 12), 'sub-root', 'apiary-admin', 'admin@example.test', '"root"']) expect(line).not.toContain(value)
    logStrippedIdentityHeaders([], '/x')
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
