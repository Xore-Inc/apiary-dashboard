import { describe, expect, it } from 'vitest'
import { CLOUDFLARE_EDGES, addressList, clientIp, listed } from './loginLimits'

const req = (headers: Record<string, string>) =>
  new Request('http://internal/auth/login', { headers })
// An address inside the first IPv4 and the first IPv6 Cloudflare range, taken
// from the list itself (no deployment address is written in this repository).
const edge4 = CLOUDFLARE_EDGES.find((c) => !c.includes(':'))!.split('/')[0]
const edge6 = `${CLOUDFLARE_EDGES.find((c) => c.includes(':'))!.split('/')[0]}1`

describe('clientIp (dash#458)', () => {
  it('believes CF-Connecting-IP only behind a Cloudflare edge, IPv4 or IPv6', () => {
    expect(
      clientIp(
        req({
          'x-forwarded-for': `203.0.113.5, ${edge4}`,
          'cf-connecting-ip': '203.0.113.5',
        }),
        {},
      ),
    ).toBe('203.0.113.5')
    expect(
      clientIp(
        req({
          'x-forwarded-for': `2001:db8::5, ${edge6}`,
          'cf-connecting-ip': '2001:db8::5',
        }),
        {},
      ),
    ).toBe('2001:db8::5')
    expect(
      clientIp(
        req({
          'x-forwarded-for': '198.51.100.4',
          'cf-connecting-ip': '203.0.113.5',
        }),
        {},
      ),
    ).toBe('198.51.100.4')
  })

  it('falls back to one shared bucket without a forwarded address', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.5' }), {})).toBe(
      'unknown',
    )
    expect(clientIp(req({}), {})).toBe('unknown')
  })

  it('takes TRUSTED_EDGE_CIDRS in place of the Cloudflare ranges', () => {
    const headers = {
      'x-forwarded-for': '203.0.113.5, 192.0.2.1',
      'cf-connecting-ip': '203.0.113.5',
    }
    expect(clientIp(req(headers), {})).toBe('192.0.2.1')
    expect(clientIp(req(headers), { TRUSTED_EDGE_CIDRS: '192.0.2.0/24' })).toBe(
      '203.0.113.5',
    )
    expect(
      clientIp(
        req({
          'x-forwarded-for': `203.0.113.5, ${edge4}`,
          'cf-connecting-ip': '203.0.113.5',
        }),
        { TRUSTED_EDGE_CIDRS: '192.0.2.0/24' },
      ),
    ).toBe(edge4)
  })
})

describe('addressList', () => {
  it('parses addresses and CIDRs, skipping what does not parse', () => {
    const list = addressList(
      '198.51.100.0/30, 2001:db8::/64 nonsense 192.0.2.1/40 192.0.2.9',
    )
    expect(listed(list, '198.51.100.3')).toBe(true)
    expect(listed(list, '198.51.100.4')).toBe(false)
    expect(listed(list, '2001:db8::abcd')).toBe(true)
    expect(listed(list, '192.0.2.9')).toBe(true)
    expect(listed(list, '192.0.2.1')).toBe(false)
    expect(listed(list, 'unknown')).toBe(false)
    expect(addressList('')).toBeNull()
    expect(addressList(undefined)).toBeNull()
  })
})
