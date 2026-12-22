import { describe, expect, it } from 'vitest'
import { retryAfterSeconds } from './retryAfter'

const NOW = Date.parse('2026-12-22T10:00:00Z')

describe('retryAfterSeconds (#655)', () => {
  it.each([
    ['30', 30],
    [' 5 ', 5],
    ['Tue, 22 Dec 2026 10:01:30 GMT', 90],
    // Over already, or no wait at all.
    ['Tue, 22 Dec 2026 09:59:00 GMT', undefined],
    ['0', undefined],
    // Not a Retry-After.
    ['-5', undefined],
    ['1.5', undefined],
    ['soon', undefined],
    ['Tue, whenever', undefined],
    ['', undefined],
    [null, undefined],
  ])('%j is %j', (header, seconds) => {
    expect(retryAfterSeconds(header, NOW)).toBe(seconds)
  })
})
