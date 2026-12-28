// The dashboard's writes (#309), on a data cache holding literal answers:
// acknowledging shows while it is pending, leaves the cached answers alone,
// and every write invalidates what it changes. The write itself is
// a stand-in the test resolves or rejects; nothing reaches a backend.
import { describe, expect, it, vi } from 'vitest'
import { MutationObserver } from '@tanstack/react-query'
import type { DataTag, QueryKey } from '@tanstack/react-query'
import { createQueryClient } from '#/lib/query'
import { mutationOptions } from '#/lib/mutation'
import { alertKeyOf } from './shared'
import { alertDetailQuery, alertsQuery, preferencesQuery } from './resources'
import type { AlertFinding } from './contracts/findings'
import findings from './__fixtures__/wire-findings.json'
import type {
  AlertGroup,
  AlertPageData,
  AlertRecord,
  Preferences,
} from './types'
import * as writes from './writes'
import { ACKNOWLEDGE_KEY, shownGroup } from '#/lib/alertIntent'
import type { Acknowledgement } from '#/lib/alertIntent'

/** The list's key as the answers it holds in these tests: never a refusal. */
const alertPage = alertsQuery().queryKey as unknown as DataTag<
  QueryKey,
  AlertPageData,
  Error
>

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const record = (key: string, acknowledged: boolean): AlertRecord => ({
  key,
  kind: 'campaign',
  message: `Campaign ${key}`,
  severity: 'high',
  count: 1,
  firstSeen: '2026-11-15T10:00:00Z',
  lastSeen: '2026-11-15T11:00:00Z',
  acknowledged,
})
const group = (
  id: string,
  acknowledged: boolean,
  keys: string[],
): AlertGroup => ({
  id: `${id}|${acknowledged}`,
  kind: 'campaign',
  message: `Campaign ${id}`,
  severity: 'high',
  count: keys.length,
  firstSeen: '2026-11-15T10:00:00Z',
  lastSeen: '2026-11-15T11:00:00Z',
  acknowledged,
  members: keys.map((key) => record(key, acknowledged)),
})

function mounted() {
  const queryClient = createQueryClient()
  const open = group('campaign|198.51.100.0/24', false, ['a-1', 'a-2'])
  const other = group('campaign|203.0.113.0/24', false, ['b-1'])
  const done = group('sensor|cowrie', true, ['c-1'])
  queryClient.setQueryData(alertPage, {
    groups: [open, other, done],
    total: 3,
    next: null,
    counts: null,
    matching: null,
    waiting: [],
    reviewCounts: null,
  })
  const detail = alertDetailQuery(alertKeyOf(open))
  const answer = {
    ...(findings.alert as AlertFinding),
    key: alertKeyOf(open),
  }
  queryClient.setQueryData(detail.queryKey, answer)
  return { queryClient, open, detail, reloadRoutes: vi.fn(async () => {}) }
}

describe('acknowledging an alert', () => {
  const pending = (queryClient: ReturnType<typeof createQueryClient>) =>
    queryClient
      .getMutationCache()
      .findAll({ mutationKey: ACKNOWLEDGE_KEY, status: 'pending' })
      .map((m) => m.state.variables as Acknowledgement)

  /** Starts a write on these records; the test answers it. */
  const start = (
    t: ReturnType<typeof mounted>,
    keys: string[],
    acknowledged: boolean,
  ) => {
    let answer: { confirm: () => void; refuse: () => void }
    const observer = new MutationObserver(
      t.queryClient,
      mutationOptions(t.queryClient, t.reloadRoutes, {
        ...writes.acknowledgeAlertsWrite(),
        write: () =>
          new Promise<number>((resolve, reject) => {
            answer = {
              confirm: () => resolve(keys.length),
              refuse: () => reject(new Error('403 forbidden')),
            }
          }),
      }),
    )
    const done = observer.mutate({ keys, acknowledged }).catch(() => {})
    return {
      confirm: () => (answer.confirm(), done),
      refuse: () => (answer.refuse(), done),
    }
  }
  const shown = (t: ReturnType<typeof mounted>) =>
    t.queryClient
      .getQueryData(alertPage)!
      .groups.slice(0, 2)
      .map((g) =>
        shownGroup(g, pending(t.queryClient)).members.map((m) =>
          m.acknowledged ? 1 : 0,
        ),
      )

  it('shows while pending, leaves the cached answers alone, and asks again', async () => {
    const t = mounted()
    const before = t.queryClient.getQueryData(alertPage)
    const ack = start(t, ['a-1', 'a-2'], true)
    await settle()
    expect(shown(t)).toEqual([[1, 1], [0]])
    expect(t.queryClient.getQueryData(alertPage)).toBe(before)
    await ack.confirm()
    expect(t.reloadRoutes).toHaveBeenCalledTimes(1)
    expect(
      t.queryClient.getQueryState(alertsQuery().queryKey)?.isInvalidated,
    ).toBe(true)
  })

  it('keeps the other record pending when one is refused (#660)', async () => {
    const t = mounted()
    const a = start(t, ['a-1'], true)
    await settle()
    start(t, ['b-1'], true)
    await settle()
    await a.refuse()
    expect(shown(t)).toEqual([[0, 0], [1]])
  })

  it('brings neither back when both are refused in order', async () => {
    const t = mounted()
    const a = start(t, ['a-1'], true)
    await settle()
    const b = start(t, ['b-1'], true)
    await settle()
    await a.refuse()
    await b.refuse()
    expect(shown(t)).toEqual([[0, 0], [0]])
  })

  it('keeps a reopen when the acknowledge of the same record is refused', async () => {
    const t = mounted()
    const ack = start(t, ['a-1'], true)
    await settle()
    start(t, ['a-1'], false)
    await settle()
    expect(shown(t)).toEqual([[0, 0], [0]])
    await ack.refuse()
    expect(shown(t)).toEqual([[0, 0], [0]])
  })

  it('shows the older write again when the newer one is refused', async () => {
    const t = mounted()
    start(t, ['a-1'], true)
    await settle()
    const reopen = start(t, ['a-1'], false)
    await settle()
    await reopen.refuse()
    expect(shown(t)).toEqual([[1, 0], [0]])
  })

  it('lays a pending write over an answer that arrived meanwhile', async () => {
    const t = mounted()
    start(t, ['b-1'], true)
    await settle()
    // A live refresh: the server has not applied the write yet.
    t.queryClient.setQueryData(alertPage, (page) => ({ ...page! }))
    expect(shown(t)).toEqual([[0, 0], [1]])
    expect(pending(t.queryClient)).toHaveLength(1)
  })
})

describe('saving a preference', () => {
  it('shows at once and is rolled back when refused', async () => {
    const queryClient = createQueryClient()
    const prefs = {
      density: 'compact',
      theme: 'system',
      motion: 'system',
    } as Preferences
    queryClient.setQueryData(preferencesQuery().queryKey, prefs)
    const next = {
      ...prefs,
      density:
        prefs.density === 'compact'
          ? ('comfortable' as const)
          : ('compact' as const),
    }
    let refuse: (error: Error) => void = () => {}
    const save = new MutationObserver(
      queryClient,
      mutationOptions(queryClient, async () => {}, {
        ...writes.savePreferencesWrite(),
        write: () => new Promise<void>((_, reject) => (refuse = reject)),
      }),
    )
    const done = save.mutate(next)
    await settle()
    expect(queryClient.getQueryData(preferencesQuery().queryKey)?.density).toBe(
      next.density,
    )
    refuse(new Error('403 forbidden'))
    await expect(done).rejects.toThrow()
    expect(queryClient.getQueryData(preferencesQuery().queryKey)?.density).toBe(
      prefs.density,
    )
  })
})

describe('every write', () => {
  it('names what it changes', () => {
    for (const [name, make] of Object.entries(writes)) {
      const options = (make as () => { invalidates: unknown })()
      expect(options.invalidates, name).toBeDefined()
    }
  })
})
