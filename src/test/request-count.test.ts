// Every server function makes at most one backend request, or exactly its
// entry in scripts/request-count-allowlist.json (scripts/request-count-guard.ts,
// #578 PR 9). Each live query runs once, as an administrator, against a stub
// backend that answers `{}` to every request; the requests it makes are counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveQuery, liveQueryNames } from '#/data/api'
import {
  allowlistGrowth,
  expectedAllowlist,
  readAllowlist,
} from '../../scripts/request-count-guard'

const ADMIN = { name: 'alice', email: 'a@example.test', roles: ['admin'] }
const HASH = 'a'.repeat(64)

beforeEach(() => {
  process.env.SERVICE_TOKEN = 'test-token'
  process.env.BACKEND_URL = 'http://backend-service'
  process.env.BACKEND_MOUNTED_URL = 'http://backend-service-mounted'
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.BACKEND_URL
  delete process.env.BACKEND_MOUNTED_URL
  delete process.env.SERVICE_TOKEN
})

async function requestsOf(name: string): Promise<number> {
  let count = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      count += 1
      return new Response('{}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }),
  )
  // A failure after the stubbed answers is fine: the count is what matters.
  await liveQuery(name, ADMIN)!(HASH, {}, {}).catch(() => undefined)
  vi.unstubAllGlobals()
  return count
}

describe('one backend request per server function (#578)', () => {
  it('matches the allowlist exactly: no new fan-out, and a fixed one leaves it', async () => {
    const counts: Record<string, number> = {}
    for (const name of liveQueryNames().sort())
      counts[name] = await requestsOf(name)
    expect(
      expectedAllowlist(counts),
      'a server function makes more than one backend request: compose it in a backend endpoint (lower or remove the entry when you fix one)',
    ).toEqual(readAllowlist())
  })

  it('reads growth against the base: a new entry or a higher count', () => {
    expect(allowlistGrowth({ a: 3 }, { a: 2 })).toEqual([])
    expect(allowlistGrowth({ a: 3 }, { a: 4, b: 2 })).toEqual([
      'a: 3 -> 4',
      'b: 1 -> 2',
    ])
  })
})
