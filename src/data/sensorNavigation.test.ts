import type * as QueriesModule from './queries'
import { expect, it, vi } from 'vitest'
import { createQueryClient } from '#/lib/query'
import { Route as parent } from '#/routes/_layout/sensors.$sensor'
import { Route as events } from '#/routes/_layout/sensors.$sensor.events'
import { sensorEventsQuery } from './resources'

const reads = vi.hoisted(() => ({
  getSensorDetail: vi.fn(),
  getSensorEvents: vi.fn(),
}))

vi.mock('./queries', async (original) => ({
  ...(await original<typeof QueriesModule>()),
  ...reads,
}))

it('loads history only on the Events route and never waits on the summary to start it', async () => {
  const queryClient = createQueryClient()
  const user = { name: 'operator', email: 'op@example.test', roles: ['viewer'] }
  const input = {
    params: { sensor: 'cowrie' },
    context: { queryClient, user },
    deps: { page: 1 },
  }
  const summary = Promise.withResolvers<{ sensors: string[] }>()
  const history = Promise.withResolvers<{
    rows: never[]
    total: number
    pageable: number
  }>()
  reads.getSensorDetail.mockReturnValue(summary.promise)
  reads.getSensorEvents.mockReturnValue(history.promise)
  const load = parent.options.loader
  const visit = events.options.loader
  if (typeof load !== 'function' || typeof visit !== 'function')
    throw new Error('Expected sensor route loaders')
  const shared = load({
    params: input.params,
    context: input.context,
  } as Parameters<typeof load>[0])
  const destination = input as Parameters<typeof visit>[0]
  expect(reads.getSensorDetail).toHaveBeenCalledOnce()
  expect(reads.getSensorEvents).not.toHaveBeenCalled()
  visit(destination)
  expect(reads.getSensorEvents).toHaveBeenCalledWith('cowrie', 1)
  summary.resolve({ sensors: ['cowrie'] })
  await expect(shared).resolves.toEqual({ sensors: ['cowrie'] })
  const first = sensorEventsQuery('cowrie', 1, user)
  const second = sensorEventsQuery('mailoney', 1, user)
  await queryClient.cancelQueries({ queryKey: first.queryKey })
  history.resolve({ rows: [], total: 0, pageable: 0 })
  expect(queryClient.getQueryData(second.queryKey)).toBeUndefined()
  reads.getSensorEvents.mockResolvedValue({ rows: [], total: 0, pageable: 0 })
  visit({
    ...destination,
    params: { ...destination.params, sensor: 'mailoney' },
  })
  await queryClient.query(second)
  visit({
    ...destination,
    params: { ...destination.params, sensor: 'mailoney' },
  })
  expect(reads.getSensorEvents).toHaveBeenCalledTimes(2)
  expect(queryClient.getQueryData(first.queryKey)).toBeUndefined()
  queryClient.clear()
})
