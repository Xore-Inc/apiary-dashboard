// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EventNotifications } from './EventNotifications'

const live = vi.hoisted(() => ({
  emit: (_event: object) => {},
  prefs: {
    notifyDesktop: true,
    notifySound: false,
    notifySeverity: 'high',
    notifyCanary: true,
  },
}))
vi.mock('#/lib/live', () => ({
  useLiveEvents: (handler: typeof live.emit) => {
    live.emit = handler
  },
}))
vi.mock('#/lib/prefs', () => ({ usePreferences: () => live.prefs }))
const notices = vi.fn()
const audio = vi.fn()
const emit = (summary: string, sensor = 'cowrie', severity = 'high') =>
  live.emit({ summary, sensor, severity, srcIp: '192.0.2.1', id: summary })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(0)
  live.prefs.notifyDesktop = true
  live.prefs.notifySound = false
  vi.stubGlobal(
    'Notification',
    Object.assign(notices, { permission: 'granted' }),
  )
  vi.stubGlobal('AudioContext', audio)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('delivers the quiet tail and uses the newest eligible arrival', () => {
  render(<EventNotifications />)
  emit('first')
  expect(notices).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(2000)
  emit('second')
  vi.advanceTimersByTime(4000)
  emit('third')
  emit('ignored', 'cowrie', 'low')
  vi.advanceTimersByTime(8999)
  expect(notices).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  expect(notices).toHaveBeenLastCalledWith(
    '2 events at high or above',
    expect.objectContaining({ body: 'Newest: third' }),
  )
  expect(notices).toHaveBeenCalledTimes(2)
})

it('distinguishes canary exceptions from threshold matches', () => {
  render(<EventNotifications />)
  emit('first')
  emit('second')
  emit('trip', 'canarytokens', 'info')
  vi.advanceTimersByTime(15000)
  expect(notices).toHaveBeenLastCalledWith(
    '2 events including 1 below-threshold canary alert',
    expect.objectContaining({ body: 'Newest: trip' }),
  )
})

it.each([15000, 60000])(
  'folds an arrival before a delayed timer at %i ms into one dispatch',
  (now) => {
    render(<EventNotifications />)
    emit('first')
    emit('queued')
    vi.setSystemTime(now)
    emit('boundary')
    vi.advanceTimersByTime(30000)
    expect(notices).toHaveBeenCalledTimes(2)
    expect(notices.mock.calls[1][1].body).toBe('Newest: boundary')
  },
)

it('chimes once per interval under sustained sound-only traffic', () => {
  live.prefs.notifyDesktop = false
  live.prefs.notifySound = true
  render(<EventNotifications />)
  for (let i = 0; i < 31; i++) {
    emit(String(i))
    vi.advanceTimersByTime(1000)
  }
  expect(audio).toHaveBeenCalledTimes(3)
  vi.advanceTimersByTime(14000)
  expect(audio).toHaveBeenCalledTimes(4)
  expect(notices).not.toHaveBeenCalled()
})

it.each(['permission', 'disabled', 'logout', 'scope', 'unmount', 'threshold'])(
  'cancels the pending notice on %s',
  (change) => {
    const view = render(<EventNotifications />)
    emit('first')
    emit('queued')
    if (change === 'permission')
      Object.assign(notices, { permission: 'denied' })
    if (change === 'logout') window.dispatchEvent(new Event('pagehide'))
    if (change === 'unmount') view.unmount()
    if (change === 'scope') view.rerender(<EventNotifications key="other" />)
    if (change === 'disabled' || change === 'threshold') {
      if (change === 'disabled') live.prefs.notifyDesktop = false
      else live.prefs.notifySeverity = 'critical'
      view.rerender(<EventNotifications />)
      live.prefs.notifySeverity = 'high'
    }
    vi.advanceTimersByTime(30000)
    expect(notices).toHaveBeenCalledTimes(1)
  },
)
