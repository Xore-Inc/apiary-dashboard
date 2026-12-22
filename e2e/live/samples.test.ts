// The sample picks the live runner makes from the results page's run list.
import { describe, expect, it } from 'vitest'
import {
  hourAround,
  isRunnable,
  pickElf,
  pickInterceptionRuns,
  pickRuns,
} from './samples'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)
const C = 'c'.repeat(64)
const NOW = Date.parse('2026-12-01T18:00:00Z')
const run = (
  path: string,
  hash: string,
  at: string,
  status = 'completed',
  resultHref?: string,
) => ({ path, hash, at, status, ...(resultHref ? { resultHref } : {}) })

describe('pickRuns', () => {
  const runs = [
    run(
      'linux-sandbox',
      A,
      '2026-12-01T10:03:10Z',
      'completed',
      '/sandbox/linux-20261201T100100Z-aaaa',
    ),
    run(
      'linux-sandbox',
      A,
      '2026-12-01T10:03:29Z',
      'completed',
      `/payloads/${A}/sandbox`,
    ),
    run('ghidra', A, '2026-11-30T23:10:07Z'),
    run('cape', B, '2026-12-01T15:21:38Z'),
    run('ghidra', B, '2026-11-29T07:13:17Z'),
    run('cape', C, '2026-12-01T16:00:00Z'),
    run('ghidra', C, '2026-12-01T12:00:00Z', 'failed'),
  ]

  it('picks the Linux sample with its sandbox job, and the PE with Ghidra and CAPE', () => {
    expect(pickRuns(runs, NOW)).toMatchObject({
      ANALYSIS_LINUX_SHA256: A,
      ANALYSIS_SANDBOX_JOB: 'linux-20261201T100100Z-aaaa',
      ANALYSIS_DLL_SHA256: B,
      CALL_GRAPH_SAMPLE: A,
    })
  })

  it('takes as the old run a payload whose Ghidra runs are all older than 36 hours', () => {
    expect(pickRuns(runs, NOW).OLD_RUN_HASH).toBe(B)
    expect(
      pickRuns([...runs, run('ghidra', B, '2026-12-01T09:00:00Z')], NOW)
        .OLD_RUN_HASH,
    ).toBeUndefined()
  })

  it('picks nothing it cannot back with a completed run', () => {
    expect(
      pickRuns(
        [
          run('cape', C, '2026-12-01T16:00:00Z'),
          run('ghidra', C, '2026-12-01T12:00:00Z', 'failed'),
        ],
        NOW,
      ),
    ).toEqual({})
  })
})

describe('pickElf', () => {
  it('takes the first candidate that is not ruled out', () => {
    expect(pickElf([A, B, C], new Set())).toBe(A)
    expect(pickElf([A, B, C], new Set([A]))).toBe(B)
    expect(pickElf([A, B, C], new Set([A, B]))).toBe(C)
  })

  it('takes nothing when every candidate is ruled out or none is a hash', () => {
    expect(pickElf([A, B], new Set([A, B]))).toBeUndefined()
    expect(pickElf([undefined, 'nope'], new Set())).toBeUndefined()
    expect(pickElf([], new Set())).toBeUndefined()
  })
})

describe('isRunnable', () => {
  const linux = (applicable: boolean) => [
    { wireId: 'deterministic', applicable: true },
    { wireId: 'linux-sandbox', applicable },
  ]
  it('needs the Linux sandbox offered', () => {
    expect(isRunnable({ analyzers: linux(true) })).toBe(true)
    expect(isRunnable({ analyzers: linux(false) })).toBe(false)
  })
  it('refuses a truncated file, and one that is no longer stored', () => {
    expect(
      isRunnable({
        classification: { truncated: true },
        analyzers: linux(true),
      }),
    ).toBe(false)
    expect(isRunnable(null)).toBe(false)
  })
})

describe('hourAround', () => {
  it('is the custom span of the capture hour', () => {
    expect(hourAround('2026-10-18T18:36:12.5Z')).toBe(
      '2026-10-18T18:00Z..2026-10-18T19:00Z',
    )
  })
})

describe('pickInterceptionRuns', () => {
  const child = (
    analyzerWire: string,
    tlsIntercept: boolean,
    state = 'completed',
  ) => ({
    analyzerWire,
    state,
    runOptions: { networkMode: 'guarded', tlsIntercept },
  })
  it('takes a CAPE run and a Linux run made with TLS interception, the Linux one by its sandbox job', () => {
    const results = {
      runs: [
        {
          hash: A,
          createdAt: '2026-12-01T10:00:00Z',
          children: [child('linux-sandbox', false)],
        },
        {
          hash: B,
          createdAt: '2026-12-01T11:00:00Z',
          children: [child('cape', true)],
        },
        {
          hash: C,
          createdAt: '2026-12-01T12:00:00Z',
          children: [child('linux-sandbox', true)],
        },
      ],
      analysisRuns: [
        {
          path: 'linux-sandbox',
          hash: C,
          at: '2026-12-01T11:59:00Z',
          status: 'completed',
          resultHref: '/sandbox/linux-before-the-run',
        },
        {
          path: 'linux-sandbox',
          hash: C,
          at: '2026-12-01T12:03:00Z',
          status: 'completed',
          resultHref: '/sandbox/linux-20261201T120000Z-cccc',
        },
      ],
    }
    expect(pickInterceptionRuns(results)).toEqual({
      REPORT_MITM_CAPE_SHA: B,
      REPORT_MITM_LINUX_JOB: 'linux-20261201T120000Z-cccc',
    })
  })

  it('never takes a sandbox job that finished before the run was queued', () => {
    const results = {
      runs: [
        {
          hash: C,
          createdAt: '2026-12-01T12:00:00Z',
          children: [child('linux-sandbox', true)],
        },
      ],
      analysisRuns: [
        {
          path: 'linux-sandbox',
          hash: C,
          at: '2026-11-29T09:16:00Z',
          status: 'completed',
          resultHref: '/sandbox/linux-20261129T091556Z-cccc',
        },
      ],
    }
    expect(pickInterceptionRuns(results)).toEqual({})
  })

  it('picks nothing when no run intercepted TLS', () => {
    expect(
      pickInterceptionRuns({
        runs: [
          {
            hash: A,
            createdAt: '2026-12-01T10:00:00Z',
            children: [child('cape', false)],
          },
        ],
      }),
    ).toEqual({})
  })
})
