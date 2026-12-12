import { describe, expect, it } from 'vitest'
import { shareRowsById } from './rowIdentity'

const row = (id: string, n = 0) => ({ id, n, nested: { v: id } })

describe('shareRowsById', () => {
  it('keeps unchanged rows when new rows arrive at the top', () => {
    const before = { total: 3, rows: [row('b'), row('c'), row('d')] }
    const after = shareRowsById(before, {
      total: 4,
      rows: [row('a'), row('b'), row('c'), row('d')],
    }) as typeof before
    expect(after.total).toBe(4)
    expect(after.rows[1]).toBe(before.rows[0])
    expect(after.rows[2]).toBe(before.rows[1])
    expect(after.rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('replaces a row whose content changed', () => {
    const before = { rows: [row('a', 1)] }
    const after = shareRowsById(before, {
      rows: [row('a', 2)],
    }) as typeof before
    expect(after.rows[0]).not.toBe(before.rows[0])
    expect(after.rows[0].n).toBe(2)
  })
  it('returns the cached answer itself when nothing changed', () => {
    const before = { total: 1, rows: [row('a')] }
    expect(shareRowsById(before, { total: 1, rows: [row('a')] })).toBe(before)
  })
  it('falls back to the default sharing for anything else', () => {
    const gap = { gap: 'not served' }
    expect(shareRowsById(gap, { gap: 'not served' })).toBe(gap)
    expect(shareRowsById(undefined, { rows: [row('a')] })).toEqual({
      rows: [row('a')],
    })
  })
})
