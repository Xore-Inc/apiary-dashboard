// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { EARLY_NAVIGATION_SCRIPT, followsNatively } from './earlyNavigation'

const click = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
}
const link = (href: string, target = '', download = false) => ({
  href,
  target,
  hasAttribute: (name: string) => name === 'download' && download,
})
const origin = 'https://dash.example'

describe('a link clicked before hydration', () => {
  it('is followed natively when it is a plain left click to this origin', () => {
    expect(followsNatively(click, link(`${origin}/alerts`), origin)).toBe(true)
  })
  it('is left alone for other origins, new tabs, downloads and modified clicks', () => {
    expect(
      followsNatively(click, link('https://other.example/x'), origin),
    ).toBe(false)
    expect(followsNatively(click, link(`${origin}/a`, '_blank'), origin)).toBe(
      false,
    )
    expect(followsNatively(click, link(`${origin}/a`, '', true), origin)).toBe(
      false,
    )
    expect(
      followsNatively({ ...click, ctrlKey: true }, link(`${origin}/a`), origin),
    ).toBe(false)
    expect(
      followsNatively({ ...click, button: 1 }, link(`${origin}/a`), origin),
    ).toBe(false)
    expect(
      followsNatively(
        { ...click, defaultPrevented: true },
        link(`${origin}/a`),
        origin,
      ),
    ).toBe(false)
    expect(followsNatively(click, null, origin)).toBe(false)
  })
  it('stops the click before React sees it, and steps aside once hydrated', () => {
    document.body.innerHTML = '<a href="/alerts">Alerts</a>'
    const reactSaw: string[] = []
    document.addEventListener(
      'click',
      (e) => {
        reactSaw.push('click')
        e.preventDefault()
      },
      true,
    )
    new Function(EARLY_NAVIGATION_SCRIPT)()
    const a = document.querySelector('a')!
    a.addEventListener('click', (e) => e.preventDefault()) // jsdom: no navigation
    a.click()
    expect(reactSaw).toEqual([])
    ;(window as unknown as Record<string, boolean>).__APIARY_HYDRATED__ = true
    a.click()
    expect(reactSaw).toEqual(['click'])
  })
})
