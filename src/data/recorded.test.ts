// The wire types against answers the backend really gives (#810). The backend
// records them from its own response code with made-up data and fails its
// tests when they are stale; `bun run contract:sync` pins them beside
// openapi.json. What is checked is checked by `tsc --noEmit`
// (src/test/answers.ts). Another answer is one entry in `checked`: without it
// this file does not compile. How the rest works: docs/backend-answers.md.
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderIndex, recordedDir } from '../../scripts/recorded-answers'
import { current, previous } from '../../contracts/backend/recorded'
import type { AnswerName } from '../../contracts/backend/recorded'
import { answers } from '#/test/answers'
import type {
  GhidraRunDetailWire,
  WorkbenchRunListWire,
} from './contracts/evidence'
import type { GpuQueuePage } from './types'

export const checked: Record<AnswerName, true> = {
  'gpu-queue-page': answers<GpuQueuePage>()(
    current['gpu-queue-page'],
    previous['gpu-queue-page'],
  ),
  // `ghidra` is the worker's stored record, typed as the part the page reads.
  'ghidra-run': answers<
    GhidraRunDetailWire,
    | 'ghidra'
    | 'floss_region.text'
    | 'floss_region.code_block'
    | 'floss_region.tables'
    | 'floss_region.pager'
    | 'floss_region.facts[].code'
  >()(current['ghidra-run'], previous['ghidra-run']),
  // A queued, finished or failed run of two sandboxes has no analyzer result,
  // share link, URL target, comparison or attempt log.
  'workbench-run-list': answers<
    WorkbenchRunListWire,
    | 'runs[].shares'
    | 'runs[].url'
    | 'runs[].comparison'
    | 'runs[].attempt_log'
    | 'runs[].children[].result'
  >()(current['workbench-run-list'], previous['workbench-run-list']),
}

// The check itself, held to what it is for: each line below must stay an error.
const queue = current['gpu-queue-page'][1]
const none = [] as const
const page = answers<GpuQueuePage>()
const { range_text: renamed, ...without } = queue

export const provenRed = () => {
  // A field the backend renamed.
  // @ts-expect-error `range_text` is gone
  page([{ ...without, range: renamed }], none)
  // A value the type does not allow.
  // @ts-expect-error `rows` is not null
  page([{ ...queue, rows: null }], none)
  // The same in the answers of the pin before.
  // @ts-expect-error `range_text` is gone from the previous answers
  page([queue], [without])
  // A field the type calls optional that no answer carries, as #932's nested
  // strings were.
  answers<{ floss?: { strings?: string[] } }>()(
    // @ts-expect-error no recording carries `floss.strings`
    [{ floss: { decoded_strings: ['a'] } }] as const,
    none,
  )
}

// A field the backend adds is no fault.
export const passes = () =>
  page([{ ...queue, added_later: true }, ...current['gpu-queue-page']], none)

describe('the backend recorded answers', () => {
  it('are imported by an index that matches the files', () => {
    expect(readFileSync(join(recordedDir, 'index.ts'), 'utf8')).toBe(
      renderIndex(),
    )
  })
})
