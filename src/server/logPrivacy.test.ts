// dash#722: fabricated confidential markers, pushed into every diagnostic sink
// this tier writes, must not come out of any of them; the event, the bounded
// cause and the safe fields must. The markers are invented.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { warnThrottled } from './faults'
import { safeLogText } from './logText'
import {
  EVENT_FIELDS,
  flushNamedEvents,
  recordNamedEvent,
  renderMetrics,
} from './obs'

const MARK = 'CONFIDENTIAL-MARKER'
// Spelled out so the repository's own leak scan does not read a credential.
const AT = String.fromCharCode(64)
// Far enough apart that the throttle never swallows one.
let clock = Date.now()
const later = () => (clock += 60_000)
const written: string[] = []
for (const sink of ['log', 'warn', 'info', 'error'] as const)
  vi.spyOn(console, sink).mockImplementation((...args: unknown[]) => {
    written.push(args.map(String).join(' '))
  })
const output = () => written.join('\n') + renderMetrics()

afterEach(() => {
  written.length = 0
})

it.each([
  ['a password in a URL', `redis://default:${MARK}@store:6379 refused`],
  ['a bearer token', `401 for Authorization: Bearer ${MARK}`],
  ['a compact JWS', `bad token eyJhbGciOiJSUzI1NiJ9.${MARK}.c2ln`],
  ['a sign-in code', `GET /auth/callback?code=${MARK}&x=1 failed`],
  ['a token parameter', `logout?id_token=${MARK}`],
])('never writes %s from an error', (_class, message) => {
  warnThrottled('[session] store:', new Error(message), later())
  warnThrottled('[session] store:', message, later())
  expect(written).toHaveLength(2)
  expect(safeLogText(message)).not.toContain(MARK)
  expect(output()).not.toContain(MARK)
  expect(output()).toContain('[redacted]')
})

describe('named events', () => {
  it('write only the approved fields of their class, nested values included', async () => {
    for (const name of Object.keys(EVENT_FIELDS))
      recordNamedEvent(name, {
        session_id: MARK,
        username: MARK,
        detail: { token: MARK },
        reason: `https://user:${MARK}${AT}host/`,
        problem: `Bearer ${MARK}`,
        kid: 'edge-1',
      })
    recordNamedEvent('not_listed', { reason: MARK })
    await flushNamedEvents()
    expect(written).toHaveLength(Object.keys(EVENT_FIELDS).length + 1)
    expect(output()).not.toContain(MARK)
    expect(output()).toContain('"event.action":"auth_callback_failed"')
    expect(output()).toContain('"kid":"edge-1"')
  })

  it('write an object in an approved field as its type, not its content', async () => {
    recordNamedEvent('auth_callback_failed', { reason: { token: MARK } })
    await flushNamedEvents()
    expect(output()).not.toContain(MARK)
    expect(output()).toContain('[object Object]')
  })
})
