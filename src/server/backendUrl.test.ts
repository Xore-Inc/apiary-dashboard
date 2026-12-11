import { describe, expect, it } from 'vitest'
import { backendUrlRefusal, isInternalBackendHost } from './backendUrl'
import { backendUrlPolicy } from './policy'

describe('where the service token may go', () => {
  it('accepts https anywhere and http to a host on a private network', () => {
    for (const url of [
      'https://backend.example.test:8443',
      'http://backend-service:8081',
      'http://backend-service-mounted:8082/',
      'http://hp-apiary-backend:8081',
      'http://localhost:8081',
      'http://127.0.0.1:8081',
      'http://10.20.30.40:8081',
      'http://172.20.0.5:8081',
      'http://172.31.255.1',
      'http://192.168.1.10:8081',
      'http://[::1]:8081',
      'http://[fd00::5]:8081',
    ])
      expect(backendUrlRefusal('BACKEND_URL', url)).toBeUndefined()
  })

  it('refuses plain http to a public name or address, and non-http schemes', () => {
    for (const url of [
      'http://backend.example.test:8080',
      'http://honeypot.example.com',
      'http://8.8.8.8:8081',
      'http://172.32.0.1',
      'http://172.15.0.1',
      'http://192.169.0.1',
      'http://[2001:db8::1]:8081',
      'http://127.0.0.1.nip.io',
      'ftp://backend-service',
      'backend:8080',
      'not a url',
    ])
      expect(backendUrlRefusal('BACKEND_URL', url)).toBeTypeOf('string')
    expect(
      backendUrlRefusal('BACKEND_URL', 'http://backend.example.test'),
    ).toContain('plain http to backend.example.test')
    expect(isInternalBackendHost('')).toBe(false)
  })

  it('refuses to boot on either URL', () => {
    expect(
      backendUrlPolicy({
        BACKEND_URL: 'http://backend-service:8081',
        BACKEND_MOUNTED_URL: 'http://backend-service-mounted:8082',
      }).kind,
    ).toBe('backend')
    const mounted = backendUrlPolicy({
      BACKEND_URL: 'http://backend-service:8081',
      BACKEND_MOUNTED_URL: 'http://backend.example.test:8082',
    })
    expect(mounted.kind).toBe('refuse')
    expect(mounted.kind === 'refuse' && mounted.message).toContain(
      '[E-BACKEND-URL] refusing to start: BACKEND_MOUNTED_URL sends the service token over plain http',
    )
    expect(
      backendUrlPolicy({ BACKEND_URL: 'http://backend.example.test:8081' })
        .kind,
    ).toBe('refuse')
  })
})
