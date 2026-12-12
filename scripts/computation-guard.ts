// The HARD RULE (Xore, 2026-12-11; AGENTS.md "Backend computes, the
// dashboard displays"): the backend does all computation, the BFF calls one
// backend endpoint per server function and returns the answer unchanged,
// the client only renders. This guard keeps new computation out of the data
// layer, the server, the routes, their helpers and the components: every
// sort, filter, reduce, flatMap or groupBy call there counts, and a file may
// have no more of them than its entry in scripts/computation-allowlist.json.
//
// The allowlist records the violations that existed when the rule landed
// and may only shrink: src/test/computation-guard.test.ts fails when a file
// grows past its entry or when an entry is higher than the code (lower it
// in the same change, delete it at zero), and CI runs
//
//   bun scripts/computation-guard.ts --base <git ref>
//
// on pull requests, which fails when the allowlist adds a file or raises a
// number against the base branch. The fix for a failure is a backend
// endpoint that returns the computed answer, never a bigger allowlist. A
// directory the base did not guard yet enters with the counts it has (the
// change that adds it to GUARDED_DIRS records them once).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
export const ALLOWLIST_PATH = 'scripts/computation-allowlist.json'
const ALLOWLIST_FILE = join(import.meta.dirname, 'computation-allowlist.json')

/** Where the rule is enforced, relative to src/ (the test globs these). */
export const GUARDED_DIRS = ['data', 'server', 'routes', 'lib', 'components']

/** Generated files, tests and test data are not app code. */
export const SKIP =
  /(\.test\.tsx?$|\.gen\.ts$|^data\/queries\.ts$|\/__fixtures__\/|^test\/)/

/** A call that sorts, filters or aggregates a collection. */
export const COMPUTATION =
  /\.(?:sort|toSorted|filter|reduce|reduceRight|flatMap|groupBy)\s*\(|\b(?:Object|Map)\.groupBy\s*\(/g

/** Drops block comments, whole-line comments and trailing ` // ` comments,
 * so prose about sorting never counts. */
export function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/\s.*$/gm, '')
}

export function countComputation(text: string): number {
  return (stripComments(text).match(COMPUTATION) ?? []).length
}

/** Computation calls per guarded file (files with none are left out),
 * keyed by the path relative to src/. `files` maps that path to the text. */
export function countsOf(
  files: Record<string, string>,
): Record<string, number> {
  const counts: Array<[string, number]> = []
  for (const [rel, text] of Object.entries(files)) {
    if (SKIP.test(rel)) continue
    const n = countComputation(text)
    if (n > 0) counts.push([rel, n])
  }
  return Object.fromEntries(counts.sort(([a], [b]) => a.localeCompare(b)))
}

export function readAllowlist(): Record<string, number> {
  return JSON.parse(readFileSync(ALLOWLIST_FILE, 'utf8'))
}

/** Entries that are new or higher than in `base`. Files under a directory
 * the base did not guard (`baseDirs`) are new to the guard, not growth. */
export function allowlistGrowth(
  base: Record<string, number>,
  head: Record<string, number>,
  baseDirs: readonly string[] = GUARDED_DIRS,
): string[] {
  return Object.entries(head)
    .filter(([file]) => baseDirs.some((dir) => file.startsWith(`${dir}/`)))
    .filter(([file, n]) => n > (base[file] ?? 0))
    .map(([file, n]) => `${file}: ${base[file] ?? 0} -> ${n}`)
}

/** GUARDED_DIRS as the guard script at `ref` declares it. */
function guardedDirsAt(ref: string): readonly string[] {
  try {
    const text = execFileSync(
      'git',
      ['show', `${ref}:scripts/computation-guard.ts`],
      { cwd: ROOT, encoding: 'utf8' },
    )
    const list = /GUARDED_DIRS = \[([^\]]*)\]/.exec(text)?.[1]
    if (!list) return GUARDED_DIRS
    return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1])
  } catch {
    return GUARDED_DIRS
  }
}

if (import.meta.main) {
  const at = process.argv.indexOf('--base')
  if (at < 0 || !process.argv[at + 1]) {
    console.error('usage: bun scripts/computation-guard.ts --base <git ref>')
    process.exit(2)
  }
  const ref = process.argv[at + 1]
  let base: Record<string, number> = {}
  try {
    base = JSON.parse(
      execFileSync('git', ['show', `${ref}:${ALLOWLIST_PATH}`], {
        cwd: ROOT,
        encoding: 'utf8',
      }),
    )
  } catch {
    // The base predates the guard: this change introduces the allowlist.
    console.log(`${ALLOWLIST_PATH} not on ${ref}: first allowlist, accepted`)
    process.exit(0)
  }
  const grown = allowlistGrowth(base, readAllowlist(), guardedDirsAt(ref))
  if (grown.length > 0) {
    console.error(
      `::error::${ALLOWLIST_PATH} may only shrink (AGENTS.md, backend computes): move the computation to a backend endpoint instead`,
    )
    for (const line of grown) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log(`${ALLOWLIST_PATH}: no growth against ${ref}`)
}
