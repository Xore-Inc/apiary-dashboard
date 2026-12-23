// The roles keep their promises: text is readable on every ground it stands
// on (WCAG 2.2 AA, 4.5:1), in both modes and in high contrast; and the tape
// is softened against the paper, so that a long shift is not spent between
// pure black and pure white.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROLES, ROLES_HC } from './roles'
import type { Pair } from './roles'

type Role = keyof typeof ROLES
const SETS: Record<string, Record<Role, Pair>> = {
  standard: ROLES,
  'high contrast': { ...ROLES, ...ROLES_HC },
}
const MODES = ['light', 'dark'] as const

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Text role, then every ground it is set on. */
const TEXT_ON: Array<[Role, Role[]]> = [
  ['ink', ['paper', 'paperRaised', 'paperOver', 'paperSunk', 'markSoft']],
  ['inkSoft', ['paper', 'paperRaised', 'paperOver', 'paperSunk', 'markSoft']],
  ['tapeInk', ['tape', 'tapeRaised']],
  ['tapeInkSoft', ['tape', 'tapeRaised']],
  ['onMark', ['mark']],
  ['alarm', ['paper', 'paperRaised', 'alarmSoft']],
  ['caution', ['paper', 'paperRaised', 'cautionSoft']],
  ['fine', ['paper', 'paperRaised', 'fineSoft']],
  ['ink', ['alarmSoft', 'cautionSoft', 'fineSoft']],
  ['onAlarm', ['alarm']],
  ['onCaution', ['caution']],
  ['onFine', ['fine']],
]

describe('Verbatim roles', () => {
  for (const [name, roles] of Object.entries(SETS)) {
    for (const [index, mode] of MODES.entries()) {
      it(`${name}, ${mode}: text meets AA on every ground`, () => {
        const low = TEXT_ON.flatMap(([text, grounds]) =>
          grounds.map((ground) => ({
            pair: `${text} on ${ground}`,
            ratio: contrast(roles[text][index], roles[ground][index]),
          })),
        ).filter(({ ratio }) => ratio < 4.5)
        expect(low).toEqual([])
      })

      it(`${name}, ${mode}: a rule is visible on paper and on tape`, () => {
        expect(
          contrast(roles.rule[index], roles.paper[index]),
        ).toBeGreaterThanOrEqual(name === 'standard' ? 1.3 : 3)
        expect(
          contrast(roles.tapeRule[index], roles.tape[index]),
        ).toBeGreaterThanOrEqual(name === 'standard' ? 1.3 : 3)
      })
    }
  }

  it('draws the edge of a field at 3:1 or more, and the focus ring clearly stronger', () => {
    for (const roles of Object.values(SETS)) {
      for (const index of [0, 1]) {
        for (const ground of ['paper', 'paperRaised'] as const)
          expect(
            contrast(roles.fieldRule[index], roles[ground][index]),
          ).toBeGreaterThanOrEqual(3)
      }
    }
    // Standard: the ring is ink (light) or the marker (dark), the edge a grey.
    expect(contrast(ROLES.ink[0], ROLES.paper[0])).toBeGreaterThan(
      3 * contrast(ROLES.fieldRule[0], ROLES.paper[0]),
    )
    expect(contrast(ROLES.mark[1], ROLES.paper[1])).toBeGreaterThan(
      3 * contrast(ROLES.fieldRule[1], ROLES.paper[1]),
    )
  })

  it('rings a focused control on the tape with the marker, clearly visible', () => {
    for (const roles of Object.values(SETS))
      for (const index of [0, 1])
        for (const ground of ['tape', 'tapeRaised'] as const)
          expect(
            contrast(roles.mark[index], roles[ground][index]),
          ).toBeGreaterThanOrEqual(4.5)
  })

  it('softens the tape against the paper in light mode', () => {
    // Pure black on pure white is 21:1. The tape stays clearly the darker
    // voice, well below that glare.
    const ratio = contrast(ROLES.tape[0], ROLES.paper[0])
    expect(ratio).toBeGreaterThan(9)
    expect(ratio).toBeLessThan(13)
  })

  it('keeps the two voices apart in dark mode', () => {
    // Both grounds are dark, so the tape is the well below the page: darker
    // than the paper, and edged by a rule that stands out from both.
    expect(contrast(ROLES.paper[1], ROLES.tape[1])).toBeGreaterThan(1.2)
    expect(contrast(ROLES.tapeRule[1], ROLES.tape[1])).toBeGreaterThan(2)
    expect(contrast(ROLES.tapeRule[1], ROLES.paper[1])).toBeGreaterThan(1.6)
  })
  it("gives the browser's own chrome and the install icon the paper", () => {
    // The tab strip and a phone's address bar (theme-color in the root
    // route), the installed app's frame (the manifest), the marker and the
    // ink of the mark the icons are made from.
    const root = readFileSync(
      join(import.meta.dirname, '../../routes/__root.tsx'),
      'utf8',
    )
    const colors = [...root.matchAll(/content: '(#[0-9a-f]{6})'/g)].map(
      (m) => m[1],
    )
    expect(colors).toEqual([ROLES.paper[0], ROLES.paper[1]])
    const manifest = JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../../../public/site.webmanifest'),
        'utf8',
      ),
    ) as { theme_color: string; background_color: string }
    expect(manifest.theme_color).toBe(ROLES.paper[1])
    expect(manifest.background_color).toBe(ROLES.paper[1])
    const mark = readFileSync(
      join(
        import.meta.dirname,
        '../../../public/brand/verbatim/apiary-mark.svg',
      ),
      'utf8',
    )
    expect(mark).toContain(`fill="${ROLES.mark[0]}"`)
    expect(mark).toContain(`fill="${ROLES.ink[0]}"`)
  })
})
