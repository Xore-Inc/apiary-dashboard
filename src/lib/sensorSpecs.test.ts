import { describe, expect, it } from 'vitest'
import type { EventType } from '#/data/types'
import { readingOf, specOf } from './sensorSpecs'

// #573: the RDP sensor reads one X.224 request and closes. What it records is
// a claim made before authentication, so nothing there may read as a login.
describe('the RDP reading', () => {
  const rdp = specOf('rdp-honeypot')!

  it('speaks of a claimed name, not of credentials', () => {
    const reading = readingOf('rdp-honeypot')
    expect(reading.what).toMatch(/claimed in its mstshash cookie/)
    expect(JSON.stringify(rdp)).not.toMatch(/credential|password|login/i)
    expect(reading.nameLabel).toBe('Claimed name')
  })

  it('counts a cookie only where the record has one', () => {
    const cookies = rdp.measures.find((m) => m.label === 'cookies with a name')!
    expect(cookies.match({ username: 'admin' }, 'connection')).toBe(true)
    expect(cookies.match({ requested_protocols: 'tls' }, 'connection')).toBe(
      false,
    )
    expect(cookies.match({ username: '' }, 'connection')).toBe(false)
  })

  it('leaves the sensors that do see logins as they were', () => {
    const cowrie = readingOf('cowrie')
    expect(cowrie.what).toMatch(/credentials tried/)
    expect(cowrie.nameLabel).toBeUndefined()
  })
})
