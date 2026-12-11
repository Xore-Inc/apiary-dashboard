// Every admin-only server function must have probe arguments for the live
// authorization check (authorization.ts). A new admin-only function with no
// entry in probes.ts fails here, in CI, before it can reach production and
// leave the viewer refusal unproven. Entries for queries that no longer exist
// fail too.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isAdminOnly } from '../../src/server/authorize'
import { INERT, MATERIAL } from './probes'

const facade = [
  ...readFileSync(
    join(import.meta.dirname, '..', '..', 'src/data/queries.ts'),
    'utf8',
  ).matchAll(/^export const (\w+) = announced\(/gm),
].map((m) => m[1])
const adminOnly = facade.filter(isAdminOnly)
const probed = new Set([...Object.keys(INERT), ...Object.keys(MATERIAL)])

describe('live authorization probes', () => {
  it('reads the whole server-function facade', () => {
    expect(facade.length).toBeGreaterThan(100)
  })

  it('gives every admin-only server function probe arguments', () => {
    const uncovered = adminOnly.filter((name) => !probed.has(name))
    expect(
      uncovered,
      'add probe arguments for these in e2e/live/probes.ts',
    ).toEqual([])
  })

  it('names no probe for a query the facade does not export', () => {
    const stale = [...probed].filter((name) => !facade.includes(name))
    expect(stale, 'remove these from e2e/live/probes.ts').toEqual([])
  })

  it('gives no admin-only query both an inert and a material probe', () => {
    const both = Object.keys(INERT).filter((name) => name in MATERIAL)
    expect(both).toEqual([])
  })
})
