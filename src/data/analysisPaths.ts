// Every analysis path a payload can take, and the runs of each, from every
// source the dashboard reads: the operator's workbench runs (the run record and
// each analyzer's child), the GPU queue (Ghidra triage, the LLM path), and the
// result indices themselves (sandbox-analysis-v1, cape-analysis-v1,
// ghidra-analysis-v1, revdeck-analysis-v1, yara-analysis-v1).
//
// Why the indices too: a direct run (a sandbox or CAPE job started outside the
// workbench) writes its result document but no workbench run document. Reading
// the indices is what makes those runs show, and what keeps future direct runs
// visible without anyone creating a run record for them. Where a workbench child
// and an index document point at the same result, they are one run (mergeRuns).
//
// Pure: no React, no wire types. The adapters' page types go in; AnalysisRun out.

import type { AnalysisResult, AnalysisRun, AnalyzerTab, CapeRun, GhidraAnalysis, GithubAnalysis, GpuJob, RevDeckRun, SandboxRun, WorkbenchRun } from './types'
import type { RunState } from './runState'
import { runState } from './runState'

/** The paths in the order a payload reads them. `id` is the backend's analyzer
 * id where the backend has one (so the readiness catalog's `wireId` matches). */
export const ANALYSIS_PATHS = [
  { id: 'deterministic', label: 'Deterministic and static', catalog: 'deterministic' },
  { id: 'yara', label: 'YARA', catalog: undefined },
  { id: 'statictools', label: 'Static tools (capa, FLOSS, LIEF)', catalog: 'ghidra' },
  { id: 'ghidra', label: 'Ghidra', catalog: 'ghidra' },
  { id: 'revdeck', label: 'Rev·Deck', catalog: 'revdeck' },
  { id: 'linux-sandbox', label: 'Linux sandbox', catalog: 'linux-sandbox' },
  { id: 'cape', label: 'CAPE', catalog: 'cape' },
  { id: 'windows-sandbox', label: 'Windows sandbox', catalog: 'windows-sandbox' },
  { id: 'windows-ghosts', label: 'GHOSTS', catalog: 'windows-ghosts' },
  { id: 'llm', label: 'LLM (Ghidra triage)', catalog: undefined },
  { id: 'github', label: 'GitHub analysis', catalog: undefined },
] as const

export type AnalysisPath = (typeof ANALYSIS_PATHS)[number]['id']

export const pathLabel = (path: AnalysisPath): string => ANALYSIS_PATHS.find((p) => p.id === path)?.label ?? path

export const isAnalysisPath = (value: string | undefined): value is AnalysisPath => ANALYSIS_PATHS.some((p) => p.id === value)

/** The backend's sandbox platform word decides which sandbox a run was. */
export const sandboxPath = (platform: string): AnalysisPath => (platform.toLowerCase().includes('windows') ? 'windows-sandbox' : 'linux-sandbox')

/** Where a finished job of each type the drainer runs (gpu-queue-drain.py) leaves its result, and what the
 * link says. A job type with no entry has no page (a vault-rag answer lives on the queue document itself). */
const GPU_JOB_RESULTS: Record<string, { label: string; href: (ref: string) => string }> = {
  // gpu-queue-drain.py patches the triage into the payload's Ghidra result.
  'ghidra-triage': { label: 'Triage result', href: (ref) => `/payloads/${ref}/ghidra` },
  // Rev·Deck's answer, embedded in the Ghidra result or standalone, is the payload's RevDeck tab (APIARY#4078).
  revdeck: { label: 'RevDeck result', href: (ref) => `/payloads/${ref}/revdeck` },
  // The run report's local-LLM summary and Sigma rules (APIARY#4146): the ref is a CAPE sha or a Linux run's job id.
  'sandbox-report-summary': { label: 'Run report', href: (ref) => (/^[0-9a-f]{64}$/.test(ref) ? `/reports/cape/${ref}` : `/reports/sandbox/${ref}`) },
  'sandbox-report-sigma': { label: 'Run report', href: (ref) => (/^[0-9a-f]{64}$/.test(ref) ? `/reports/cape/${ref}` : `/reports/sandbox/${ref}`) },
}

/** A finished GPU job's result page and link text, or undefined while it has none (not finished, or no page for its type). */
export function gpuJobResult(job: Pick<GpuJob, 'jobType' | 'ref' | 'status'>): { href: string; label: string } | undefined {
  const result = job.status === 'completed' ? GPU_JOB_RESULTS[job.jobType] : undefined
  return result ? { href: result.href(job.ref), label: result.label } : undefined
}

export const gpuJobResultHref = (job: Pick<GpuJob, 'jobType' | 'ref' | 'status'>): string | undefined => gpuJobResult(job)?.href

export const runsFromWorkbench = (runs: WorkbenchRun[]): AnalysisRun[] =>
  runs.flatMap((run) =>
    run.children.flatMap((child): AnalysisRun[] => {
      if (!isAnalysisPath(child.analyzerWire)) return []
      return [{ id: `workbench:${run.id}:${child.analyzerWire}`, path: child.analyzerWire, hash: run.hash, startedBy: run.owner, at: child.updatedAt, status: child.state, summary: child.summary || child.reason || '', ...(child.resultHref ? { resultHref: child.resultHref } : {}) }]
    }),
  )

export const runsFromSandbox = (runs: SandboxRun[]): AnalysisRun[] =>
  runs.map((run) => ({
    id: `sandbox:${run.job}`,
    path: sandboxPath(run.platform),
    hash: run.hash,
    at: run.at,
    status: runState(run.diagnostics.run_status),
    summary: `${run.verdict} · risk ${run.risk}`,
    resultHref: `/sandbox/${run.job}`,
  }))

export const runsFromCape = (runs: CapeRun[]): AnalysisRun[] =>
  runs.map((run) => ({
    id: `cape:${run.sha}:${run.at}`,
    path: 'cape',
    hash: run.sha,
    at: run.at,
    status: run.status,
    summary: run.taskId === null ? 'not submitted to CAPE' : `malscore ${run.malscore}`,
    resultHref: `/cape/${run.sha}`,
  }))

/** A Ghidra document is a Ghidra run, and the static tools it ran (FLOSS, LIEF,
 * fuzzy hashes) are a second path on the same document. */
export const runsFromGhidra = (runs: GhidraAnalysis[]): AnalysisRun[] =>
  runs.flatMap((run) => {
    const status: RunState = run.run.exitStatus === 'ok' ? 'completed' : 'failed'
    const resultHref = `/ghidra/${run.hash}`
    return [
      { id: `ghidra:${run.hash}`, path: 'ghidra', hash: run.hash, at: run.at, status, summary: `${run.functionsTotal} functions`, resultHref },
      { id: `statictools:${run.hash}`, path: 'statictools', hash: run.hash, at: run.at, status, summary: 'FLOSS and LIEF from the Ghidra run', resultHref },
    ]
  })

export const runsFromGithub = (runs: GithubAnalysis[]): AnalysisRun[] =>
  runs.map((run) => ({ id: `github:${run.sha}`, path: 'github', hash: run.sha, at: run.at, status: runState(run.status), summary: `${run.detections} of ${run.engines} engines flagged`, resultHref: `/github-analysis/${run.sha}` }))

/** The analysis paths each results tab lists. The workbench tab lists the
 * operator's own runs, so it has no paths of its own. */
export const TAB_PATHS: Record<AnalyzerTab, readonly AnalysisPath[]> = {
  workbench: [],
  static: ['deterministic'],
  yara: ['yara'],
  sandbox: ['linux-sandbox', 'windows-sandbox'],
  ghidra: ['ghidra'],
  cape: ['cape'],
  revdeck: ['revdeck'],
  github: ['github'],
}

/** The runs a results tab lists: every run of its paths, from the merged list. */
export const runsOfTab = (runs: AnalysisRun[], tab: AnalyzerTab): AnalysisRun[] => runs.filter((run) => TAB_PATHS[tab].includes(run.path))

export const runsFromRevDeck = (runs: RevDeckRun[]): AnalysisRun[] =>
  runs.map((run) => ({ id: `revdeck:${run.sha}`, path: 'revdeck', hash: run.sha, at: run.at, status: run.status, summary: run.verdict, resultHref: `/revdeck/${run.sha}` }))

export const runsFromYara = (results: AnalysisResult[]): AnalysisRun[] =>
  results.map((result) => ({ id: `yara:${result.id}`, path: 'yara', hash: result.hash, at: result.at, status: 'completed', summary: result.summary, resultHref: `/payloads/${result.hash}/indicators` }))

/** GPU jobs as runs: Ghidra triage is the LLM path. A Rev·Deck job (APIARY#4078) is a run of the
 * Rev·Deck path while it waits, runs or fails; once it completes its result document is the run
 * (runsFromRevDeck), so the finished job adds no second row. */
export const runsFromGpu = (jobs: GpuJob[]): AnalysisRun[] =>
  jobs
    .filter((job) => job.jobType === 'ghidra-triage' || (job.jobType === 'revdeck' && job.status !== 'completed'))
    .map((job) => ({
      id: `gpu:${job.jobId}`,
      path: job.jobType === 'revdeck' ? ('revdeck' as const) : ('llm' as const),
      hash: job.ref,
      at: job.finishedAt ?? job.requestedAt,
      status: job.status,
      summary: `${job.jobType} · ${job.attempts} ${job.attempts === 1 ? 'attempt' : 'attempts'}`,
      model: job.model,
      ...(gpuJobResultHref(job) ? { resultHref: gpuJobResultHref(job) } : {}),
    }))

/** One list of runs, newest first. Sources are listed most-specific first: a run
 * the workbench already records is kept, and the index document for the same
 * result (same path, same result link) is dropped. A run with no result link is
 * kept on its own id. */
export function mergeRuns(...lists: AnalysisRun[][]): AnalysisRun[] {
  const seenIds = new Set<string>()
  const seenResults = new Set<string>()
  const out: AnalysisRun[] = []
  for (const run of lists.flat()) {
    if (seenIds.has(run.id)) continue
    const result = run.resultHref ? `${run.path}|${run.resultHref}` : undefined
    // A workbench run is its own row even when another run of the same payload
    // shares its result page (a deterministic run's page is the payload's): only a
    // document from the result indices can repeat a result the list already has.
    if (result && !run.id.startsWith('workbench:') && seenResults.has(result)) continue
    seenIds.add(run.id)
    if (result) seenResults.add(result)
    out.push(run)
  }
  return out.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
}

/** A status filter value: a state, or `all`, or `unknown` for every unknown word. */
export function statusMatches(state: RunState, filter: string): boolean {
  if (filter === 'all') return true
  if (filter === 'unknown') return state.startsWith('unknown')
  return state === filter
}

export function filterRuns(runs: AnalysisRun[], filter: { path?: AnalysisPath | 'all'; status?: string; hash?: string }): AnalysisRun[] {
  return runs.filter((run) => (filter.path === undefined || filter.path === 'all' || run.path === filter.path) && statusMatches(run.status, filter.status ?? 'all') && (filter.hash === undefined || run.hash === filter.hash))
}
