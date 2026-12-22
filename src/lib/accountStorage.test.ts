// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A page load signed in as `account`: every module starts afresh. */
async function pageOf(account: string) {
  vi.resetModules()
  const { bindAccount } = await import('./accountStorage')
  bindAccount(account)
  return {
    bindAccount,
    ...(await import('./watchlist')),
    ...(await import('./listContext')),
  }
}
const pin = { href: '/sources/192.0.2.1', kind: 'ip', title: '192.0.2.1' }

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('browser storage per account (#706)', () => {
  it('shows each account its own pins and list, across reloads', async () => {
    const a = await pageOf('a1')
    a.togglePin(pin)
    a.saveListContext({ listHref: '/ips?q=x', listTitle: 'Sources', hrefs: [] })
    const b = await pageOf('b2')
    expect(b.getPins()).toEqual([])
    expect(b.readListContext()).toBeNull()
    const again = await pageOf('a1')
    expect(again.getPins()).toMatchObject([pin])
    expect(again.readListContext()?.listHref).toBe('/ips?q=x')
  })

  it('gives entries without an owner to nobody', async () => {
    localStorage.setItem('apiary.watchlist', JSON.stringify([pin]))
    expect((await pageOf('a1')).getPins()).toEqual([])
  })

  it('tells a page that belongs to another account', async () => {
    const { bindAccount } = await pageOf('a1')
    expect(bindAccount('a1')).toBe(true)
    expect(bindAccount('b2')).toBe(false)
  })

  it('drops stored pins that lead off the dashboard', async () => {
    const kept = { ...pin, pinnedAt: '2026-12-01T00:00:00Z' }
    localStorage.setItem(
      'apiary.watchlist@a1',
      JSON.stringify([
        kept,
        ...['javascript:alert(1)', '//evil.example', '/\\evil.example'].map(
          (href) => ({ ...kept, href }),
        ),
        'junk',
      ]),
    )
    expect((await pageOf('a1')).getPins()).toEqual([kept])
  })
})
