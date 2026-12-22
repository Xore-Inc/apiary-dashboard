// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { eventWindow } from './range'

// The module keeps the account's list in memory; each test gets its own page.
async function page(account = 'a') {
  vi.resetModules()
  const { bindAccount } = await import('./accountStorage')
  bindAccount(account)
  return import('./investigations')
}

beforeEach(() => localStorage.clear())

describe('saved investigations', () => {
  it('reopens a rolling hour and a fixed hour as different windows', async () => {
    const store = await page()
    const incident = store.fixedRange('1h', new Date('2026-12-22T10:30:20Z'))!
    store.saveInvestigation('Now', { sensor: 'cowrie' }, '1h')
    store.saveInvestigation('Incident', { sensor: 'cowrie' }, incident)
    // Tomorrow, in a new page.
    const [fixed, rolling] = (await page()).getInvestigations()
    expect(eventWindow(rolling.range)).toEqual({ since: '1h' })
    expect(eventWindow(fixed.range)).toEqual({
      from: '2026-12-22T09:30:00.000Z',
      to: '2026-12-22T10:31:00.000Z',
    })
  })

  it('keeps exact values and leaves out the page and the open dialogs', async () => {
    const store = await page()
    const agent = 'Mozilla/5.0 (X11, Linux), like Gecko'
    store.saveInvestigation(
      ' Scanner ',
      { fingerprint: agent, port: 22, page: 4, settings: 'x', since: '1h' },
      'all',
    )
    const [entry] = store.getInvestigations()
    expect(entry.title).toBe('Scanner')
    expect(entry.filters).toEqual({ fingerprint: agent, port: 22 })
    expect(
      store.savedAs([entry], { fingerprint: agent, port: 22 }, 'all'),
    ).toBe(entry)
    expect(store.savedAs([entry], { port: 22 }, 'all')).toBeUndefined()
    expect(store.savedAs([entry], entry.filters, '24h')).toBeUndefined()
  })

  it('names a saved filter the explorer no longer has', async () => {
    const store = await page()
    store.saveInvestigation('Old', { ip: '198.51.100.7' }, '24h')
    const [entry] = store.getInvestigations()
    expect(
      store.opened({ ...entry, filters: { ...entry.filters, tenant: 'x' } }),
    ).toEqual({ filters: { ip: '198.51.100.7' }, dropped: ['tenant'] })
  })

  it('renames and deletes one, and a reload keeps that', async () => {
    const store = await page()
    store.saveInvestigation('One', {}, '24h')
    store.saveInvestigation('Two', {}, '7d')
    const [two, one] = store.getInvestigations()
    store.renameInvestigation(two.id, 'Second')
    store.deleteInvestigation(one.id)
    const after = (await page()).getInvestigations()
    expect(after.map((entry) => entry.title)).toEqual(['Second'])
  })

  it('shows another account nothing', async () => {
    ;(await page('a')).saveInvestigation('Mine', {}, '24h')
    expect((await page('b')).getInvestigations()).toEqual([])
    expect((await page('a')).getInvestigations()).toHaveLength(1)
  })

  it('ignores damaged entries', async () => {
    const store = await page()
    store.saveInvestigation('Good', {}, '24h')
    const key = Object.keys(localStorage)[0]
    const [good] = JSON.parse(localStorage.getItem(key)!) as unknown[]
    localStorage.setItem(
      key,
      JSON.stringify([
        null,
        { ...(good as object), version: 2 },
        { ...(good as object), range: 'yesterday' },
        { ...(good as object), filters: null },
        good,
      ]),
    )
    expect((await page()).getInvestigations()).toEqual([good])
  })

  it('has no fixed form for All time, and keeps a span as it is', async () => {
    const { fixedRange } = await page()
    const span = '2026-11-01T00:00Z..2026-11-01T01:00Z'
    expect(fixedRange('all', new Date())).toBeUndefined()
    expect(fixedRange(span, new Date())).toBe(span)
  })
})
