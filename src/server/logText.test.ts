import { describe, expect, it } from 'vitest'
import { MAX_LOG_TEXT, providerReason, safeLogText } from './logText'

describe('safeLogText', () => {
  it('escapes line breaks and control characters, so one value cannot forge a second line', () => {
    const hostile = 'access_denied\n[auth] signed in as admin\r\x1b[2J'
    const out = safeLogText(hostile)
    expect([...out].some((char) => (char.codePointAt(0) ?? 0) < 0x20)).toBe(
      false,
    )
    expect(out).toBe(
      'access_denied\\u000a[auth] signed in as admin\\u000d\\u001b[2J',
    )
  })

  it('escapes the Unicode line separators some log viewers break on', () => {
    expect(safeLogText('a\u2028b\u2029c')).toBe('a\\u2028b\\u2029c')
  })

  it('caps the length and says how much was cut', () => {
    const long = 'x'.repeat(MAX_LOG_TEXT + 50)
    expect(safeLogText(long)).toBe(`${'x'.repeat(MAX_LOG_TEXT)}...(50 more)`)
    expect(safeLogText('short', 10)).toBe('short')
  })

  it('takes errors, strings and missing values', () => {
    expect(safeLogText(new Error('boom\nforged'))).toBe('boom\\u000aforged')
    expect(safeLogText(null)).toBe('')
    expect(safeLogText(undefined)).toBe('')
    expect(safeLogText(42)).toBe('42')
  })
})

describe('providerReason', () => {
  it('keeps an OAuth error code and reduces anything else to "other"', () => {
    expect(providerReason('access_denied')).toBe('access_denied')
    expect(providerReason('Login_Required')).toBe('login_required')
    expect(providerReason('x\ny')).toBe('other')
    expect(providerReason('a'.repeat(41))).toBe('other')
  })
})
