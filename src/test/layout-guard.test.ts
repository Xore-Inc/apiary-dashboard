// The layout guard (DESIGN.md; scripts/layout-guard.ts, dash#690): no
// component or route gains raw layout, inline styles or controls beside
// Astryx's, and the allowlist matches the code exactly, so every removal
// lowers it.
import { describe, expect, it } from 'vitest'
import agents from '../../AGENTS.md?raw'
import astryx from '../../node_modules/@astryxdesign/core/package.json'
import {
  countLayout,
  INTEGRATIONS,
  layoutCounts,
  readLayoutAllowlist,
} from '../../scripts/layout-guard'

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(['../routes/**/*.tsx', '../components/**/*.tsx'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).map(([path, text]) => [path.replace(/^\.\.\//, ''), text]),
)

describe('layout guard (Astryx lays out the app)', () => {
  it('counts new raw layout, inline styles and second controls', () => {
    expect(
      countLayout(
        `const a = <div style={{ display: 'flex', gap: 13 }}><span>x</span></div>`,
      ),
    ).toBe(3)
    expect(countLayout(`const a = <button onClick={go}>Go</button>`)).toBe(1)
    expect(countLayout(`const a = <VStack className="p-[13px]" />`)).toBe(1)
    expect(
      countLayout(`const a = <Text style={{ color: 'red' }}>x</Text>`),
    ).toBe(1)
  })

  it('leaves Astryx, tokens, comments and strings alone', () => {
    expect(
      countLayout(
        `// <div style={{}}>\nconst s = '<div>'\nconst a = <VStack gap={3} className="min-w-0 rounded-lg"><Text>x</Text></VStack>`,
      ),
    ).toBe(0)
  })

  it('leaves a named integration alone, and only that file', () => {
    const host = `const a = <div ref={box} style={{ height }} />`
    expect(
      layoutCounts({
        'components/EChart.tsx': host,
        'components/Other.tsx': host,
      }),
    ).toEqual({ 'components/Other.tsx': 2 })
    for (const file of Object.keys(INTEGRATIONS))
      expect(files[file], file).toBeTruthy()
  })

  it('matches scripts/layout-allowlist.json exactly', () => {
    // More than the entry: use an Astryx component or a token-backed prop.
    // Less: lower the entry in the same change, delete it at zero.
    expect(layoutCounts(files)).toEqual(readLayoutAllowlist())
  })

  it('has the guidance of the installed Astryx', () => {
    // After an Astryx update: bunx astryx init --features agents
    // --agent-docs-path AGENTS.md
    expect(agents).toContain(`Astryx v${astryx.version} `)
  })
})
