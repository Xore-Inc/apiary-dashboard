import { describe, expect, it } from 'vitest'
import { asHref, clusterHref, entityHref, isClusterKind, isEntityValue, isRedactedSecret } from './entities'

describe('AS links', () => {
  it.each([
    ['AS64496', '/asn/AS64496'],
    ['64496', '/asn/AS64496'],
    ['as64496', '/asn/AS64496'],
    // Older documents carry the org after the number in `asn`.
    ['AS9541 Cyber Internet Services (Pvt) Ltd.', '/asn/AS9541'],
  ])('links %s to its number', (label, href) => {
    expect(asHref(label)).toBe(href)
    expect(entityHref('asn', label)).toBe(href)
    expect(clusterHref('asn', label)).toBe(href)
  })

  it('gives an org name with no AS number no page', () => {
    expect(asHref('Cyber Internet Services (Pvt) Ltd.')).toBeUndefined()
    expect(entityHref('asn', 'Example Transit')).toBeUndefined()
  })
})

describe('cluster links', () => {
  it('keeps the kind and the value inside their own path segments', () => {
    expect(clusterHref('fingerprint', 't13d1516h2_8daaf6152771_02713d6af862')).toBe('/clusters/fingerprint/t13d1516h2_8daaf6152771_02713d6af862')
    // /investigate/cluster redirects to this from its query string: a kind
    // that walks out of /clusters/ would turn that into a redirect anywhere.
    for (const kind of ['../../auth/logout?', 'x/y', 'a#b', '?q']) {
      const url = new URL(clusterHref(kind, 'v'), 'https://dashboard.example/investigate/cluster')
      expect(url.origin).toBe('https://dashboard.example')
      expect(url.pathname.split('/')).toEqual(['', 'clusters', encodeURIComponent(kind), 'v'])
      expect(url.search + url.hash).toBe('')
    }
  })

  it('knows the cluster kinds, and nothing else', () => {
    for (const kind of ['fingerprint', 'payload', 'asn', 'provider', 'credential']) expect(isClusterKind(kind)).toBe(true)
    for (const kind of ['..', '.', '', 'ip', '../../auth/logout?', undefined, 7]) expect(isClusterKind(kind)).toBe(false)
  })
})

describe('isEntityValue', () => {
  it('refuses blank values, which have no page to link to', () => {
    expect(isEntityValue('')).toBe(false)
    expect(isEntityValue('   ')).toBe(false)
    expect(isEntityValue(undefined)).toBe(false)
    expect(isEntityValue(null)).toBe(false)
    expect(isEntityValue('192.0.2.1')).toBe(true)
  })
})

describe('isRedactedSecret', () => {
  it('marks a credential or password the backend redacted for a viewer (APIARY#3976)', () => {
    expect(isRedactedSecret('credential', 'root / [redacted]')).toBe(true)
    expect(isRedactedSecret('password', '[redacted]')).toBe(true)
    expect(isRedactedSecret('credential', 'root:toor')).toBe(false)
    expect(isRedactedSecret('username', '[redacted]')).toBe(false)
  })
})
