import { describe, expect, it } from 'vitest'
import { addressList, clientIp, listed } from './loginLimits'

const req = (headers: Record<string, string>) => new Request('http://internal/auth/login', { headers })

describe('clientIp (dash#458)', () => {
  it('believes CF-Connecting-IP only behind a Cloudflare edge, IPv4 or IPv6', () => {
    expect(clientIp(req({ 'x-forwarded-for': '203.0.113.5, 104.16.0.1', 'cf-connecting-ip': '203.0.113.5' }), {})).toBe('203.0.113.5')
    expect(clientIp(req({ 'x-forwarded-for': '2001:db8::5, 2606:4700::1', 'cf-connecting-ip': '2001:db8::5' }), {})).toBe('2001:db8::5')
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.4', 'cf-connecting-ip': '203.0.113.5' }), {})).toBe('198.51.100.4')
  })

  it('falls back to one shared bucket without a forwarded address', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.5' }), {})).toBe('unknown')
    expect(clientIp(req({}), {})).toBe('unknown')
  })

  it('takes TRUSTED_EDGE_CIDRS in place of the Cloudflare ranges', () => {
    const headers = { 'x-forwarded-for': '203.0.113.5, 10.8.0.1', 'cf-connecting-ip': '203.0.113.5' }
    expect(clientIp(req(headers), {})).toBe('10.8.0.1')
    expect(clientIp(req(headers), { TRUSTED_EDGE_CIDRS: '10.8.0.0/24' })).toBe('203.0.113.5')
    expect(clientIp(req({ 'x-forwarded-for': '203.0.113.5, 104.16.0.1', 'cf-connecting-ip': '203.0.113.5' }), { TRUSTED_EDGE_CIDRS: '10.8.0.0/24' })).toBe('104.16.0.1')
  })
})

describe('addressList', () => {
  it('parses addresses and CIDRs, skipping what does not parse', () => {
    const list = addressList('198.51.100.0/30, 2001:db8::/64 nonsense 10.0.0.1/40 192.0.2.9')
    expect(listed(list, '198.51.100.3')).toBe(true)
    expect(listed(list, '198.51.100.4')).toBe(false)
    expect(listed(list, '2001:db8::abcd')).toBe(true)
    expect(listed(list, '192.0.2.9')).toBe(true)
    expect(listed(list, '10.0.0.1')).toBe(false)
    expect(listed(list, 'unknown')).toBe(false)
    expect(addressList('')).toBeNull()
    expect(addressList(undefined)).toBeNull()
  })
})
