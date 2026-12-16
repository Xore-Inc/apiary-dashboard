import { describe, expect, it } from 'vitest'
import {
  VERDICT_PILL,
  ageColor,
  ageText,
  certCurrent,
  webPagesOf,
} from './webPages'

describe('web-page analysis', () => {
  it('reads the host file defensively', () => {
    const w = webPagesOf({
      job: 'j',
      target: 'https://x.example/',
      pages: [
        {
          id: '1',
          url: 'https://x.example/',
          verdict: 'bogus',
          detections: [{ name: 'n', severity: 'nope' }],
          tls: {
            valid: true,
            chain: [
              {
                cn: 'x.example',
                not_before: '2026-01-01T00:00:00Z',
                not_after: '2027-01-01T00:00:00Z',
              },
            ],
          },
          requests: [0, 'x'],
        },
      ],
      requests: [
        {
          i: 0,
          url: 'https://x.example/',
          pseudo_headers: [[':method', 'GET'], ['bad']],
          response_body: { offset: 10, len: 5 },
        },
      ],
      bodies: { file: 'j.bodies.bin' },
    })
    expect(w.pages[0].verdict).toBe('unresolved')
    expect(w.pages[0].detections[0].severity).toBe('low')
    expect(w.pages[0].requests).toEqual([0])
    expect(w.requests[0].pseudoHeaders).toEqual([[':method', 'GET']])
    expect(w.requests[0].responseBody).toMatchObject({ offset: 10, len: 5 })
    expect(w.hasBodies).toBe(true)
    expect(
      certCurrent(w.pages[0].tls!.chain[0], Date.parse('2026-06-01T00:00:00Z')),
    ).toBe(true)
    expect(webPagesOf(null).pages).toEqual([])
  })

  it('keeps verdicts independent of recorded detections (#4722)', () => {
    const cases = [
      [{}, 'unresolved', 'gray'],
      [{ verdict: null }, 'unresolved', 'gray'],
      [{ verdict: '' }, 'unresolved', 'gray'],
      [{ verdict: 'unavailable' }, 'unresolved', 'gray'],
      [{ verdict: 'future' }, 'unresolved', 'gray'],
      [{ verdict: 'no-threats' }, 'no-threats', 'green'],
      [{ verdict: 'suspicious' }, 'suspicious', 'orange'],
      [{ verdict: 'malicious' }, 'malicious', 'red'],
    ] as const
    for (const [raw, expected, color] of cases) {
      for (const detections of [[], [{ name: 'signal', severity: 'low' }]]) {
        const [page] = webPagesOf({ pages: [{ ...raw, detections }] }).pages
        expect(page.verdict).toBe(expected)
        expect(VERDICT_PILL[page.verdict].color).toBe(color)
        expect(page.detections).toHaveLength(detections.length)
      }
    }
  })

  it('colours young domains', () => {
    expect([
      ageColor(3),
      ageColor(100),
      ageColor(4000),
      ageColor(null),
    ]).toEqual(['red', 'orange', 'green', 'gray'])
    expect([ageText(0), ageText(30), ageText(400), ageText(3650)]).toEqual([
      'less than a day',
      '30 days',
      '13 months',
      '9 years',
    ])
  })
})
