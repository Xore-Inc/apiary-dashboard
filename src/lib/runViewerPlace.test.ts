import { expect, it } from 'vitest'
import { viewerSearch } from '#/components/payloadRunsArgs'
import { nextPlace } from './runViewerPlace'

it('drops what belongs to the previous process, section, table and row', () => {
  const deep = { pid: 5, detail: 'main', behaviour: 'b', event: 3 } as const
  expect(nextPlace(deep, { pid: 7, detail: 'main' })).toEqual({
    pid: 7,
    detail: 'main',
  })
  expect(nextPlace(deep, { detail: 'files' })).toEqual({
    pid: 5,
    detail: 'files',
  })
  expect(nextPlace(deep, { behaviour: 'c' })).toEqual({
    pid: 5,
    detail: 'main',
    behaviour: 'c',
  })
  expect(nextPlace(deep, { pid: null })).toEqual({})
  const row = { view: 'http', vq: 'x', vp: 4, row: 9, stream: 2 } as const
  expect(nextPlace(row, { view: 'dns' })).toEqual({ view: 'dns' })
  expect(nextPlace(row, { row: 10 })).toEqual({
    view: 'http',
    vq: 'x',
    vp: 4,
    row: 10,
  })
})

it('keeps the list as it was filtered when a detail opens and closes', () => {
  const list = { tq: 'syswow64', tp: 2, important: true, pid: 5 }
  const open = nextPlace(list, { detail: 'main' })
  expect(nextPlace(open, { behaviour: 'b' })).toMatchObject(list)
  expect(nextPlace(open, { detail: null })).toEqual(list)
})

it('goes from a threat to its stream, and starts a new filter at page one', () => {
  expect(
    nextPlace(
      { view: 'threats', row: 3, vq: 'dns' },
      { view: 'connections', row: 8, via: 3 },
    ),
  ).toEqual({ view: 'connections', row: 8, via: 3 })
  expect(nextPlace({ vq: 'a', vp: 3 }, { vq: 'ab' })).toEqual({ vq: 'ab' })
  expect(nextPlace({ tp: 3, vp: 2 }, { important: true })).toEqual({
    important: true,
  })
})

it('reads its own address back and drops anything else', () => {
  const place = { view: 'http', row: 0, stream: 2, vq: 'a b', tp: 3 } as const
  expect(viewerSearch(place)).toMatchObject(place)
  expect(
    viewerSearch({ row: '-1', stream: 'x', tp: 0, vq: {}, via: 1.5 }),
  ).toEqual(viewerSearch({}))
})

it('keeps the steps view and the picked step of an address, and no other text', () => {
  expect(viewerSearch({ nav: 'time', visit: 'n12' })).toMatchObject({
    nav: 'time',
    visit: 'n12',
  })
  const other = viewerSearch({ nav: 'pages', visit: 'https://example.test/' })
  expect([other.nav, other.visit]).toEqual([undefined, undefined])
  expect(nextPlace({ nav: 'tree', visit: 'n1' }, { visit: null })).toEqual({
    nav: 'tree',
  })
})

it('drops the picked step with its view, and both with the tab', () => {
  const at = { tab: 'browser', nav: 'tree', visit: 'n2' } as const
  expect(nextPlace(at, { nav: null })).toEqual({ tab: 'browser' })
  expect(nextPlace(at, { nav: 'time' })).toEqual({
    tab: 'browser',
    nav: 'time',
  })
  expect(nextPlace(at, { view: 'actions' })).toEqual({ tab: 'actions' })
})
