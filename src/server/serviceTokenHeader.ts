// The platform's own callers of this tier (metrics scrape, an operator asking
// for readiness detail) present the shared service token. Server-only.
import { timingSafeEqual } from 'node:crypto'
import { serviceTokenPolicy } from '#/server/policy'
import { secretValue } from '#/server/secret'

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** `x-service-token` matches, or this instance booted with the explicit
 * development override (no token at all). */
export function hasServiceToken(request: Request): boolean {
  if (serviceTokenPolicy().kind === 'dev-override') return true
  const expected = secretValue('SERVICE_TOKEN')
  return (
    !!expected &&
    sameSecret(request.headers.get('x-service-token') ?? '', expected)
  )
}
