import { expect, it } from 'vitest'
import { facetHint } from './facetHint'

const complete = {
  available: true,
  clipped: false,
  upstream_omitted: false,
  partial: false,
  count_error_upper_bound: 0,
}
it('keeps bounded lists, approximate counts and missing evidence distinct', () => {
  expect(facetHint()).toMatch(/unknown/)
  expect(facetHint(complete)).toBeUndefined()
  expect(facetHint({ ...complete, available: false })).toMatch(/unavailable/)
  expect(facetHint({ ...complete, clipped: true })).toBe('Top values only.')
  expect(
    facetHint({
      ...complete,
      upstream_omitted: true,
      count_error_upper_bound: 8,
    }),
  ).toMatch(/Top values.*approximate/)
  expect(facetHint({ ...complete, partial: true })).toMatch(
    /Partial.*approximate/,
  )
  expect(facetHint({ ...complete, count_error_upper_bound: null })).toMatch(
    /unknown/,
  )
})
