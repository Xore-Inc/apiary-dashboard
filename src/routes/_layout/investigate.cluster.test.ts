import { describe, expect, it } from 'vitest'
import { isRedirect, isNotFound } from '@tanstack/react-router'
import { Route } from './investigate.cluster'

// The old cluster lookup answers a 301 built from its own query string
// (APIARY#4460 triage): only a known kind may be redirected.
type Search = { kind?: string; value?: string }
const validate = Route.options.validateSearch as unknown as (search: Record<string, unknown>) => Search
const beforeLoad = Route.options.beforeLoad as unknown as (ctx: { search: Search }) => unknown

const run = (search: Record<string, unknown>) => {
  try {
    beforeLoad({ search: validate(search) })
  } catch (thrown) {
    return thrown
  }
  return undefined
}

describe('/investigate/cluster', () => {
  it('redirects a known kind to its cluster page', () => {
    const r = run({ kind: 'fingerprint', value: 't13d/1+x' })
    expect(isRedirect(r)).toBe(true)
    expect((r as Response).headers.get('Location')).toBe(
      '/clusters/fingerprint/t13d%2F1%2Bx',
    )
    expect((r as Response).status).toBe(301)
  })

  it('answers not found, never a redirect, for a kind it does not know', () => {
    for (const kind of ['..', '../../auth/logout?', 'ip', '']) {
      const r = run({ kind, value: 'v' })
      expect(isRedirect(r)).toBe(false)
      expect(isNotFound(r)).toBe(true)
    }
  })
})
