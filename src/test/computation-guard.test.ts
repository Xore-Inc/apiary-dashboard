// The HARD RULE guard (AGENTS.md "Backend computes, the dashboard
// displays"; scripts/computation-guard.ts): no guarded file may gain a
// sort/filter/reduce/flatMap/groupBy call, and the allowlist of the
// violations that existed when the rule landed matches the code exactly,
// so every removal lowers it.
import { describe, expect, it } from 'vitest'
import {
  allowlistGrowth,
  countComputation,
  countsOf,
  GUARDED_DIRS,
  readAllowlist,
} from '../../scripts/computation-guard'

// Every TypeScript file under the guarded directories, as text, keyed by
// its path relative to src/ (Vite resolves the glob at build time).
const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(
      [
        '../data/**/*.{ts,tsx}',
        '../server/**/*.{ts,tsx}',
        '../routes/**/*.{ts,tsx}',
        '../lib/**/*.{ts,tsx}',
        '../components/**/*.{ts,tsx}',
      ],
      { query: '?raw', import: 'default', eager: true },
    ),
  ).map(([path, text]) => [path.replace(/^\.\.\//, ''), text]),
)

describe('computation guard (backend computes, dashboard displays)', () => {
  const counts = countsOf(files)
  const allowed = readAllowlist()

  it('reads every guarded directory', () => {
    for (const dir of GUARDED_DIRS) {
      expect(Object.keys(files).some((f) => f.startsWith(`${dir}/`))).toBe(true)
    }
  })

  it('counts calls, not comments', () => {
    expect(countComputation('rows.filter((r) => r.ok).sort(byTime)')).toBe(2)
    expect(
      countComputation('// rows.sort()\n/* a.reduce(f) */\nx // b.filter(f)'),
    ).toBe(0)
    expect(countComputation('Object.groupBy(rows, key)')).toBe(1)
  })

  it('reports a grown or new allowlist entry', () => {
    expect(allowlistGrowth({ 'data/a.ts': 2 }, { 'data/a.ts': 1 })).toEqual([])
    expect(
      allowlistGrowth({ 'data/a.ts': 2 }, { 'data/a.ts': 3, 'lib/b.ts': 1 }),
    ).toEqual(['data/a.ts: 2 -> 3', 'lib/b.ts: 0 -> 1'])
  })

  it('takes a newly guarded directory with the counts it has, once', () => {
    // The change that starts guarding components/ records their counts; the
    // base did not guard them, so that is not growth. The next change is
    // held to them.
    const head = { 'data/a.ts': 1, 'components/Table.tsx': 4 }
    expect(allowlistGrowth({ 'data/a.ts': 1 }, head, ['data'])).toEqual([])
    expect(
      allowlistGrowth({ 'data/a.ts': 1, 'components/Table.tsx': 3 }, head, [
        'data',
        'components',
      ]),
    ).toEqual(['components/Table.tsx: 3 -> 4'])
  })

  it('no file has more computation than the allowlist records', () => {
    const grown = Object.entries(counts)
      .filter(([file, n]) => n > (allowed[file] ?? 0))
      .map(
        ([file, n]) =>
          `${file}: ${n} calls, allowlist ${allowed[file] ?? 0}: move the computation to a backend endpoint`,
      )
    expect(grown).toEqual([])
  })

  it('the allowlist matches the code exactly, so it only shrinks', () => {
    const stale = Object.entries(allowed)
      .filter(([file, n]) => (counts[file] ?? 0) !== n)
      .map(
        ([file, n]) =>
          `${file}: allowlist ${n}, code ${counts[file] ?? 0}: lower the entry`,
      )
    expect(stale).toEqual([])
  })
})
