import { describe, expect, it } from 'vitest'
import { backTo, validateNewRun } from './newRun'

const HASH = 'a'.repeat(64)

describe('the run editor in the address (#676)', () => {
  it('keeps the kind, a captured hash and a way back on this dashboard', () => {
    expect(
      validateNewRun({ edit: 'sample', hash: HASH, back: '/payloads?page=2' }),
    ).toEqual({ edit: 'sample', hash: HASH, back: '/payloads?page=2' })
    expect(validateNewRun({ hash: HASH }).edit).toBe('sample')
    expect(validateNewRun({})).toEqual({})
  })

  it('drops anything else, an address to analyze above all', () => {
    expect(
      validateNewRun({
        edit: 'other',
        hash: 'https://example.test/',
        url: 'https://example.test/',
        back: '//example.test/',
      }),
    ).toEqual({ edit: undefined, hash: undefined, back: undefined })
  })

  it('goes back to the list as it was filtered, without an old ?new=true', () => {
    expect(
      backTo('/payload-workbench/results/all/', {
        status: 'failed',
        new: true,
        page: 3,
      }),
    ).toBe('/payload-workbench/results/all?status=failed&page=3')
  })
})
