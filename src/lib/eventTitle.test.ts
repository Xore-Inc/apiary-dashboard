import { describe, expect, it } from 'vitest'
import { eventTitle } from './eventTitle'

describe('eventTitle', () => {
  it('titles the cisco-asa request by its method, path, sensor and type', () => {
    expect(
      eventTitle({
        headline: 'POST /',
        sensor: 'cisco-asa-honeypot',
        type: 'http.request',
      }),
    ).toBe('POST / · cisco-asa-honeypot · http.request')
  })

  it('never carries the body, even when only the summary is known', () => {
    const summary =
      'post /  body: <?xml version="1.0"?><config-auth client="vpn"></config-auth>'
    expect(
      eventTitle({
        summary,
        sensor: 'cisco-asa-honeypot',
        type: 'http.request',
      }),
    ).toBe('post / · cisco-asa-honeypot · http.request')
  })

  it('cuts a long headline with an ellipsis', () => {
    const title = eventTitle({ summary: 'x'.repeat(300), sensor: 's' })
    expect(title.length).toBeLessThanOrEqual(120 + ' · s'.length)
    expect(title.endsWith('· s')).toBe(true)
  })

  it('drops parts it does not have', () => {
    expect(eventTitle({ sensor: 'cowrie' })).toBe('cowrie')
  })
})
