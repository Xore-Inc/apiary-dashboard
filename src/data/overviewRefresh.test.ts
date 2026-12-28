// @vitest-environment jsdom
// What a live tick re-reads on the overview (dash#344). jsdom: the query
// client only times a read out as stale in a browser.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryObserver } from '@tanstack/react-query'
import type { QueryObserverOptions } from '@tanstack/react-query'

import * as resources from '#/data/resources'
import { createQueryClient, refreshPageData } from '#/lib/query'

describe('the overview on a live tick (dash#344)', () => {
  afterEach(() => vi.useRealTimers())

  it('asks the headline every time and the slow reads only when stale', async () => {
    vi.useFakeTimers()
    const client = createQueryClient()
    const calls: Record<string, number> = {}
    const window = { part: 'head' as const }
    const reads = {
      head: resources.overviewPageQuery.head(window),
      activity: resources.overviewPageQuery.activity({ part: 'activity' }),
      origins: resources.overviewPageQuery.origins({ part: 'origins' }),
      vectors: resources.overviewPageQuery.vectors({ part: 'vectors' }),
      views: resources.overviewViewsQuery('health', ''),
    }
    // Observed as the page observes them, the backend call replaced by a count.
    const off = Object.entries(reads).map(([name, options]) =>
      // Only the count matters here, not the answer's shape.
      new QueryObserver(client, {
        ...options,
        queryFn: async () => (calls[name] = (calls[name] ?? 0) + 1),
      } as unknown as QueryObserverOptions).subscribe(() => {}),
    )
    client.mount()
    await vi.advanceTimersByTimeAsync(0)
    // The first read of each: the observers have no cached answer.
    await client.refetchQueries({ type: 'active' })
    for (const name of Object.keys(calls)) calls[name] = 0
    // Seven ticks, 27 s apart: the idle window measured on the live page.
    for (let tick = 0; tick < 7; tick++) {
      await vi.advanceTimersByTimeAsync(27_000)
      await refreshPageData(client, { staleOnly: true })
    }
    expect(calls).toEqual({
      head: 7,
      activity: 3,
      origins: 3,
      vectors: 3,
      views: 3,
    })
    // What a manual refresh does: everything, fresh or not.
    await refreshPageData(client)
    expect(calls).toEqual({
      head: 8,
      activity: 4,
      origins: 4,
      vectors: 4,
      views: 4,
    })
    for (const stop of off) stop()
    client.unmount()
  })

  it('is what the overview page asks for', () => {
    expect(
      readFileSync(join(process.cwd(), 'src/routes/_layout/index.tsx'), 'utf8'),
    ).toMatch(/useLiveRefresh\([^;]+staleOnly: true/)
  })
})
