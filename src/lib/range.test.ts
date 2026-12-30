import { describe, expect, it } from 'vitest'
import {
  customSpan,
  defaultRangeOf,
  eventWindow,
  isRange,
  presetRange,
  rangeLabel,
  spanOf,
  timeScopeOf,
  weekCapped,
  weekRangeOf,
} from './range'

describe('the app-wide time range', () => {
  const span = '2026-11-01T00:00Z..2026-11-08T00:00Z'

  it('accepts the presets, All time and an ordered custom span', () => {
    for (const value of ['1h', '6h', '24h', '7d', '30d', 'all', span])
      expect(isRange(value)).toBe(true)
    expect(isRange('365d')).toBe(false)
    expect(isRange('2026-11-08T00:00Z..2026-11-01T00:00Z')).toBe(false)
    expect(isRange('2026-11-01..2026-11-08')).toBe(false)
  })

  it('reads a custom span into its two instants', () => {
    expect(customSpan(span)).toEqual({
      from: '2026-11-01T00:00Z',
      to: '2026-11-08T00:00Z',
    })
    expect(customSpan('7d')).toBeUndefined()
  })

  it('writes a span in whole UTC minutes', () => {
    expect(
      spanOf(
        new Date('2026-11-01T00:00:42Z'),
        new Date('2026-11-08T12:30:00Z'),
      ),
    ).toBe('2026-11-01T00:00Z..2026-11-08T12:30Z')
  })

  it('sends a custom span as absolute bounds and All time as no bound', () => {
    // RFC 3339 with seconds: the backend refuses the minute form.
    expect(eventWindow(span)).toEqual({
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-08T00:00:00.000Z',
    })
    expect(eventWindow('all')).toEqual({ since: 'all' })
    expect(eventWindow('7d')).toEqual({ since: '7d' })
    expect(eventWindow(undefined)).toEqual({ since: '24h' })
  })

  it('reads a preset-only endpoint at the widest preset for All time and a custom span', () => {
    expect(presetRange('all')).toBe('30d')
    expect(presetRange(span)).toBe('30d')
    expect(presetRange('1h')).toBe('1h')
    expect(presetRange(undefined)).toBe('24h')
  })

  it('shows the time control only on the routes that read a window', () => {
    expect(timeScopeOf('/events')).toBe('full')
    expect(timeScopeOf('/sources/10.0.0.1/events')).toBe('full')
    expect(timeScopeOf('/sources/10.0.0.1/timeline')).toBe('full')
    expect(timeScopeOf('/payloads')).toBe('full')
    expect(timeScopeOf('/payload-workbench/results')).toBe('full')
    expect(timeScopeOf('/payload-workbench/results/cape')).toBe('full')
    expect(timeScopeOf('/payload-workbench/results/all')).toBe('full')
    expect(timeScopeOf('/payload-workbench/results/performance')).toBe('full')
    expect(timeScopeOf('/payload-workbench/results/queue')).toBe('none')
    expect(timeScopeOf('/sources/10.0.0.1/sessions')).toBe('presets')
    expect(timeScopeOf('/identities/abc/timeline')).toBe('presets')
    // Single-entity detail, source health, overview and the rest read no window.
    expect(timeScopeOf('/events/evt-1')).toBe('none')
    expect(timeScopeOf('/sessions/s-1')).toBe('none')
    expect(timeScopeOf('/sensors/cowrie-1/health')).toBe('none')
    expect(timeScopeOf('/payloads/abc123/indicators')).toBe('none')
    expect(timeScopeOf('/')).toBe('full')
    expect(timeScopeOf('/settings')).toBe('none')
  })

  it('shows All time on the results page when the URL names no range, the day elsewhere', () => {
    expect(defaultRangeOf('/payload-workbench/results')).toBe('all')
    expect(defaultRangeOf('/payload-workbench/results/yara')).toBe('all')
    expect(defaultRangeOf('/events')).toBe('24h')
    expect(defaultRangeOf('/payloads')).toBe('24h')
  })

  it('gives the analytics page the week presets and the alert list All time (APIARY#426)', () => {
    expect(timeScopeOf('/')).toBe('full')
    expect(timeScopeOf('/alerts')).toBe('full')
    expect(timeScopeOf('/kill-chain')).toBe('week')
    expect(timeScopeOf('/alerts/abc')).toBe('none')
    expect(defaultRangeOf('/alerts')).toBe('all')
    expect(defaultRangeOf('/kill-chain')).toBe('24h')
  })

  it('reads at most seven days on a week page, and says so when it cannot give more', () => {
    expect(weekRangeOf(undefined)).toBe('24h')
    expect(weekRangeOf('6h')).toBe('6h')
    expect(weekRangeOf('7d')).toBe('7d')
    expect(weekRangeOf('30d')).toBe('7d')
    expect(weekRangeOf('all')).toBe('7d')
    expect(weekRangeOf(span)).toBe('7d')
    expect(weekCapped('7d')).toBe(false)
    expect(weekCapped('30d')).toBe(true)
    expect(weekCapped('all')).toBe(true)
    expect(weekCapped(span)).toBe(true)
    expect(weekCapped(undefined)).toBe(false)
  })

  it('captions a custom span with absolute dates, whatever the relative-time setting', () => {
    // A caption that reads "23 d ago" does not say which window it is (#426).
    const label = rangeLabel(span)
    expect(label).toContain(' to ')
    expect(label).not.toMatch(/ago/)
  })
})
