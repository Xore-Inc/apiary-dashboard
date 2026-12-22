import { expect, it } from 'vitest'
import { Route } from './ips'

const validate = Route.options.validateSearch as unknown as (
  search: Record<string, unknown>,
) => { q?: string }

it('keeps an address prefix the router read as a number (/ips?q=185.1)', () => {
  expect(validate({ q: 185.1 }).q).toBe('185.1')
  expect(validate({ q: 'NL' }).q).toBe('NL')
  expect(validate({ q: ' ' }).q).toBeUndefined()
})
