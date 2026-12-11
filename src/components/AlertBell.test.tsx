import { describe, expect, it } from 'vitest'
import { bellText } from './AlertBell'

describe('alert bell text', () => {
  it('names the badge it shows, so the accessible name contains the visible text', () => {
    expect(bellText(100)).toEqual({
      label: 'Alerts, 99+ open',
      badge: '99+',
      tooltip: 'Alerts, 100 open',
    })
    expect(bellText(7)).toEqual({
      label: 'Alerts, 7 open',
      badge: '7',
      tooltip: 'Alerts, 7 open',
    })
  })

  it('is a plain bell with nothing open or no count', () => {
    expect(bellText(0).label).toBe('Alerts')
    expect(bellText(null).badge).toBe('')
  })
})
