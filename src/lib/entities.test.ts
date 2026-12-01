import { describe, expect, it } from 'vitest'
import { asHref, clusterHref, entityHref, isEntityValue, isRedactedSecret } from './entities'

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
