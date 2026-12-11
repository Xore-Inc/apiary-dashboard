import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BINDING_COOKIE,
  bindingCookie,
  bindingFrom,
  bindingSecret,
  clearBindingCookie,
  DEV_BINDING_COOKIE,
  newBinding,
  sameValue,
  signBinding,
  verifyBinding,
} from './loginBinding'

const SECRET = 'k'.repeat(40)

describe('login binding cookie', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('verifies a value it signed, with the same key only', () => {
    const value = newBinding()
    const signed = signBinding(value, SECRET)
    expect(verifyBinding(signed, SECRET)).toBe(value)
    expect(
      verifyBinding(signed, 'other-key-that-is-also-long-enough-000'),
    ).toBeNull()
  })

  it('refuses a tampered value, a tampered signature, and malformed input', () => {
    const signed = signBinding('abc', SECRET)
    const [, mac] = signed.split('.')
    expect(verifyBinding(`abd.${mac}`, SECRET)).toBeNull()
    expect(verifyBinding(`abc.${mac.slice(0, -2)}xx`, SECRET)).toBeNull()
    expect(verifyBinding('no-dot-here', SECRET)).toBeNull()
    expect(verifyBinding('.onlymac', SECRET)).toBeNull()
    expect(verifyBinding(undefined, SECRET)).toBeNull()
    expect(verifyBinding('a'.repeat(300), SECRET)).toBeNull()
  })

  it('compares values in constant time and by content', () => {
    expect(sameValue('same', 'same')).toBe(true)
    expect(sameValue('same', 'sane')).toBe(false)
    expect(sameValue('short', 'longer-value')).toBe(false)
  })

  it('sets a __Host- cookie over TLS and a plain one for development HTTP', () => {
    expect(bindingCookie('v.s')).toBe(
      `${BINDING_COOKIE}=v.s; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    )
    expect(clearBindingCookie()).toBe(
      `${BINDING_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    )
    vi.stubEnv('APIARY_DEV_HTTP_COOKIE', '1')
    expect(
      bindingCookie('v.s').startsWith(
        `${DEV_BINDING_COOKIE}=v.s; Path=/; HttpOnly; SameSite=Lax`,
      ),
    ).toBe(true)
    expect(bindingCookie('v.s')).not.toContain('Secure')
    vi.unstubAllEnvs()
  })

  it('reads its own cookie out of a Cookie header', () => {
    const request = new Request('http://x/auth/callback', {
      headers: { cookie: `theme=dark; ${BINDING_COOKIE}=v.s; other=1` },
    })
    expect(bindingFrom(request)).toBe('v.s')
    expect(bindingFrom(new Request('http://x/'))).toBeUndefined()
  })

  it('takes the key from the environment and refuses one too short to trust', () => {
    expect(bindingSecret({ OIDC_BINDING_SECRET: SECRET })).toBe(SECRET)
    expect(bindingSecret({ OIDC_BINDING_SECRET: 'short' })).toBeNull()
    expect(bindingSecret({})).toBeNull()
  })
})
