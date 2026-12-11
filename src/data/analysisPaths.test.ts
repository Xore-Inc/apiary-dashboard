// The analysis paths: every source's runs mapped into one shape, merged so a
// workbench run and its result index document are one run, and filtered by path
// and status. Sample rows mirror the live documents (sandbox-analysis-v1,
// cape-analysis-v1, ghidra-analysis-v1, dashboard-workbench-runs-v1).
import { describe, expect, it } from 'vitest'
import type {
  AnalysisResult,
  CapeRun,
  GhidraAnalysis,
  GpuJob,
  RevDeckRun,
  SandboxRun,
  WorkbenchRun,
} from './types'
import {
  ANALYSIS_PATHS,
  filterRuns,
  gpuJobName,
  gpuJobNoPage,
  gpuJobResult,
  isKnownGpuJobType,
  gpuJobResultHref,
  isAnalysisPath,
  mergeRuns,
  pathLabel,
  runsFromCape,
  runsFromGhidra,
  runsFromGpu,
  runsFromRevDeck,
  runsFromSandbox,
  runsFromWorkbench,
  runsFromYara,
  sandboxPath,
  statusMatches,
} from './analysisPaths'

const SHA = 'a'.repeat(64)
const JOB = 'linux-20990101T000000Z-aaaaaaaaaaaa'

describe('the path list', () => {
  it('names every path the payload page must show, with the backend id where there is one', () => {
    expect(ANALYSIS_PATHS.map((p) => p.id)).toEqual([
      'deterministic',
      'yara',
      'statictools',
      'ghidra',
      'revdeck',
      'linux-sandbox',
      'cape',
      'windows-sandbox',
      'windows-ghosts',
      'llm',
      'github',
    ])
    expect(isAnalysisPath('windows-ghosts')).toBe(true)
    expect(isAnalysisPath('vault-rag')).toBe(false)
    expect(pathLabel('revdeck')).toBe('Rev·Deck')
  })
  it('tells linux from windows sandbox by the platform the run recorded', () => {
    expect(sandboxPath('Linux')).toBe('linux-sandbox')
    expect(sandboxPath('Windows 10 x64')).toBe('windows-sandbox')
  })
})

describe('mapping each source', () => {
  it('maps a sandbox job from its own document, with the run_status word and its result', () => {
    const run = {
      job: JOB,
      hash: SHA,
      at: '2026-11-29T09:19:00Z',
      platform: 'Linux',
      verdict: 'benign',
      risk: 46,
      diagnostics: { run_status: 'completed' },
    } as unknown as SandboxRun
    expect(runsFromSandbox([run])).toEqual([
      {
        id: `sandbox:${JOB}`,
        path: 'linux-sandbox',
        hash: SHA,
        at: '2026-11-29T09:19:00Z',
        status: 'completed',
        summary: 'benign · risk 46',
        resultHref: `/sandbox/${JOB}`,
      },
    ])
  })
  it('maps a CAPE run by its own status, and says when it was never submitted', () => {
    const done = {
      sha: SHA,
      at: 't',
      status: 'completed',
      malscore: 9,
      taskId: 8812,
    } as unknown as CapeRun
    const never = {
      sha: SHA,
      at: 't',
      status: 'failed',
      malscore: 0,
      taskId: null,
    } as unknown as CapeRun
    expect(
      runsFromCape([done, never]).map((r) => [
        r.status,
        r.summary,
        r.resultHref,
      ]),
    ).toEqual([
      ['completed', 'malscore 9', `/cape/${SHA}`],
      ['failed', 'not submitted to CAPE', `/cape/${SHA}`],
    ])
  })
  it('maps a Ghidra document to the Ghidra path and its static tools to statictools', () => {
    const doc = {
      hash: SHA,
      at: 't',
      functionsTotal: 120,
      run: { exitStatus: 'ok' },
    } as unknown as GhidraAnalysis
    const rows = runsFromGhidra([doc])
    expect(rows.map((r) => [r.path, r.status])).toEqual([
      ['ghidra', 'completed'],
      ['statictools', 'completed'],
    ])
    expect(rows.every((r) => r.resultHref === `/ghidra/${SHA}`)).toBe(true)
  })
  it('maps a RevDeck run and a YARA result', () => {
    expect(
      runsFromRevDeck([
        {
          sha: SHA,
          at: 't',
          status: 'partial',
          verdict: 'v',
        } as unknown as RevDeckRun,
      ])[0],
    ).toMatchObject({
      path: 'revdeck',
      status: 'partial',
      resultHref: `/revdeck/${SHA}`,
    })
    expect(
      runsFromYara([
        {
          id: 'y1',
          hash: SHA,
          at: 't',
          summary: 'rule hit',
        } as unknown as AnalysisResult,
      ])[0],
    ).toMatchObject({
      path: 'yara',
      status: 'completed',
      resultHref: `/payloads/${SHA}/indicators`,
    })
  })
  it('keeps only the workbench children that name a path', () => {
    const run = {
      id: 'run_1',
      hash: SHA,
      children: [
        {
          analyzerWire: 'windows-ghosts',
          state: 'unavailable',
          updatedAt: 't',
          summary: '',
          reason: 'GHOSTS spool is not configured',
        },
        { analyzerWire: undefined, state: 'completed', updatedAt: 't' },
      ],
    } as unknown as WorkbenchRun
    const rows = runsFromWorkbench([run])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      path: 'windows-ghosts',
      summary: 'GHOSTS spool is not configured',
    })
  })
  it('maps a finished ghidra-triage GPU job to the LLM path, linked to the Ghidra tab; other job types have no path here', () => {
    const job = {
      jobId: 'gj-1',
      jobType: 'ghidra-triage',
      ref: SHA,
      model: 'qwen3:14b',
      status: 'completed',
      attempts: 1,
      requestedAt: '2026-11-29T22:10:00Z',
      finishedAt: '2026-11-29T22:56:40Z',
    } as unknown as GpuJob
    const vault = {
      ...job,
      jobId: 'gj-2',
      jobType: 'vault-rag',
      ref: 'vault-rag',
    } as unknown as GpuJob
    expect(runsFromGpu([job, vault])).toEqual([
      {
        id: 'gpu:gj-1',
        path: 'llm',
        hash: SHA,
        at: '2026-11-29T22:56:40Z',
        status: 'completed',
        summary: 'ghidra-triage · 1 attempt',
        model: 'qwen3:14b',
        resultHref: `/payloads/${SHA}/ghidra`,
      },
    ])
  })
})

describe('Rev·Deck GPU jobs (APIARY#4078)', () => {
  const base = {
    jobType: 'revdeck',
    ref: SHA,
    model: 'qwen3:14b',
    attempts: 0,
    requestedAt: '2026-11-30T22:10:00Z',
  }
  it('lists a waiting or running Rev·Deck job as a run of the Rev·Deck path, and a finished one not at all (its result document is the run)', () => {
    const queued = {
      ...base,
      jobId: 'gj-3',
      status: 'queued',
    } as unknown as GpuJob
    const done = {
      ...base,
      jobId: 'gj-4',
      status: 'completed',
      finishedAt: '2026-11-30T22:30:00Z',
    } as unknown as GpuJob
    expect(runsFromGpu([queued, done])).toEqual([
      {
        id: 'gpu:gj-3',
        path: 'revdeck',
        hash: SHA,
        at: '2026-11-30T22:10:00Z',
        status: 'queued',
        summary: 'revdeck · 0 attempts',
        model: 'qwen3:14b',
      },
    ])
  })
})

describe('gpuJobResultHref', () => {
  it('has a result only for a completed triage job', () => {
    expect(
      gpuJobResultHref({
        jobType: 'ghidra-triage',
        ref: SHA,
        status: 'completed',
      }),
    ).toBe(`/payloads/${SHA}/ghidra`)
    for (const status of ['queued', 'running', 'failed', 'aborted'] as const)
      expect(
        gpuJobResultHref({ jobType: 'ghidra-triage', ref: SHA, status }),
      ).toBeUndefined()
    expect(
      gpuJobResultHref({
        jobType: 'vault-rag',
        ref: 'vault-rag',
        status: 'completed',
      }),
    ).toBeUndefined()
    expect(
      gpuJobResultHref({ jobType: 'revdeck', ref: SHA, status: 'completed' }),
    ).toBe(`/payloads/${SHA}/revdeck`)
    expect(
      gpuJobResultHref({ jobType: 'revdeck', ref: SHA, status: 'queued' }),
    ).toBeUndefined()
    // The run report's LLM jobs (APIARY#4146): a CAPE sha opens the CAPE report, a Linux job id the sandbox report.
    expect(
      gpuJobResultHref({
        jobType: 'sandbox-report-summary',
        ref: SHA,
        status: 'completed',
      }),
    ).toBe(`/reports/cape/${SHA}`)
    expect(
      gpuJobResultHref({
        jobType: 'sandbox-report-sigma',
        ref: 'linux-20261130T193741Z-12013662c71d',
        status: 'completed',
      }),
    ).toBe('/reports/sandbox/linux-20261130T193741Z-12013662c71d')
    expect(
      gpuJobResult({ jobType: 'revdeck', ref: SHA, status: 'completed' })
        ?.label,
    ).toBe('RevDeck result')
  })
})

describe('GPU job types', () => {
  it('names every type the queue carries and says why the ones without a page have none', () => {
    for (const type of [
      'ghidra-triage',
      'revdeck',
      'sandbox-report-summary',
      'sandbox-report-sigma',
      'vault-rag',
      'llm-bench',
    ])
      expect(isKnownGpuJobType(type)).toBe(true)
    expect(gpuJobName('llm-bench')).toBe('LLM benchmark')
    expect(gpuJobName('ghidra-triage')).toBe('Ghidra triage')
    // A benchmark lease (APIARY#4245) has no page; its ref is not a payload.
    expect(
      gpuJobResultHref({
        jobType: 'llm-bench',
        ref: 'llm-bench:20261201T181355Z',
        status: 'completed',
      }),
    ).toBeUndefined()
    expect(gpuJobNoPage('llm-bench')).toMatch(/benchmark/i)
    expect(gpuJobNoPage('vault-rag')).toBe('The answer is on the job itself')
  })

  it('shows an unknown type by its raw name and says it has no page', () => {
    expect(isKnownGpuJobType('something-new')).toBe(false)
    expect(gpuJobName('something-new')).toBe('something-new')
    expect(gpuJobNoPage('something-new')).toBe('No page for this job type')
    expect(
      gpuJobResultHref({
        jobType: 'something-new',
        ref: SHA,
        status: 'completed',
      }),
    ).toBeUndefined()
  })
})

describe('mergeRuns', () => {
  it('counts a workbench run and the index document for the same result once, keeping the workbench one', () => {
    const wb = {
      id: 'workbench:r1:cape',
      path: 'cape' as const,
      hash: SHA,
      at: '2026-11-30T09:29:00Z',
      status: 'completed' as const,
      summary: 'from the workbench',
      resultHref: `/cape/${SHA}`,
    }
    const index = {
      id: `cape:${SHA}:t`,
      path: 'cape' as const,
      hash: SHA,
      at: '2026-11-30T09:29:00Z',
      status: 'completed' as const,
      summary: 'from the index',
      resultHref: `/cape/${SHA}`,
    }
    expect(mergeRuns([wb], [index])).toEqual([wb])
  })
  it('keeps every workbench run of one payload, even when they share a result page', () => {
    // Deterministic runs of one payload all link to the payload's static page: each run is still a row.
    const first = {
      id: 'workbench:r1:deterministic',
      path: 'deterministic' as const,
      hash: SHA,
      at: '2026-11-29T00:24:00Z',
      status: 'completed' as const,
      summary: 'first',
      resultHref: `/payloads/${SHA}/static`,
    }
    const second = {
      id: 'workbench:r2:deterministic',
      path: 'deterministic' as const,
      hash: SHA,
      at: '2026-11-30T00:09:00Z',
      status: 'completed' as const,
      summary: 'second',
      resultHref: `/payloads/${SHA}/static`,
    }
    expect(mergeRuns([first, second]).map((r) => r.id)).toEqual([
      'workbench:r2:deterministic',
      'workbench:r1:deterministic',
    ])
  })
  it('keeps a run with no result link on its own id, and sorts newest first', () => {
    const a = {
      id: 'a',
      path: 'cape' as const,
      hash: SHA,
      at: '2026-11-30T01:00:00Z',
      status: 'failed' as const,
      summary: '',
    }
    const b = {
      id: 'b',
      path: 'cape' as const,
      hash: SHA,
      at: '2026-11-30T02:00:00Z',
      status: 'failed' as const,
      summary: '',
    }
    expect(mergeRuns([a], [b]).map((r) => r.id)).toEqual(['b', 'a'])
  })
})

describe('filterRuns', () => {
  const runs = [
    {
      id: '1',
      path: 'cape' as const,
      hash: SHA,
      at: 't',
      status: 'completed' as const,
      summary: '',
    },
    {
      id: '2',
      path: 'linux-sandbox' as const,
      hash: SHA,
      at: 't',
      status: 'failed' as const,
      summary: '',
    },
    {
      id: '3',
      path: 'cape' as const,
      hash: 'b'.repeat(64),
      at: 't',
      status: 'unknown (recovered)' as const,
      summary: '',
    },
  ]
  it('filters by path and by status, and an unknown filter takes every unknown word', () => {
    expect(filterRuns(runs, { path: 'cape' }).map((r) => r.id)).toEqual([
      '1',
      '3',
    ])
    expect(filterRuns(runs, { status: 'failed' }).map((r) => r.id)).toEqual([
      '2',
    ])
    expect(filterRuns(runs, { status: 'unknown' }).map((r) => r.id)).toEqual([
      '3',
    ])
    expect(
      filterRuns(runs, { hash: SHA, path: 'all' }).map((r) => r.id),
    ).toEqual(['1', '2'])
  })
  it('never matches a state against a different word', () => {
    expect(statusMatches('queued', 'completed')).toBe(false)
    expect(statusMatches('completed', 'all')).toBe(true)
  })
})
