/**
 * The state behind the analysis-run dialog (APIARY #4102, addenda 3 to 6).
 *
 * Simple and Pro are two layouts over this one state, so switching between
 * them keeps the target, the analyzers, every option and the privacy choice.
 * Everything the backend decides (readiness, what a route can honour, the
 * bounds) is read from the catalogue for the sample; the choices that follow
 * from it live in `lib/runPlan.ts`.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { analysisResultsQuery, analyzerCatalogQuery, payloadAnalysisQuery, payloadsQuery, runPresetsQuery } from '#/data/resources'
import { queuePayloadActionWrite, saveRunPresetWrite, setRunPresetPrefsWrite, startAnalysisRunWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
import { describeError } from '#/lib/actionError'
import { formatNumber } from '#/lib/format'
import { networkProblems } from '#/lib/networkModes'
import type { AnalyzerId, AnalyzerInfo, AnalyzerOptions, CapturedPayload, RouteRunSpec, RunPreset, RunPrivacy, SandboxRunOptions, WorkbenchRecipe, WorkbenchRun } from '#/data/types'
import { autoPlan, GUEST_IMAGE_OF_OS, hasDynamic, optionRoutes, osOfPicks, osOptions, pickerRows, picksOfWire, privacyNotice, rowOf, sanitizePicks, scopedSpec, selectable, toWorkbench, withOs, wireIdsOf, RUN_OPTION_ROUTES } from '#/lib/runPlan'
import type { AutoPlan, OsId, PickerId, RunOptionRoute } from '#/lib/runPlan'
import { commandLineProblem, defaultRunOptions, emptyRunSpec } from '#/lib/runOptions'

export type RunTab = 'deep' | 'browser'
export type UiMode = 'simple' | 'pro'
export type TargetKind = 'sample' | 'url' | 'file'
export type UrlMode = 'browser' | 'download'

/** The largest file the drop zone takes: it is hashed in the browser to find the captured sample it matches. */
export const FILE_LIMIT_BYTES = 100 * 1024 ** 2

/** Private until the operator says otherwise: only the owner and admins. */
export const DEFAULT_PRIVACY: RunPrivacy = { visibility: 'only_me', autoDeleteDays: 0 }

export interface RunDialogInit {
  hash?: string
  url?: string
  file?: File
  tab?: RunTab
  mode?: UiMode
}

interface State {
  tab: RunTab
  mode: UiMode
  kind: TargetKind
  hash: string
  url: string
  urlMode: UrlMode
  file: File | null
  fileHash: string
  fileState: 'idle' | 'hashing' | 'hashed' | 'failed'
  /** Auto chooses the analyzers and options until the operator changes one. */
  auto: boolean
  picks: PickerId[]
  runOptions: Partial<Record<RunOptionRoute, SandboxRunOptions>>
  analyzerOptions: Partial<Record<AnalyzerId, AnalyzerOptions>>
  privacy: RunPrivacy
  confirmPublish: boolean
  /** The analyzers come from the selected preset (Simple's "What to run" shows it). */
  usePreset: boolean
  /** The name typed for a new preset. */
  presetName: string
  edited: boolean
}

const initialState = (init: RunDialogInit): State => ({
  tab: init.tab ?? 'deep',
  mode: init.mode ?? 'simple',
  kind: init.url ? 'url' : init.file ? 'file' : 'sample',
  hash: init.hash ?? '',
  url: init.url ?? '',
  urlMode: 'browser',
  file: init.file ?? null,
  fileHash: '',
  fileState: init.file ? 'hashing' : 'idle',
  auto: true,
  picks: ['static'],
  runOptions: {},
  analyzerOptions: {},
  privacy: DEFAULT_PRIVACY,
  confirmPublish: false,
  usePreset: false,
  presetName: '',
  edited: false,
})

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max

/** The messages for an analyzer's own limits (timeout, queue wait, retries), keyed by field. */
function limitProblems(id: AnalyzerId, own: AnalyzerOptions, info: AnalyzerInfo): Record<string, string> {
  const s = info.optionSchema
  const problems: Record<string, string> = {}
  if (!inRange(own.timeoutSeconds, s.timeoutMinSeconds, s.timeoutMaxSeconds)) problems[`${id}.timeout`] = `Enter a whole number from ${formatNumber(s.timeoutMinSeconds)} to ${formatNumber(s.timeoutMaxSeconds)}.`
  if (!inRange(own.maxQueueAgeSeconds, s.queueAgeMinSeconds, s.queueAgeMaxSeconds)) problems[`${id}.queueAge`] = `Enter a whole number from ${formatNumber(s.queueAgeMinSeconds)} to ${formatNumber(s.queueAgeMaxSeconds)}.`
  if (!inRange(own.retryLimit, 0, s.retryLimitMax)) problems[`${id}.retry`] = `Enter a whole number from 0 to ${s.retryLimitMax}.`
  return problems
}

/** The dashboard's analyzer id for a picker row. */
const analyzerIdOf = (id: PickerId): AnalyzerId | undefined => (id === 'static' ? 'static' : id === 'ghidra' ? 'ghidra' : id === 'revdeck' ? 'revdeck' : id === 'cape' ? 'cape' : id === 'linux' || id === 'windows' ? 'sandbox' : undefined)

export function useRunDialog(init: RunDialogInit, enabled: boolean, onQueued?: (queued: { run: WorkbenchRun | null; reused: boolean; github: boolean }) => void) {
  const [state, setState] = useState<State>(() => initialState(init))
  const patch = (next: Partial<State>) => setState((cur) => ({ ...cur, ...next }))
  const startRun = useDataMutation(startAnalysisRunWrite())
  const queueAction = useDataMutation(queuePayloadActionWrite())
  const savePreset = useDataMutation(saveRunPresetWrite())
  const setPrefs = useDataMutation(setRunPresetPrefsWrite())

  // ---- The target ----------------------------------------------------------
  const [search, setSearch] = useState('')
  const text = useDebouncedValue(search, 250)
  const listing = useQuery({ ...(text ? payloadsQuery(text) : payloadsQuery()), enabled, placeholderData: keepPreviousData })
  const listed = listing.data?.payloads ?? []
  const hash = state.kind === 'file' ? state.fileHash : state.kind === 'sample' ? state.hash : ''
  const listedHit = new Map(listed.map((p) => [p.hash, p])).get(hash)
  // A payload the list does not show (a deep link, or one outside the search) is read by its own call.
  const resolved = useQuery({ ...payloadAnalysisQuery(hash), enabled: enabled && Boolean(hash) && (state.kind === 'file' ? true : listing.isSuccess && !listedHit) })
  const payload: CapturedPayload | undefined = (state.kind === 'file' ? resolved.data?.payload : (listedHit ?? resolved.data?.payload))
  const fileUnknown = state.kind === 'file' && state.fileState === 'hashed' && resolved.isSuccess && !resolved.data

  // A dropped file is hashed here, and matched against the captured samples by that hash.
  const hashing = useRef<File | null>(null)
  useEffect(() => {
    const file = state.file
    if (!file || hashing.current === file) return
    hashing.current = file
    setState((cur) => (cur.file === file ? { ...cur, fileState: 'hashing', fileHash: '' } : cur))
    sha256Hex(file).then(
      (fileHash) => setState((cur) => (cur.file === file ? { ...cur, fileHash, fileState: 'hashed' } : cur)),
      () => setState((cur) => (cur.file === file ? { ...cur, fileState: 'failed' } : cur)),
    )
  }, [state.file])

  // ---- Analyzers -----------------------------------------------------------
  const sample = useQuery({ ...analyzerCatalogQuery(hash), enabled: enabled && Boolean(hash) })
  const catalog = hash ? (sample.data ?? null) : null
  /** The backend answered, and has no file for this sample: its bytes left the sensor hosts (#4141). */
  const catalogMissing = Boolean(hash) && sample.isSuccess && !sample.data
  const rows = useMemo(() => pickerRows(catalog), [catalog])
  const plan: AutoPlan = useMemo(() => autoPlan(rows, catalog ? catalog.classification : null), [rows, catalog])
  const picks = state.auto ? plan.picks : sanitizePicks(state.picks, rows)
  const routes = optionRoutes(picks)
  const specs = useMemo(() => {
    const out: Partial<Record<RunOptionRoute, RouteRunSpec>> = {}
    const linux = rowOf(rows, 'linux')?.info?.runSpec
    const cape = rowOf(rows, 'cape')?.info?.runSpec
    const windows = rowOf(rows, 'windows')?.info?.runSpec
    if (linux) out['linux-sandbox'] = linux
    if (cape) out.cape = cape
    if (windows) out['windows-sandbox'] = windows
    return out
  }, [rows])
  const scoped = scopedSpec(specs, routes)
  const dynamic = hasDynamic(picks)
  const recipes: WorkbenchRecipe[] = useQuery({ ...analysisResultsQuery(), enabled }).data?.recipes ?? []

  /** The options one route runs with: what the operator set, else Auto's, else the route's defaults. */
  const valueOf = (route: RunOptionRoute): SandboxRunOptions => {
    const set = state.runOptions[route]
    if (set) return set
    const spec = specs[route] ?? emptyRunSpec(route)
    return { ...defaultRunOptions(spec), ...(state.auto ? plan.options[route] : {}) }
  }
  const shared: SandboxRunOptions | undefined = routes.length ? valueOf(routes[0]) : undefined

  /** The analyzer and option values Auto holds become the operator's own the moment one is changed. */
  const materialize = (cur: State): State => {
    if (!cur.auto) return cur
    const runOptions = { ...cur.runOptions }
    for (const route of RUN_OPTION_ROUTES) if (!runOptions[route] && specs[route]) runOptions[route] = { ...defaultRunOptions(specs[route]), ...plan.options[route] }
    return { ...cur, auto: false, picks: plan.picks, runOptions }
  }
  const change = (fn: (cur: State) => State) => setState((cur) => ({ ...fn(materialize(cur)), edited: true }))

  const setPicks = (next: PickerId[]) => change((cur) => ({ ...cur, usePreset: false, picks: sanitizePicks(next, rows), confirmPublish: next.includes('github') ? cur.confirmPublish : false }))
  const togglePick = (id: PickerId, on: boolean) =>
    change((cur) => {
      const base = cur.picks.filter((p) => p !== id)
      const next = on ? [...base, id] : base
      // A sandbox family is chosen one at a time.
      const exclusive = on && (id === 'linux' || id === 'windows') ? next.filter((p) => p === id || (p !== 'linux' && p !== 'windows')) : next
      return { ...cur, usePreset: false, picks: sanitizePicks(exclusive, rows), confirmPublish: exclusive.includes('github') ? cur.confirmPublish : false }
    })
  const setOs = (os: OsId) =>
    change((cur) => {
      const picks = withOs(cur.picks, os, rows)
      const image = GUEST_IMAGE_OF_OS[os]
      // The Windows sandbox runs the chosen Windows as its guest image (APIARY#4227).
      if (!image || !picks.includes('windows')) return { ...cur, usePreset: false, picks }
      const route = 'windows-sandbox' as const
      const runOptions = { ...cur.runOptions, [route]: { ...(cur.runOptions[route] ?? defaultRunOptions(specs[route] ?? emptyRunSpec(route))), guestImage: image } }
      return { ...cur, usePreset: false, picks, runOptions }
    })
  const setRun = (patchValue: Partial<SandboxRunOptions>) =>
    change((cur) => {
      const runOptions = { ...cur.runOptions }
      for (const route of optionRoutes(cur.picks)) runOptions[route] = { ...(runOptions[route] ?? defaultRunOptions(specs[route] ?? emptyRunSpec(route))), ...patchValue }
      return { ...cur, runOptions }
    })
  const setLimit = (id: AnalyzerId, patchValue: Partial<AnalyzerOptions>, info: AnalyzerInfo) =>
    change((cur) => ({ ...cur, analyzerOptions: { ...cur.analyzerOptions, [id]: { ...(cur.analyzerOptions[id] ?? info.defaultOptions), ...patchValue } } }))
  const setPrivacy = (next: Partial<RunPrivacy>) => change((cur) => ({ ...cur, privacy: { ...cur.privacy, ...next } }))
  const applyAuto = () => patch({ auto: true, usePreset: false, runOptions: {}, confirmPublish: false })
  const applyRecipe = (recipe: WorkbenchRecipe) =>
    change((cur) => {
      const wanted: PickerId[] = recipe.analyzers.flatMap((a): PickerId[] => (a.analyzerId === 'static' ? ['static'] : a.analyzerId === 'sandbox' ? [selectable(rowOf(rows, 'linux')) ? 'linux' : 'windows'] : a.analyzerId === 'ghidra' || a.analyzerId === 'revdeck' || a.analyzerId === 'cape' ? [a.analyzerId] : []))
      const analyzerOptions = { ...cur.analyzerOptions, ...Object.fromEntries(recipe.analyzers.map((a) => [a.analyzerId, a.options])) }
      return { ...cur, usePreset: false, picks: sanitizePicks(wanted, rows), analyzerOptions }
    })

  const limitOf = (id: AnalyzerId, info: AnalyzerInfo | undefined): AnalyzerOptions | undefined => state.analyzerOptions[id] ?? info?.defaultOptions
  const infoOf = (id: PickerId): AnalyzerInfo | undefined => rowOf(rows, id)?.info

  // ---- Presets -------------------------------------------------------------
  const presetsListing = useQuery({ ...runPresetsQuery(), enabled })
  const presets: RunPreset[] = presetsListing.data?.presets ?? []
  const prefs = presetsListing.data?.prefs ?? { autosave: false, selectedPreset: '' }
  const selectedPreset = presets.find((p) => p.id === prefs.selectedPreset)
  const presetRouteOptions = (): Record<string, SandboxRunOptions> => Object.fromEntries(RUN_OPTION_ROUTES.filter((r) => specs[r]).map((r) => [r, valueOf(r)]))
  const presetBody = (name: string, id?: string) => ({ ...(id ? { id } : {}), name, routeOptions: presetRouteOptions(), analyzers: wireIdsOf(picks), privacy: state.privacy })
  const applyPreset = async (id: string) => {
    const preset = presets.find((p) => p.id === id)
    if (preset) {
      setState((cur) => {
        const routeOptions = Object.fromEntries(Object.entries(preset.routeOptions).filter(([route]) => (RUN_OPTION_ROUTES as readonly string[]).includes(route)))
        const stored = picksOfWire(preset.analyzers)
        const base = materialize(cur)
        return { ...base, usePreset: preset.analyzers.length > 0, auto: preset.analyzers.length === 0 ? cur.auto : false, picks: preset.analyzers.length ? sanitizePicks(stored, rows) : base.picks, runOptions: { ...base.runOptions, ...routeOptions }, privacy: preset.privacy, edited: false }
      })
    } else setState((cur) => ({ ...cur, edited: false }))
    await setPrefs.mutateAsync([{ autosave: preset ? prefs.autosave : false, selectedPreset: preset ? id : '' }])
  }
  // Autosave writes the selected preset after the operator edits, never on opening.
  const signature = JSON.stringify([picks, state.runOptions, state.privacy])
  useEffect(() => {
    if (!enabled || !state.edited || !prefs.autosave || !selectedPreset) return
    const handle = window.setTimeout(() => {
      savePreset.mutateAsync([presetBody(selectedPreset.name, selectedPreset.id)]).catch(() => undefined)
    }, 800)
    return () => window.clearTimeout(handle)
  }, [signature, state.edited, prefs.autosave, prefs.selectedPreset])
  const saveNewPreset = async () => {
    const created = await savePreset.mutateAsync([presetBody(state.presetName)])
    await setPrefs.mutateAsync([{ autosave: prefs.autosave, selectedPreset: created.id }])
    patch({ presetName: '', edited: false })
  }
  const updatePreset = () => {
    if (selectedPreset) void savePreset.mutateAsync([presetBody(selectedPreset.name, selectedPreset.id)]).then(() => patch({ edited: false }))
  }

  // ---- What blocks the run -------------------------------------------------
  const notice = privacyNotice(picks, state.privacy)
  const fieldProblems: Record<string, string> = {}
  for (const route of routes) {
    const own = valueOf(route)
    const spec = specs[route] ?? emptyRunSpec(route)
    const cl = commandLineProblem(own.commandLine, route)
    if (cl) fieldProblems.commandLine = cl
    for (const [field, message] of Object.entries(networkProblems(own, spec))) fieldProblems[field] = message
  }
  for (const id of picks) {
    const analyzer = analyzerIdOf(id)
    const info = infoOf(id)
    const own = analyzer ? limitOf(analyzer, info) : undefined
    if (analyzer && info && own) Object.assign(fieldProblems, limitProblems(analyzer, own, info))
  }
  if (!(Number.isInteger(state.privacy.autoDeleteDays) && state.privacy.autoDeleteDays >= 0 && state.privacy.autoDeleteDays <= 365)) fieldProblems.autoDelete = 'Enter a whole number from 0 to 365.'

  /** Reasons the Run button is off, first one shown. Each names what to do or the issue that brings the capability. */
  const blockers: string[] = []
  if (state.tab === 'browser') blockers.push('The Browser-only check arrives with URL mode (#4221).')
  else if (state.kind === 'url') blockers.push('Analyzing a URL arrives with URL mode (#4221). The address is kept.')
  else if (state.kind === 'file' && !state.file) blockers.push('Drop a file to analyze.')
  else if (state.kind === 'file' && state.fileState === 'hashing') blockers.push('Reading the file.')
  else if (fileUnknown) blockers.push('This file is not among the captured samples, and uploading a new sample is not available yet (#4222).')
  else if (!hash) blockers.push('Pick a captured sample to analyze.')
  else if (!payload) blockers.push('Reading the sample.')
  else if (catalogMissing) blockers.push('The analyzers cannot be offered: this sample’s file is no longer in the sensor store.')
  else if (!catalog) blockers.push(sample.isError ? 'The analyzers for this sample could not be read. Pick it again.' : 'Reading the analyzers for this sample.')
  if (catalog && picks.length === 0) blockers.push(state.auto ? 'Auto found nothing to run for this sample.' : 'Pick at least one analyzer.')
  if (notice.publishes && !state.confirmPublish) blockers.push('Confirm the public upload to GitHub, or untick GitHub analysis.')
  const problemCount = Object.keys(fieldProblems).length
  if (problemCount > 0) blockers.push(problemCount === 1 ? 'One option needs fixing.' : `${problemCount} options need fixing.`)

  const queue = async () => {
    const wb = toWorkbench(picks)
    const options: Partial<Record<AnalyzerId, AnalyzerOptions>> = {}
    for (const id of picks) {
      const analyzer = analyzerIdOf(id)
      const own = analyzer ? limitOf(analyzer, infoOf(id)) : undefined
      if (analyzer && own && wb.analyzers.includes(analyzer)) options[analyzer] = own
    }
    const runOptions = Object.fromEntries(routes.map((route) => [route, valueOf(route)]))
    let queued: { run: WorkbenchRun; reused: boolean } | null = null
    if (wb.analyzers.length) queued = (await startRun.mutateAsync([{ hash, analyzers: wb.analyzers, options, runOptions, privacy: state.privacy, wireRoutes: wb.wireRoutes }])) ?? null
    if (wb.github) {
      try {
        await queueAction.mutateAsync([hash, 'github'])
      } catch (e) {
        throw new Error(`${queued ? `The run was queued (${queued.run.id}), but the` : 'The'} GitHub analysis was not queued: ${describeError(e)}`)
      }
    }
    onQueued?.({ run: queued?.run ?? null, reused: queued?.reused ?? false, github: wb.github })
  }

  return {
    state,
    patch,
    mode: state.mode,
    // target
    search: setSearch,
    listing,
    listed,
    hash,
    payload,
    fileUnknown,
    // analyzers
    catalog,
    catalogMissing,
    catalogLoading: Boolean(hash) && !catalog && !catalogMissing,
    rows: rows,
    plan,
    picks,
    routes,
    specs,
    scoped,
    dynamic,
    os: osOfPicks(picks, picks.includes('windows') ? valueOf('windows-sandbox').guestImage : undefined),
    osOptions: osOptions(rows),
    recipes,
    togglePick,
    setPicks,
    setOs,
    setRun,
    setLimit,
    setPrivacy,
    applyAuto,
    applyRecipe,
    valueOf,
    shared,
    limitOf,
    infoOf,
    // presets
    presets,
    prefs,
    selectedPreset,
    applyPreset,
    saveNewPreset,
    updatePreset,
    setPrefs,
    // run
    notice,
    fieldProblems,
    blockers,
    queue,
    busy: startRun.isPending || queueAction.isPending,
    /** Changes the operator has made, so closing asks first. */
    dirty: state.edited || Boolean(state.url) || Boolean(state.file) || (state.kind === 'sample' && state.hash !== (init.hash ?? '')),
  }
}

export type RunDialog = ReturnType<typeof useRunDialog>
