// The resource reads (#309): each data class has its freshness, every page
// reads through them, and no loader keys its cache on search params it does
// not use.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FRESHNESS, createQueryClient, refreshPageData } from '#/lib/query'
import * as resources from './resources'

const classOf = (make: (...args: never[]) => { meta: { freshness: string } }) =>
  make().meta.freshness

describe('freshness by data class', () => {
  it('live views are asked again on every visit', () => {
    for (const read of [
      resources.alertsQuery,
      resources.eventsQuery,
      resources.sourceHealthQuery,
    ])
      expect(classOf(read)).toBe('live')
  })
  it('the filter vocabulary is not part of the live event list', () => {
    expect(classOf(resources.filterValuesQuery)).toBe('slow')
    expect(resources.filterValuesQuery().queryKey).toEqual(['getFilterValues'])
  })
  it('lists and aggregates are reused for 30 s', () => {
    for (const read of [
      resources.sourcesPageQuery,
      resources.networkCampaignsQuery,
      resources.attackersPageQuery,
      resources.overviewPageQuery.vectors,
      resources.overviewViewsQuery,
      resources.payloadsQuery,
      resources.payloadsPageQuery,
      resources.shellSummaryQuery,
    ])
      expect(classOf(read)).toBe('normal')
    expect(FRESHNESS.normal.staleTime).toBe(30_000)
  })
  it('the overview headline follows the stream, unlike its slow regions', () => {
    expect(classOf(resources.overviewPageQuery.head)).toBe('live')
  })
  it('detail pages, catalogs, configuration and reports are reused for minutes', () => {
    for (const read of [
      resources.ipProfileQuery,
      resources.asnQuery,
      resources.campaignQuery,
      resources.clusterQuery,
      resources.payloadAnalysisQuery,
      resources.ghidraAnalysisQuery,
      resources.sensorCatalogQuery,
      resources.settingsQuery,
      resources.reportsQuery,
      resources.shellConfigQuery,
      resources.relatedQuery,
      resources.filterValuesQuery,
    ])
      expect(classOf(read)).toBe('slow')
  })
  it('keys are the server function and its arguments, so pages share an entity', () => {
    expect(resources.ipProfileQuery('192.0.2.1').queryKey).toEqual([
      'getIpProfile',
      '192.0.2.1',
    ])
    expect(resources.relatedQuery('asn', 'AS4134').queryKey).toEqual([
      'getRelated',
      'asn',
      'AS4134',
    ])
    // One region, selection and range per read: each overview region is its own entry (#578).
    expect(
      resources.overviewPageQuery.vectors({
        part: 'vectors',
        sensors: 'cowrie,dionaea',
        since: '7d',
      }).queryKey,
    ).toEqual([
      'getOverviewPage',
      { part: 'vectors', sensors: 'cowrie,dionaea', since: '7d' },
    ])
  })
})

describe('refreshPageData', () => {
  it("asks the page's reads again, never the shell's, and joins a read still running", async () => {
    const client = createQueryClient()
    let page = 0
    let calls = 0
    let shell = 0
    let release: () => void = () => {}
    const pageRead = {
      queryKey: resources.alertsQuery().queryKey as readonly unknown[],
      meta: { freshness: 'live' },
      staleTime: 0,
      queryFn: () => {
        calls++
        return new Promise<number>(
          (resolve) => (release = () => resolve(++page)),
        )
      },
    }
    const shellRead = {
      queryKey: resources.preferencesQuery().queryKey as readonly unknown[],
      meta: { freshness: 'normal' },
      staleTime: 0,
      queryFn: async () => ++shell,
    }
    // Observed, as a mounted page observes its reads.
    const { QueryObserver } = await import('@tanstack/react-query')
    const unsubscribe = [
      new QueryObserver(client, pageRead).subscribe(() => {}),
      new QueryObserver(client, shellRead).subscribe(() => {}),
    ]
    release()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect([page, shell]).toEqual([1, 1])
    const running = refreshPageData(client)
    // A second refresh while the first read runs joins it.
    void refreshPageData(client)
    release()
    await running
    expect(page).toBe(2)
    expect(calls).toBe(2)
    expect(shell).toBe(1)
    for (const off of unsubscribe) off()
  })
})

const dir = join(import.meta.dirname, '../routes/_layout')
const routes = readdirSync(dir).filter((f) => f.endsWith('.tsx'))
const source = (file: string) => readFileSync(join(dir, file), 'utf8')
const reads = [
  ...readFileSync(join(import.meta.dirname, 'queries.ts'), 'utf8').matchAll(
    /const (\w+)Fn = createServerFn\(\{ method: 'GET' \}\)/g,
  ),
].map((m) => m[1])

describe('page routes', () => {
  it('read the cache, not the loader data the router keeps', () => {
    expect(
      routes.filter((f) =>
        /\b(Route|parent)\.useLoaderData\(\)/.test(
          source(f).replace(/ReturnType<typeof Route\.useLoaderData>/g, ''),
        ),
      ),
    ).toEqual([])
  })
  it('call no read server function directly (a loader goes through ensure)', () => {
    const direct = routes.flatMap((f) => {
      const m = source(f).match(/import \{([^}]*)\} from '#\/data\/queries'/)
      const names = m ? m[1].split(',').map((n) => n.trim()) : []
      // A one-off read a page makes on demand (a search, a VNC bridge) is not a page read.
      return names
        .filter(
          (n) =>
            reads.includes(n) &&
            !['semanticSearch', 'getSandboxVncBridge'].includes(n),
        )
        .map((n) => `${f}: ${n}`)
    })
    expect(direct).toEqual([])
  })
  it('key their loaders on the search params they read, never the whole search', () => {
    expect(
      routes.filter(
        (f) =>
          /loaderDeps: \(\{ search \}\) => \(\{ \.\.\.search/.test(source(f)) ||
          /loaderDeps: \(\{ search \}\) => search\b/.test(source(f)),
      ),
    ).toEqual([])
  })
})

it('reuses warm sensor history only for the same sensor, page and access context', async () => {
  const client = createQueryClient()
  const viewer = { name: 'a', email: 'a@example.test', roles: ['viewer'] }
  const admin = { ...viewer, roles: ['admin'] }
  const first = resources.sensorEventsQuery('cowrie', 1, viewer)
  let calls = 0
  const read: typeof first = {
    ...first,
    queryFn: async () => {
      calls++
      return { total: 0, pageable: 0, rows: [] }
    },
  }
  await Promise.all([client.query(read), client.query(read)])
  await client.query(read)
  expect(calls).toBe(1)
  for (const other of [
    resources.sensorEventsQuery('mailoney', 1, viewer),
    resources.sensorEventsQuery('cowrie', 2, viewer),
    resources.sensorEventsQuery('cowrie', 1, admin),
    resources.sensorDetailQuery('cowrie', viewer),
  ])
    expect(client.getQueryData(other.queryKey)).toBeUndefined()
  client.clear()
})
