import type * as query from '#/lib/query'
import { expect, it, vi } from 'vitest'
import { Route } from '#/routes/_layout/events.index'

const keys = vi.hoisted(() => [] as unknown[][])
vi.mock('#/lib/query', async (original) => ({
  ...(await original<typeof query>()),
  ensure: async (_: unknown, { queryKey }: { queryKey: unknown[] }) => {
    keys.push(queryKey)
    return { rowsPerPage: 25 }
  },
}))

it('scopes event counts like rows across sensor changes, paging and back', async () => {
  const route = Route.options as unknown as {
    validateSearch: (input: object) => object
    loaderDeps: (input: { search: object }) => object
    loader: (input: { deps: object; context: object }) => Promise<unknown>
  }
  async function visit(sensor: string, page = 1) {
    keys.length = 0
    const search = route.validateSearch({
      sensor,
      page,
      since: '1h',
      command: 'a,b',
    })
    const deps = route.loaderDeps({
      search: { ...search, range: '24h', settings: true },
    })
    await route.loader({ deps, context: {} })
    const counts = keys.find(([name]) => name === 'getFacets')
    const rows = keys.find(([name]) => name === 'getEvents')
    const scope = { sensor, since: '1h', command: 'a,b' }
    expect(counts).toEqual(['getFacets', 'events', scope])
    expect(rows).toEqual([
      'getEvents',
      { ...scope, offset: (page - 1) * 25, limit: 25 },
    ])
    return counts
  }
  const first = await visit('east')
  expect(await visit('east', 2)).toEqual(first)
  expect(await visit('west')).not.toEqual(first)
  expect(await visit('east')).toEqual(first)
})
