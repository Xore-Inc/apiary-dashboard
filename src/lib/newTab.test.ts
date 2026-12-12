// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { openInNewTab, sameOriginUrl } from './newTab'

const origin = 'https://dash.example'

describe('sameOriginUrl', () => {
  it('resolves a dashboard path on this origin', () => {
    expect(sameOriginUrl('/events/abc?range=24h', origin)?.href).toBe(
      'https://dash.example/events/abc?range=24h',
    )
  })
  it('refuses another origin, a protocol-relative or a script URL', () => {
    expect(sameOriginUrl('https://elsewhere.example/x', origin)).toBeUndefined()
    expect(sameOriginUrl('//elsewhere.example/x', origin)).toBeUndefined()
    expect(sameOriginUrl('javascript:alert(1)', origin)).toBeUndefined()
  })
})

describe('openInNewTab', () => {
  it('follows a new-tab link to the page, with the opener cut', () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.href).toBe(`${window.location.origin}/ips/1.2.3.4`)
        expect(this.target).toBe('_blank')
        expect(this.rel).toBe('noopener')
      })
    expect(openInNewTab('/ips/1.2.3.4')).toBe(true)
    expect(openInNewTab('//elsewhere.example/')).toBe(false)
    expect(click).toHaveBeenCalledTimes(1)
    click.mockRestore()
  })
})
