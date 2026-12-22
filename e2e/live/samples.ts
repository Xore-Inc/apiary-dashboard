// The samples the live checks run on, found in the live data instead of named
// by hand: the runner (run.ts) resolves every one that is not already set in
// the environment and hands it to the checks, so no check skips for want of
// a hash. A value set in the environment always wins.
//
// What each one is, and where it comes from (the dashboard's own server
// functions, read with the administrator's session when there is one):
//
//   SAMPLE_ELF             a Linux ELF executable in the payload inventory that the
//                          catalog offers the Linux sandbox for (not for a truncated one,
//                          nor for one whose file left the store); the one with a completed Linux
//                          sandbox run and a completed Ghidra run when there is one
//                          (ANALYSIS_LINUX_SHA256)
//   SAMPLE_PE              a Windows PE in the inventory; the one with completed Ghidra
//                          and CAPE runs when there is one (ANALYSIS_DLL_SHA256)
//   SAMPLE_TRUNCATED       an ELF the analyzer catalog classifies as truncated
//   SAMPLE                 the run dialog's target (run-dialog.ts, run-options.ts): SAMPLE_ELF
//   CANARY_PAYLOAD_SHA256  the workbench check's cheap static run: the smallest ELF
//                          executable in the inventory
//   ANALYSIS_LINUX_SHA256  a payload with a completed Linux sandbox run and a completed
//   ANALYSIS_SANDBOX_JOB   Ghidra run, and that sandbox run's job id
//   ANALYSIS_DLL_SHA256    a payload with completed Ghidra and CAPE runs
//   CALL_GRAPH_SAMPLE      a payload with a completed Ghidra run (features.ts call graph)
//   OLDEST_PAYLOAD         the oldest payload in the inventory, and the hour around its
//   CUSTOM_RANGE           capture (time-range-all.ts)
//   OLD_RUN_HASH           a payload whose Ghidra runs are all older than 36 hours
//   REPORT_MITM_CAPE_SHA   a payload with a completed CAPE run made with TLS interception
//   REPORT_MITM_LINUX_JOB  the job of a completed Linux sandbox run made with TLS interception
//   PACKET_EVENT           a recent Suricata event whose stored record carries the captured
//                          packet (suricata.eve.packet), for records.ts
//   RECENT_EVENT           a recent event with a source address, for layout.ts
//
//   BETA_URL=… BETA_STORAGE_STATE=… [BETA_ADMIN_STORAGE_STATE=…] bun e2e/live/samples.ts
//     prints what it resolves, one NAME=value per line
import type { Page } from 'playwright-core'

export const SAMPLE_NAMES = [
  'SAMPLE',
  'SAMPLE_ELF',
  'SAMPLE_PE',
  'SAMPLE_TRUNCATED',
  'CANARY_PAYLOAD_SHA256',
  'ANALYSIS_LINUX_SHA256',
  'ANALYSIS_SANDBOX_JOB',
  'ANALYSIS_DLL_SHA256',
  'CALL_GRAPH_SAMPLE',
  'OLDEST_PAYLOAD',
  'CUSTOM_RANGE',
  'OLD_RUN_HASH',
  'REPORT_MITM_CAPE_SHA',
  'REPORT_MITM_LINUX_JOB',
  'PACKET_EVENT',
  'RECENT_EVENT',
] as const
export type SampleName = (typeof SAMPLE_NAMES)[number]

type Payload = {
  hash: string
  kind: string
  sizeBytes: number
  capturedAt: string
}
type PayloadPage = {
  payloads: Payload[]
  kinds: Array<{ value: string; label: string; count: number }>
  total: number
  next: string | null
}
type Run = {
  path: string
  hash: string
  at: string
  status: string
  resultHref?: string
}
type Child = {
  analyzerWire?: string
  state: string
  resultHref?: string
  runOptions?: { networkMode?: string; tlsIntercept?: boolean }
}
type WorkbenchRun = {
  id?: string
  hash: string
  createdAt: string
  children: Child[]
}
type SandboxRun = {
  job: string
  hash: string
  at: string
  startedAt?: string
  runOptions?: { requested?: Record<string, unknown> }
}
type Results = { analysisRuns?: Run[]; runs?: WorkbenchRun[] }

const HASH = /^[0-9a-f]{64}$/
const DAY_MS = 86_400_000

/** The hour around a capture time, as the range control writes a custom span. */
export function hourAround(iso: string): string {
  const start = new Date(iso)
  start.setUTCMinutes(0, 0, 0)
  const end = new Date(start.getTime() + 3_600_000)
  const minute = (d: Date) => `${d.toISOString().slice(0, 16)}Z`
  return `${minute(start)}..${minute(end)}`
}

/** The analysis-run picks, from the results page's merged run list (pure, unit-tested). */
export function pickRuns(
  runs: Run[],
  now = Date.now(),
): Partial<Record<SampleName, string>> {
  const done = (path: string) =>
    new Set(
      runs
        .filter(
          (r) =>
            r.path === path && r.status === 'completed' && HASH.test(r.hash),
        )
        .map((r) => r.hash),
    )
  const ghidra = done('ghidra')
  const out: Partial<Record<SampleName, string>> = {}
  // Newest first, so the pick follows what the results page shows on top.
  const byTime = [...runs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const sandbox = byTime.find(
    (r) =>
      r.path === 'linux-sandbox' &&
      r.status === 'completed' &&
      ghidra.has(r.hash) &&
      /^\/sandbox\/[^/]+$/.test(r.resultHref ?? ''),
  )
  if (sandbox) {
    out.ANALYSIS_LINUX_SHA256 = sandbox.hash
    out.ANALYSIS_SANDBOX_JOB = sandbox.resultHref!.slice('/sandbox/'.length)
  }
  const dll = byTime.find(
    (r) => r.path === 'cape' && r.status === 'completed' && ghidra.has(r.hash),
  )
  if (dll) out.ANALYSIS_DLL_SHA256 = dll.hash
  const graph = byTime.find(
    (r) => r.path === 'ghidra' && r.status === 'completed' && HASH.test(r.hash),
  )
  if (graph) out.CALL_GRAPH_SAMPLE = graph.hash
  // A payload whose Ghidra runs (the Ghidra tab lists only those) are all older than 36 hours:
  // shown on that tab under All time, never under the last 24 hours.
  const newest = new Map<string, number>()
  for (const r of runs)
    if (r.path === 'ghidra' && HASH.test(r.hash))
      newest.set(r.hash, Math.max(newest.get(r.hash) ?? 0, Date.parse(r.at)))
  const old = byTime.find(
    (r) =>
      r.path === 'ghidra' &&
      HASH.test(r.hash) &&
      now - (newest.get(r.hash) ?? now) > 1.5 * DAY_MS,
  )
  if (old) out.OLD_RUN_HASH = old.hash
  return out
}

/** The first runnable candidate: the catalog offers the Linux sandbox neither
 * for a truncated ELF (#540) nor for one whose file left the store (#786). */
export function pickElf(
  candidates: Array<string | undefined>,
  unusable: ReadonlySet<string>,
): string | undefined {
  return candidates.find(
    (hash): hash is string => !!hash && HASH.test(hash) && !unusable.has(hash),
  )
}

/** What the analyzer catalog says of a payload, as far as the picks need it. */
export type Catalog = {
  classification?: { truncated?: boolean }
  analyzers?: Array<{ wireId?: string; applicable: boolean }>
} | null

/** Whether the run dialog offers the Linux sandbox for the payload. There is no
 * catalog (null) for one whose file is gone. */
export const isRunnable = (catalog: Catalog) =>
  !!catalog &&
  catalog.classification?.truncated !== true &&
  (catalog.analyzers ?? []).some(
    (a) => a.wireId === 'linux-sandbox' && a.applicable,
  )

/** Runs made with TLS interception (guarded mode, Decrypt HTTPS), for the run
 * report's interception steps: a CAPE run's payload, and a Linux sandbox run's
 * job (its own row in the merged run list, the same payload, the closest time). */
export function pickInterceptionRuns(
  results: Results,
): Partial<Record<SampleName, string>> {
  const out: Partial<Record<SampleName, string>> = {}
  const intercepted = (wire: string) =>
    (results.runs ?? []).filter((run) =>
      run.children.some(
        (child) =>
          child.analyzerWire === wire &&
          child.state === 'completed' &&
          child.runOptions?.tlsIntercept === true,
      ),
    )
  const cape = intercepted('cape').at(0)
  if (cape) out.REPORT_MITM_CAPE_SHA = cape.hash
  for (const run of intercepted('linux-sandbox')) {
    // Only a job that finished after the run was queued can be its sandbox run.
    const jobs = (results.analysisRuns ?? []).filter(
      (r) =>
        r.path === 'linux-sandbox' &&
        r.hash === run.hash &&
        r.status === 'completed' &&
        /^\/sandbox\/[^/]+$/.test(r.resultHref ?? '') &&
        Date.parse(r.at) >= Date.parse(run.createdAt),
    )
    const job = jobs
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a.at) - Date.parse(run.createdAt)) -
          Math.abs(Date.parse(b.at) - Date.parse(run.createdAt)),
      )
      .at(0)
    if (job) {
      out.REPORT_MITM_LINUX_JOB = job.resultHref!.slice('/sandbox/'.length)
      break
    }
  }
  return out
}

/** Every sample not already in `env`, read from the live data. `log` gets one line per pick. */
export async function resolveSamples(
  page: Page,
  env: NodeJS.ProcessEnv,
  log: (line: string) => void,
): Promise<Partial<Record<SampleName, string>>> {
  const { base, readServerFn, settle } = await import('./lib')
  await page.goto(`${base}/payloads?range=all`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 20_000)
  const read = <T>(name: string, ...args: unknown[]) =>
    readServerFn(page, name, ...args) as Promise<T>
  const all = { window: { since: 'all' } }
  const out: Partial<Record<SampleName, string>> = {}

  const first = await read<PayloadPage>('getPayloads', undefined, all)
  const kindsOf = (test: (value: string) => boolean) =>
    first.kinds.filter((k) => test(k.value)).map((k) => k.value)
  const elfKinds = kindsOf((v) => v.startsWith('elf'))
  const peKinds = kindsOf((v) => v.startsWith('pe'))
  const elfs = elfKinds.length
    ? (
        await read<PayloadPage>('getPayloads', undefined, {
          ...all,
          kinds: elfKinds,
        })
      ).payloads.filter((p) => HASH.test(p.hash))
    : []
  const pes = peKinds.length
    ? (
        await read<PayloadPage>('getPayloads', undefined, {
          ...all,
          kinds: peKinds,
        })
      ).payloads.filter((p) => HASH.test(p.hash))
    : []
  log(
    `inventory: ${first.total} payloads, ${elfs.length} ELF (${elfKinds.join(', ') || 'no ELF kind'}), ${pes.length}+ PE (${peKinds.join(', ') || 'no PE kind'})`,
  )

  // The merged runs, a backend page at a time by its cursor (apiary-dashboard#579),
  // and the operator's newest workbench runs.
  type RunsPage = {
    rows: Array<{
      path: string
      hash: string
      at: string
      status: string
      result_href: string | null
    }>
    next: string | null
  }
  const merged: Run[] = []
  let cursor: string | undefined
  for (let n = 0; n < 40; n++) {
    const runsPage = await read<RunsPage>('getAnalysisRuns', {
      range: 'all',
      cursor,
    })
    for (const row of runsPage.rows)
      merged.push({
        path: row.path,
        hash: row.hash,
        at: row.at,
        status: row.status,
        resultHref: row.result_href ?? undefined,
      })
    if (!runsPage.next) break
    cursor = runsPage.next
  }
  const recent = await read<{ runs: WorkbenchRun[] }>(
    'getRecentWorkbenchRuns',
    'all',
    { size: 100 },
  )
  const results: Results = { analysisRuns: merged, runs: recent.runs }
  Object.assign(
    out,
    pickRuns(results.analysisRuns ?? []),
    pickInterceptionRuns(results),
  )
  // The merged run list keeps a workbench run and drops the sandbox document of
  // the same result, so a recent Linux interception run has no job there. Its
  // child's own result link names the job; failing that, the payload's latest
  // sandbox run is it only when that run says it was made for this run (a later
  // run of the same payload, an e2e live view say, is not).
  if (!out.REPORT_MITM_LINUX_JOB) {
    for (const run of (results.runs ?? []).filter((r) =>
      r.children.some(
        (c) =>
          c.analyzerWire === 'linux-sandbox' &&
          c.state === 'completed' &&
          c.runOptions?.tlsIntercept === true,
      ),
    )) {
      const child = run.children.find(
        (c) =>
          c.analyzerWire === 'linux-sandbox' &&
          c.state === 'completed' &&
          c.runOptions?.tlsIntercept === true,
      )
      const linked = child?.resultHref?.match(/^\/sandbox\/([^/?#]+)$/)?.[1]
      if (linked) {
        out.REPORT_MITM_LINUX_JOB = linked
        break
      }
      const latest = await read<SandboxRun | null>(
        'getSandboxRun',
        run.hash,
      ).catch(() => null)
      const requested = latest?.runOptions?.requested
      if (
        latest &&
        run.id &&
        requested?.run_id === run.id &&
        requested.tls_intercept === true
      ) {
        out.REPORT_MITM_LINUX_JOB = latest.job
        break
      }
    }
  }
  // A payload hash, not a secret: the inventory search for it lists it when the file is stored.
  const inInventory = async (hash: string | undefined) =>
    !!hash &&
    new Set(
      (await read<PayloadPage>('getPayloads', hash)).payloads.map(
        (p) => p.hash,
      ),
    ).has(hash)
  // The catalog's answer for a payload, read once per hash.
  const catalogs = new Map<string, Catalog>()
  const catalogOf = async (hash: string) => {
    if (!catalogs.has(hash))
      catalogs.set(
        hash,
        await read<Catalog>('getAnalyzerCatalog', hash).catch(() => null),
      )
    return catalogs.get(hash) ?? null
  }
  // The run dialog and the redesign need the file itself: an analysed sample whose file left the store does not do.
  // Nor does a truncated ELF, which the dialog offers no Linux sandbox for (#540): the analysed sample first,
  // then the inventory's ELFs, the first one the catalog does not call truncated.
  const elfCandidates = [
    ...(out.ANALYSIS_LINUX_SHA256 &&
    (await inInventory(out.ANALYSIS_LINUX_SHA256))
      ? [out.ANALYSIS_LINUX_SHA256]
      : []),
    ...elfs.map((p) => p.hash),
  ]
  const unusable = new Set<string>()
  for (const hash of elfCandidates) {
    if (isRunnable(await catalogOf(hash))) break
    unusable.add(hash)
    log(
      `skipping ${hash} as SAMPLE_ELF: the catalog does not offer the Linux sandbox for it`,
    )
  }
  out.SAMPLE_ELF = pickElf(elfCandidates, unusable)
  out.SAMPLE_PE = (await inInventory(out.ANALYSIS_DLL_SHA256))
    ? out.ANALYSIS_DLL_SHA256
    : pes[0]?.hash
  out.SAMPLE = out.SAMPLE_ELF
  out.CANARY_PAYLOAD_SHA256 = [...elfs].sort(
    (a, b) => a.sizeBytes - b.sizeBytes,
  )[0]?.hash
  // A truncated ELF: the catalog's classification says so (the dialog's Auto picks static only for one).
  for (const elf of elfs) {
    if ((await catalogOf(elf.hash))?.classification?.truncated === true) {
      out.SAMPLE_TRUNCATED = elf.hash
      break
    }
  }

  // A Suricata event with its captured packet in the stored record: only its
  // alerts carry one, and their row says so. Whole pages of flows and anomalies
  // can be newer, so up to five pages of 100 are read.
  type Events = {
    rows: Array<{ id: string; srcIp?: string; summary?: string }>
  }
  const eventsOf = (filters: Record<string, string | number>) =>
    read<Events>('getEvents', filters).catch((): Events => ({ rows: [] }))
  for (let offset = 0; offset < 500 && !out.PACKET_EVENT; offset += 100) {
    const { rows } = await eventsOf({ sensor: 'suricata', limit: 100, offset })
    const withPacket = rows.filter((r) => r.summary?.includes('packet capture'))
    for (const row of withPacket.slice(0, 5)) {
      const detail = await read<unknown>('getEventDetail', row.id).catch(
        () => null,
      )
      if (detail && JSON.stringify(detail).includes('"packet":"')) {
        out.PACKET_EVENT = row.id
        break
      }
    }
  }

  out.RECENT_EVENT = (await eventsOf({ sensor: 'cowrie' })).rows.find(
    (row) => row.srcIp,
  )?.id

  // The oldest payload: the last row of the inventory, newest first, page by page.
  let page_ = first
  let last = first.payloads.at(-1)
  for (let pages = 0; page_.next && pages < 200; pages++) {
    page_ = await read<PayloadPage>('getPayloads', undefined, {
      ...all,
      after: page_.next,
    })
    last = page_.payloads.at(-1) ?? last
  }
  if (last) {
    out.OLDEST_PAYLOAD = last.hash
    out.CUSTOM_RANGE = hourAround(last.capturedAt)
  }

  for (const name of SAMPLE_NAMES) {
    if (env[name]?.trim()) {
      log(`${name}=${env[name]} (set in the environment)`)
      delete out[name]
    } else log(`${name}=${out[name] ?? '(none found in the live data)'}`)
  }
  return out
}

if (import.meta.main) {
  const { adminStatePath, adminSignedIn, launch, signedIn } =
    await import('./lib')
  const browser = await launch()
  const context = adminStatePath
    ? await adminSignedIn(browser)
    : await signedIn(browser)
  const found = await resolveSamples(await context.newPage(), {}, (line) =>
    console.log(`# ${line}`),
  )
  for (const [name, value] of Object.entries(found))
    console.log(`${name}=${value}`)
  await browser.close()
}
