import { describe, expect, it } from 'vitest'
import { legacyResultsTarget, validateRunsList } from './resultsSearch'

describe('the old one-page results links (apiary-dashboard#579)', () => {
  it('send an analyzer tab to its page, with its filters and page', () => {
    expect(
      legacyResultsTarget({
        tab: 'cape',
        status: 'failed',
        page: 3,
        range: '7d',
      }),
    ).toEqual({
      page: 'tab',
      tab: 'cape',
      search: { range: '7d', path: undefined, status: 'failed', page: 3 },
    })
  })

  it("send the merged list's filters to every path's runs", () => {
    expect(legacyResultsTarget({ path: 'ghidra', page: '2' })).toEqual({
      page: 'all',
      search: { path: 'ghidra', status: undefined, page: 2 },
    })
  })

  it("send the GPU queue's filter and page to the queue's page", () => {
    expect(
      legacyResultsTarget({ queue_status: 'queued', queue_page: 2 }),
    ).toEqual({
      page: 'queue',
      search: { status: 'queued', page: 2 },
    })
  })

  it('drop `tab=workbench` and keep the run list view', () => {
    expect(
      legacyResultsTarget({ tab: 'workbench', mine: true, order: 'oldest' }),
    ).toEqual({
      page: 'mine',
      search: { tab: undefined, mine: true, order: 'oldest' },
    })
    expect(legacyResultsTarget({ mine: true })).toBeNull()
    expect(legacyResultsTarget({})).toBeNull()
  })

  it('read a list page from its URL, refusing what is not a page or cursor', () => {
    expect(
      validateRunsList({ status: 'all', page: '1', cursor: 'x'.repeat(3000) }),
    ).toEqual({
      path: undefined,
      status: undefined,
      page: undefined,
      cursor: undefined,
      new: undefined,
    })
  })
})
