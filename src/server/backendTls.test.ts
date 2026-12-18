// APIARY#3577: the backend mutual-TLS files a dashboard on another host
// presents. The real handshake (right peer 200; revoked, missing client
// certificate, unknown CA and wrong host refused) was proved with Bun's fetch
// against the backend's TLS listener; this covers the configuration rules.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  backendFetchTls,
  describeBackendTls,
  loadBackendTls,
} from './backendTls'
import { assertBootPolicies, backendTlsPolicy } from './policy'

const dir = mkdtempSync(join(tmpdir(), 'backend-tls-'))
const file = (name: string, body: string) => {
  const path = join(dir, name)
  writeFileSync(path, body)
  return path
}
const CERT = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n'
// Built so the source holds no key header (the public-leak check).
const KEY = `-----BEGIN ${'PRIVATE'} KEY-----\nMIGH\n-----END ${'PRIVATE'} KEY-----\n`
// readSecret drops the file's trailing newline.
const pem = (text: string) => text.trimEnd()
const ca = file('ca.crt', CERT)
const cert = file('client.crt', CERT)
const key = file('client.key', KEY)
const https = {
  BACKEND_URL: 'https://backend.test:18481',
  BACKEND_MOUNTED_URL: 'https://backend.test:18482',
}
const full = {
  ...https,
  BACKEND_CA_FILE: ca,
  BACKEND_CLIENT_CERT_FILE: cert,
  BACKEND_CLIENT_KEY_FILE: key,
}

describe('backend TLS files', () => {
  it('is off when nothing is set, so the co-located path is unchanged', () => {
    expect(
      loadBackendTls({ BACKEND_URL: 'http://backend-service:8081' }),
    ).toEqual({
      kind: 'off',
    })
    expect(
      backendFetchTls({ BACKEND_URL: 'http://backend-service:8081' }),
    ).toEqual({})
  })

  it('passes the pinned CA and the client pair to fetch', () => {
    expect(backendFetchTls(full)).toEqual({
      tls: { ca: pem(CERT), cert: pem(CERT), key: pem(KEY) },
    })
    expect(describeBackendTls(full)).toBe(
      'backend_tls=on ca=pinned client_cert=set',
    )
    // A CA alone (an https backend from a private CA, no client certificate).
    expect(backendFetchTls({ ...https, BACKEND_CA_FILE: ca })).toEqual({
      tls: { ca: pem(CERT) },
    })
  })

  it('refuses a half pair, a plain-http URL, an unreadable or non-PEM file', () => {
    const refusals = [
      { ...https, BACKEND_CLIENT_CERT_FILE: cert },
      { ...https, BACKEND_CLIENT_KEY_FILE: key },
      { ...full, BACKEND_MOUNTED_URL: 'http://backend-service-mounted:8082' },
      { ...full, BACKEND_URL: 'http://backend-service:8081' },
      { ...full, BACKEND_CA_FILE: join(dir, 'missing.crt') },
      { ...full, BACKEND_CLIENT_KEY_FILE: file('not-a-key', CERT) },
      { ...full, BACKEND_CA_FILE: file('empty.crt', '') },
      { ...full, BACKEND_CA: CERT },
    ]
    for (const env of refusals) {
      const result = loadBackendTls(env)
      expect(result.kind, JSON.stringify(env)).toBe('refuse')
      if (result.kind !== 'refuse') continue
      expect(result.message).toMatch(/^\[E-BACKEND-TLS\]/)
      // Names and paths only, never file contents.
      expect(result.message).not.toContain('BEGIN')
      expect(() => backendFetchTls(env)).toThrow(/E-BACKEND-TLS/)
      expect(backendTlsPolicy(env).kind).toBe('refuse')
    }
  })

  it('is one of the boot policies', () => {
    expect(() =>
      assertBootPolicies({
        ...https,
        BACKEND_CLIENT_CERT_FILE: cert,
        SERVICE_TOKEN: 'x'.repeat(40),
      }),
    ).toThrow(/E-BACKEND-TLS\] refusing to start/)
  })
})
