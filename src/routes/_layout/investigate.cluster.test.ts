import { describe, expect, it } from 'vitest'
import { isRedirect, isNotFound } from '@tanstack/react-router'
import { Route } from './investigate.cluster'

// The old cluster lookup answers a 301 built from its own query string
// (APIARY#4460 triage): only a known kind may be redirected.
type Search = { kind?: string; value?: string }
const validate = Route.options.validateSearch as unknown as (
  search: Record<string, unknown>,
) => Search
const beforeLoad = Route.options.beforeLoad as unknown as (ctx: {
  search: Search
}) => unknown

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

  // APIARY#4460: off-site and scheme tricks in the value stay a same-site
  // cluster (or ASN) path; as a kind they are not known, so not found.
  const bypasses = [
    '//evil.com',
    '\\\\evil.com',
    '@evil.com',
    'javascript:alert(1)',
    '%2f%2fevil.com',
    '\u2044\u2044evil.com',
  ]
  it.each(bypasses)('keeps the redirect for %s on the dashboard', (bad) => {
    for (const kind of ['fingerprint', 'asn']) {
      const r = run({ kind, value: bad })
      expect(isRedirect(r)).toBe(true)
      const location = (r as Response).headers.get('Location') ?? ''
      const url = new URL(
        location,
        'https://dashboard.example/investigate/cluster',
      )
      expect(url.origin).toBe('https://dashboard.example')
      expect(location).toMatch(/^\/(clusters|asn)\//)
    }
    const r = run({ kind: bad, value: 'v' })
    expect(isRedirect(r)).toBe(false)
    expect(isNotFound(r)).toBe(true)
  })

  it('answers not found, never a redirect, for a kind it does not know', () => {
    for (const kind of ['..', '../../auth/logout?', 'ip', '']) {
      const r = run({ kind, value: 'v' })
      expect(isRedirect(r)).toBe(false)
      expect(isNotFound(r)).toBe(true)
    }
  })
})
