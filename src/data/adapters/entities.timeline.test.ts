// The timeline adapter passes the backend's `recorded` flag and reading
// through untouched, and adds neither when the backend sent none.
import { expect, it } from 'vitest'
import { entityTimeline } from './entities'
import type { EntityTimelineWire } from '../contracts/entities'

const wire = (items: EntityTimelineWire['items']): EntityTimelineWire => ({
  id: 's1',
  entity: { kind: 'session', value: 's1' },
  range: '7d',
  total: items.length,
  items,
})

const reading = {
  clauses: [
    {
      text: 'Asks which system this is.',
      rule: 'shell.uname',
      fields: ['honeypot.input'],
      start: 5,
      end: 13,
    },
  ],
}

it('keeps the recorded flag and the reading of an event item', () => {
  const [item] = entityTimeline(
    wire([
      {
        id: 'a',
        at: '2026-10-09T10:00:01Z',
        kind: 'event',
        title: 'cmd: uname -a',
        detail: '192.0.2.7 · cowrie',
        severity: null,
        href: '/events/a',
        recorded: true,
        reading,
      },
    ]),
  )
  expect(item.recorded).toBe(true)
  expect(item.reading).toEqual(reading)
})

it('adds neither to an item the backend titled in its own words', () => {
  const [item] = entityTimeline(
    wire([
      {
        id: 'c',
        at: '2026-10-09T10:00:03Z',
        kind: 'alert',
        title: 'ET SCAN Example signature',
        detail: '192.0.2.7 · suricata',
        severity: 'high',
        href: '/events/c',
      },
    ]),
  )
  expect('recorded' in item).toBe(false)
  expect('reading' in item).toBe(false)
})
