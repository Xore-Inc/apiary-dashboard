import { describe, expect, it } from 'vitest'
import { fakeRedis } from './fakeRedis.test-util'
import { clientNetwork, reserveCodeAttempt } from './shareAccess'

describe('clientNetwork', () => {
  it('keeps the network, never the address', () => {
    expect(clientNetwork('203.0.113.77')).toBe('203.0.113.0/24')
    expect(clientNetwork('2001:db8:1234:5678::9')).toBe('2001:db8:1234::/48')
    expect(clientNetwork('2001:db8::1')).toBe('2001:db8:0::/48')
    expect(clientNetwork('::ffff:198.51.100.7')).toBe('0:0:0::/48')
    expect(clientNetwork('unknown')).toBe('unknown')
    expect(clientNetwork('')).toBe('unknown')
  })
})

describe('reserveCodeAttempt', () => {
  it('allows the limit per address in one fixed window, then refuses', async () => {
    const redis = fakeRedis()
    for (let i = 0; i < 3; i++)
      expect(await reserveCodeAttempt(redis, '203.0.113.7', 3)).toBe(true)
    expect(await reserveCodeAttempt(redis, '203.0.113.7', 3)).toBe(false)
    expect(await reserveCodeAttempt(redis, '203.0.113.8', 3)).toBe(true)
    expect(
      redis.expires.filter(([key]) => key.endsWith('203.0.113.7')),
    ).toHaveLength(1)
  })
})
