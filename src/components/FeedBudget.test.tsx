// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { FeedBudgetCell } from './FeedBudget'
import type { FeedSource } from '#/data/types'

afterEach(cleanup)

const quota = {
  window: 'day',
  limit: 480,
  used: 480,
  remaining: 0,
  intervalS: 15,
  backoffUntil: null,
}
const text = (feed: Partial<FeedSource>) =>
  render(
    <FeedBudgetCell
      feed={
        {
          kind: 'lookup',
          counts: {},
          quota,
          lastAttemptAt: '',
          ...feed,
        } as FeedSource
      }
    />,
  ).container.textContent

describe('a lookup service budget and queue', () => {
  it('shows the waiting work, the last pass and the backoff as reported', () => {
    const shown = text({
      counts: { queued: 200, looked_up_this_pass: 0 },
      quota: { ...quota, backoffUntil: '2026-12-25T00:00:00Z' },
      lastAttemptAt: '2026-12-24T12:00:00Z',
    })
    expect(shown).toContain('480 / 480 per day')
    expect(shown).toContain('200 waiting, 0 done in the last pass')
    expect(shown).toContain('backing off until')
    expect(shown).toContain('last pass ')
  })

  it('says the queue is not reported when the counts are missing', () => {
    expect(text({})).toContain('queue not reported')
    expect(text({})).not.toContain('done in the last pass')
  })

  it('has nothing to show for a plain download', () => {
    expect(text({ kind: 'ioc', quota: null })).toBe('–')
  })
})
