// PR 9 of #578: each server function makes at most one backend request
// (AGENTS.md, the backend composes the answer). src/test/request-count.test.ts
// runs every live query once against a stub backend that answers `{}`, counts
// the requests it makes, and holds the counts to
// scripts/request-count-allowlist.json: a query not listed may make at most
// one request, a listed one exactly its entry. The allowlist records the
// fan-outs that existed when the check landed and may only shrink:
//
//   bun scripts/request-count-guard.ts --base <git ref>
//
// on pull requests fails when the allowlist adds a query or raises a count
// against the base branch. The fix for a failure is a composed backend
// endpoint, never a bigger allowlist.
//
// A `{}` answer stops some adapters early, so a count is what the stubbed
// path reaches: a lower bound for a fan-out, exact for a single read.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
export const ALLOWLIST_PATH = 'scripts/request-count-allowlist.json'

export function readAllowlist(): Record<string, number> {
  return JSON.parse(readFileSync(join(ROOT, ALLOWLIST_PATH), 'utf8'))
}

/** Entries that are new or higher than in `base`. */
export function allowlistGrowth(
  base: Record<string, number>,
  head: Record<string, number>,
): string[] {
  return Object.entries(head)
    .filter(([name, n]) => n > (base[name] ?? 1))
    .map(([name, n]) => `${name}: ${base[name] ?? 1} -> ${n}`)
}

/** What the allowlist must say for measured counts: the queries above one
 * request, at their count. */
export function expectedAllowlist(
  counts: Record<string, number>,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(counts)
      .filter(([, n]) => n > 1)
      .sort(([a], [b]) => a.localeCompare(b)),
  )
}

if (import.meta.main) {
  const at = process.argv.indexOf('--base')
  if (at < 0 || !process.argv[at + 1]) {
    console.error('usage: bun scripts/request-count-guard.ts --base <git ref>')
    process.exit(2)
  }
  const ref = process.argv[at + 1]
  let base: Record<string, number>
  try {
    base = JSON.parse(
      execFileSync('git', ['show', `${ref}:${ALLOWLIST_PATH}`], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )
  } catch {
    console.log(`${ALLOWLIST_PATH} not on ${ref}: first allowlist, accepted`)
    process.exit(0)
  }
  const grown = allowlistGrowth(base, readAllowlist())
  if (grown.length > 0) {
    console.error(
      `::error::${ALLOWLIST_PATH} may only shrink (AGENTS.md: one backend read per server function): compose the answer in a backend endpoint instead`,
    )
    for (const line of grown) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log(`${ALLOWLIST_PATH}: no growth against ${ref}`)
}
