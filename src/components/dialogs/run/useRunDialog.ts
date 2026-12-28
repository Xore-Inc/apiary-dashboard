/**
 * The state behind the run editor on /analysis/new (APIARY #4102, addenda 3 to
 * 6; apiary-dashboard#676).
 *
 * Simple and Pro are two layouts over this one state, so switching between
 * them keeps the target, the analyzers, every option and the privacy choice.
 * Everything the backend decides (readiness, what a route can honour, the
 * bounds) is read from the catalogue for the sample; the choices that follow
 * from it live in `lib/runPlan.ts`.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  analyzerCatalogQuery,
  payloadAnalysisQuery,
  runComparisonCheckQuery,
  runPresetsQuery,
  runTargetsQuery,
  workbenchRecipesQuery,
} from '#/data/resources'
import { isRefused, refusalStatus } from '#/lib/refusal'
import {
  queuePayloadActionWrite,
  saveRunPresetWrite,
  setRunPresetPrefsWrite,
  startAnalysisRunWrite,
  startRunComparisonWrite,
} from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useHandedState } from '#/lib/useTypedText'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
import { describeError } from '#/lib/actionError'
import { formatNumber } from '#/lib/format'
import { networkProblems } from '#/lib/networkModes'
import type {
  AnalyzerId,
  AnalyzerInfo,
  AnalyzerOptions,
  CapturedPayload,
  PayloadUpload,
  QueuedShare,
  RouteRunSpec,
  RunComparisonConfig,
  RunPreset,
  RunPrivacy,
  RunTool,
  SandboxRunOptions,
  WorkbenchRecipe,
  WorkbenchRun,
} from '#/data/types'
import { uploadSample, uploadTool } from '#/lib/upload'
import {
  autoPlan,
  GUEST_IMAGE_OF_OS,
  hasDynamic,
  optionRoutes,
  osOfPicks,
  osOptions,
  pickerRows,
  picksOfWire,
  rowOf,
  sanitizePicks,
  scopedSpec,
  selectable,
  toWorkbench,
  withOs,
  wireIdsOf,
  RUN_OPTION_ROUTES,
} from '#/lib/runPlan'
import type { AutoPlan, OsId, PickerId, RunOptionRoute } from '#/lib/runPlan'
import {
  commandLineProblem,
  defaultRunOptions,
  emptyRunSpec,
} from '#/lib/runOptions'

export type RunTab = 'deep' | 'browser'
export type UiMode = 'simple' | 'pro'
export type TargetKind = 'sample' | 'url' | 'file'
export type UrlMode = 'browser' | 'download'

/** The largest file the drop zone takes: it is hashed in the browser to find
 * the captured sample it matches, and uploaded when none does (APIARY#4222;
 * the backend's own limit is 64 MiB by default and says so if it is lower). */
export const FILE_LIMIT_BYTES = 64 * 1024 ** 2
/** One tools-collection file (APIARY#4223, run_tools.rs). */
export const TOOL_LIMIT_BYTES = 32 * 1024 ** 2
export const MAX_TOOLS = 10
/** Share links a run can be queued with (APIARY#4228). */
export const MAX_QUEUE_LINKS = 5

/** An address the backend may accept: http or https. The backend's own check is the rule. */
export const validUrl = (value: string) => {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Private until the operator says otherwise: only the owner and admins. */
export const DEFAULT_PRIVACY: RunPrivacy = {
  visibility: 'only_me',
  autoDeleteDays: 0,
}

export interface RunEditorInit {
  hash?: string
  url?: string
  file?: File
  tab?: RunTab
  mode?: UiMode
  /** What the target is when none is given yet. */
  kind?: TargetKind
}

/** What a submit led to. */
export interface QueuedRun {
  run: WorkbenchRun | null
  reused: boolean
  shares: QueuedShare[]
  /** APIARY#4674: the comparison, when two setups were queued. */
  comparison?: { id: string; name: string }
}

/** What runs and how: the part of the state each side of a comparison has of
 * its own. The target, the tools and the privacy are shared. */
const SETUP = [
  'auto',
  'picks',
  'runOptions',
  'analyzerOptions',
  'usePreset',
] as const
type Setup = Pick<State, (typeof SETUP)[number]>
const setupOf = (s: Setup): Setup => ({
  auto: s.auto,
  picks: s.picks,
  runOptions: s.runOptions,
  analyzerOptions: s.analyzerOptions,
  usePreset: s.usePreset,
})

/** Two setups of one target (APIARY#4674). The one being edited is the
 * editor's own state; the other waits here, untouched. */
interface Comparing {
  active: 0 | 1
  labels: [string, string]
  other: Setup
}

export interface FailedTool {
  id: string
  file: File
  why: string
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
  /** The analyzers come from the selected preset (Simple's "What to run" shows it). */
  usePreset: boolean
  /** The name typed for a new preset. */
  presetName: string
  edited: boolean
  /** APIARY#4222: the dropped file, uploaded because no captured sample matches it. */
  upload: PayloadUpload | null
  uploadState: 'idle' | 'uploading' | 'done' | 'failed'
  uploadError: string
  /** APIARY#4223: the tools collection. */
  tools: RunTool[]
  toolsBusy: boolean
  /** Chosen files that are not in the collection. The run waits until each
   * one is retried or removed (#682). */
  toolsFailed: FailedTool[]
  comparing: Comparing | null
}

const initialState = (init: RunEditorInit): State => ({
  tab: init.tab ?? 'deep',
  mode: init.mode ?? 'simple',
  kind: init.kind ?? (init.url ? 'url' : init.file ? 'file' : 'sample'),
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
  usePreset: false,
  presetName: '',
  edited: false,
  upload: null,
  uploadState: 'idle',
  uploadError: '',
  tools: [],
  toolsBusy: false,
  toolsFailed: [],
  comparing: null,
})

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

const inRange = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max

/** The messages for an analyzer's own limits (timeout, queue wait, retries), keyed by field. */
function limitProblems(
  id: AnalyzerId,
  own: AnalyzerOptions,
  info: AnalyzerInfo,
): Record<string, string> {
  const s = info.optionSchema
  const problems: Record<string, string> = {}
  if (!inRange(own.timeoutSeconds, s.timeoutMinSeconds, s.timeoutMaxSeconds))
    problems[`${id}.timeout`] =
      `Enter a whole number from ${formatNumber(s.timeoutMinSeconds)} to ${formatNumber(s.timeoutMaxSeconds)}.`
  if (
    !inRange(own.maxQueueAgeSeconds, s.queueAgeMinSeconds, s.queueAgeMaxSeconds)
  )
    problems[`${id}.queueAge`] =
      `Enter a whole number from ${formatNumber(s.queueAgeMinSeconds)} to ${formatNumber(s.queueAgeMaxSeconds)}.`
  if (!inRange(own.retryLimit, 0, s.retryLimitMax))
    problems[`${id}.retry`] =
      `Enter a whole number from 0 to ${s.retryLimitMax}.`
  return problems
}

/** The dashboard's analyzer id for a picker row. */
const analyzerIdOf = (id: PickerId): AnalyzerId | undefined =>
  id === 'static'
    ? 'static'
    : id === 'ghidra'
      ? 'ghidra'
      : id === 'revdeck'
        ? 'revdeck'
        : id === 'cape'
          ? 'cape'
          : id === 'linux' || id === 'windows'
            ? 'sandbox'
            : id === 'browser'
              ? 'browser'
              : id === 'statictools'
                ? 'statictools'
                : undefined

export function useRunEditor(
  init: RunEditorInit,
  /** Names this editor, so its copy after the page's first load takes over
   * what was entered in the copy before (useTypedText.ts). */
  editor = 'run editor',
) {
  const [first] = useState(() => initialState(init))
  const [state, setState] = useHandedState<State>(editor, first)
  const patch = (next: Partial<State>) =>
    setState((cur) => ({ ...cur, ...next }))
  const startRun = useDataMutation(startAnalysisRunWrite())
  const startComparison = useDataMutation(startRunComparisonWrite())
  const queueAction = useDataMutation(queuePayloadActionWrite())
  const savePreset = useDataMutation(saveRunPresetWrite())
  const setPrefs = useDataMutation(setRunPresetPrefsWrite())

  // ---- The target ----------------------------------------------------------
  const [search, setSearch] = useState('')
  const text = useDebouncedValue(search, 250)
  // The picker's options come from the backend, labels and all (#578): the
  // newest matches of the text, and the selected sample even when the text
  // misses it.
  const listing = useQuery({
    ...runTargetsQuery({
      q: text || undefined,
      selected: state.kind === 'sample' && state.hash ? state.hash : undefined,
    }),
    placeholderData: keepPreviousData,
  })
  const targets = isRefused(listing.data) ? undefined : listing.data
  // APIARY#4221: a URL (the Browser-only tab always takes one) has no hash.
  const urlTarget = state.tab === 'browser' || state.kind === 'url'
  const urlText = useDebouncedValue(state.url.trim(), 300)
  const url = urlTarget && validUrl(urlText) ? urlText : ''
  const hash = urlTarget
    ? ''
    : state.kind === 'file'
      ? (state.upload?.sha256 ?? state.fileHash)
      : state.kind === 'sample'
        ? state.hash
        : ''
  // The chosen sample is read by its own call: the picker's options carry
  // only its label.
  const resolved = useQuery({
    ...payloadAnalysisQuery(hash),
    enabled: Boolean(hash) && (state.kind === 'file' ? !state.upload : true),
  })
  const payload: CapturedPayload | undefined = resolved.data?.payload
  const fileUnknown =
    state.kind === 'file' &&
    !state.upload &&
    state.fileState === 'hashed' &&
    resolved.isSuccess &&
    !resolved.data

  // A dropped file is hashed here, and matched against the captured samples by that hash.
  const hashing = useRef<File | null>(null)
  useEffect(() => {
    const file = state.file
    if (!file || hashing.current === file) return
    hashing.current = file
    setState((cur) =>
      cur.file === file ? { ...cur, fileState: 'hashing', fileHash: '' } : cur,
    )
    sha256Hex(file).then(
      (fileHash) =>
        setState((cur) =>
          cur.file === file ? { ...cur, fileHash, fileState: 'hashed' } : cur,
        ),
      () =>
        setState((cur) =>
          cur.file === file ? { ...cur, fileState: 'failed' } : cur,
        ),
    )
  }, [state.file])

  // ---- Analyzers -----------------------------------------------------------
  const sample = useQuery({
    ...analyzerCatalogQuery(hash, url || undefined),
    enabled: Boolean(hash || url),
  })
  const catalog = hash || url ? (sample.data ?? null) : null
  /** The backend answered, and has no file for this sample: its bytes left the sensor hosts (#4141). */
  const catalogMissing = Boolean(hash) && sample.isSuccess && !sample.data
  const rows = useMemo(() => pickerRows(catalog), [catalog])
  const plan: AutoPlan = useMemo(
    () => autoPlan(rows, catalog ? catalog.classification : null),
    [rows, catalog],
  )
  // The Browser-only tab runs the Browser-only check and nothing else.
  const picksOf = (setup: Setup): PickerId[] =>
    state.tab === 'browser'
      ? selectable(rowOf(rows, 'browser'))
        ? ['browser']
        : []
      : setup.auto
        ? plan.picks
        : sanitizePicks(setup.picks, rows)
  const picks = picksOf(state)
  const routes = optionRoutes(picks)
  const specs = useMemo(() => {
    const out: Partial<Record<RunOptionRoute, RouteRunSpec>> = {}
    const linux = rowOf(rows, 'linux')?.info?.runSpec
    const cape = rowOf(rows, 'cape')?.info?.runSpec
    const windows = rowOf(rows, 'windows')?.info?.runSpec
    const browser = rowOf(rows, 'browser')?.info?.runSpec
    if (linux) out['linux-sandbox'] = linux
    if (cape) out.cape = cape
    if (windows) out['windows-sandbox'] = windows
    if (browser) out['browser-check'] = browser
    return out
  }, [rows])
  const scoped = scopedSpec(specs, routes)
  const dynamic = hasDynamic(picks)
  const recipes: WorkbenchRecipe[] =
    useQuery(workbenchRecipesQuery()).data ?? []

  /** The options one route runs with: what the operator set, else Auto's, else the route's defaults. */
  const valueOf = (
    route: RunOptionRoute,
    setup: Setup = state,
  ): SandboxRunOptions => {
    const set = setup.runOptions[route]
    // A URL run names a browser, a file run none: "default" is the guest image's first one (the backend resolves it from the inventory).
    if (set)
      return {
        ...set,
        // APIARY#4673: a URL run takes no subfolder or working directory.
        ...(url ? { startSubfolder: '', workingDirectory: '' } : {}),
        browser: !url
          ? 'none'
          : set.browser === 'none'
            ? 'default'
            : set.browser,
      }
    const spec = specs[route] ?? emptyRunSpec(route)
    // The Browser-only check runs in the guarded network by default, as the backend does, when the host offers it.
    const guarded =
      route === 'browser-check' &&
      spec.networkModes.some((m) => m.id === 'guarded' && m.supported)
    return {
      ...defaultRunOptions(spec),
      ...(url ? { browser: 'default' } : {}),
      ...(guarded ? { networkMode: 'guarded' } : {}),
      ...(setup.auto ? plan.options[route] : {}),
    }
  }
  const shared: SandboxRunOptions | undefined = routes.length
    ? valueOf(routes[0])
    : undefined

  /** The analyzer and option values Auto holds become the operator's own the moment one is changed. */
  const materialize = (cur: State): State => {
    if (!cur.auto) return cur
    const runOptions = { ...cur.runOptions }
    for (const route of RUN_OPTION_ROUTES)
      if (specs[route]) runOptions[route] ??= valueOf(route)
    return { ...cur, auto: false, picks: plan.picks, runOptions }
  }
  const change = (fn: (cur: State) => State) =>
    setState((cur) => ({ ...fn(materialize(cur)), edited: true }))

  const setPicks = (next: PickerId[]) =>
    change((cur) => ({
      ...cur,
      usePreset: false,
      picks: sanitizePicks(next, rows),
    }))
  const togglePick = (id: PickerId, on: boolean) =>
    change((cur) => {
      const base = cur.picks.filter((p) => p !== id)
      const next = on ? [...base, id] : base
      // A sandbox family is chosen one at a time.
      const exclusive =
        on && (id === 'linux' || id === 'windows')
          ? next.filter((p) => p === id || (p !== 'linux' && p !== 'windows'))
          : next
      return {
        ...cur,
        usePreset: false,
        picks: sanitizePicks(exclusive, rows),
      }
    })
  const setOs = (os: OsId) =>
    change((cur) => {
      const nextPicks = withOs(cur.picks, os, rows)
      const image = GUEST_IMAGE_OF_OS[os]
      // The Browser-only check keeps its pick and runs the chosen Windows image.
      if (cur.tab === 'browser' && image) {
        const route = 'browser-check' as const
        return {
          ...cur,
          runOptions: {
            ...cur.runOptions,
            [route]: {
              ...(cur.runOptions[route] ?? valueOf(route)),
              guestImage: image,
            },
          },
        }
      }
      // The Linux sandbox runs the chosen Linux guest (Ubuntu desktop, Debian ARM, Android; APIARY#4182).
      if (nextPicks.includes('linux')) {
        const route = 'linux-sandbox' as const
        const runOptions = {
          ...cur.runOptions,
          [route]: {
            ...(cur.runOptions[route] ??
              defaultRunOptions(specs[route] ?? emptyRunSpec(route))),
            guestImage: image ?? 'default',
          },
        }
        return { ...cur, usePreset: false, picks: nextPicks, runOptions }
      }
      // The Windows sandbox runs the chosen Windows as its guest image (APIARY#4227).
      if (!image || !nextPicks.includes('windows'))
        return { ...cur, usePreset: false, picks: nextPicks }
      const route = 'windows-sandbox' as const
      const runOptions = {
        ...cur.runOptions,
        [route]: {
          ...(cur.runOptions[route] ??
            defaultRunOptions(specs[route] ?? emptyRunSpec(route))),
          guestImage: image,
        },
      }
      return { ...cur, usePreset: false, picks: nextPicks, runOptions }
    })
  const setRun = (patchValue: Partial<SandboxRunOptions>) =>
    change((cur) => {
      const runOptions = { ...cur.runOptions }
      for (const route of optionRoutes(
        cur.tab === 'browser' ? ['browser'] : cur.picks,
      ))
        runOptions[route] = {
          ...(runOptions[route] ?? valueOf(route)),
          ...patchValue,
        }
      return { ...cur, runOptions }
    })
  const setLimit = (
    id: AnalyzerId,
    patchValue: Partial<AnalyzerOptions>,
    info: AnalyzerInfo,
  ) =>
    change((cur) => ({
      ...cur,
      analyzerOptions: {
        ...cur.analyzerOptions,
        [id]: {
          ...(cur.analyzerOptions[id] ?? info.defaultOptions),
          ...patchValue,
        },
      },
    }))
  const setPrivacy = (next: Partial<RunPrivacy>) =>
    change((cur) => {
      const privacy = { ...cur.privacy, ...next }
      // Link starts with one link to fill in (APIARY#4228).
      if (privacy.visibility === 'link' && !privacy.shareLinks?.length)
        privacy.shareLinks = [{ label: '', expiresInDays: 7 }]
      return { ...cur, privacy }
    })

  // ---- Uploads (APIARY#4222, #4223) ----------------------------------------
  const uploadDropped = async () => {
    const file = state.file
    if (!file) return
    patch({ uploadState: 'uploading', uploadError: '' })
    try {
      const upload = await uploadSample(file)
      setState((cur) =>
        cur.file === file
          ? { ...cur, upload, uploadState: 'done', edited: true }
          : cur,
      )
      // The catalog for this hash was read before the upload, when no stored file matched; read it again.
      void sample.refetch()
    } catch (e) {
      setState((cur) =>
        cur.file === file
          ? { ...cur, uploadState: 'failed', uploadError: describeError(e) }
          : cur,
      )
    }
  }
  /** An email's part as the target: an attachment (by hash) or a link. */
  const useEmailPart = (
    part: { kind: 'attachment'; sha256: string } | { kind: 'url'; url: string },
  ) =>
    change((cur) =>
      part.kind === 'url'
        ? { ...cur, kind: 'url', url: part.url }
        : { ...cur, kind: 'sample', hash: part.sha256 },
    )
  /** Uploads files one after another. Every file ends up in the collection or
   * in the failed list; none is left out silently (#682). */
  const addTools = async (files: File[]) => {
    if (files.length === 0) return
    patch({ toolsBusy: true })
    const names = new Set(state.tools.map((t) => t.name.toLowerCase()))
    const added: RunTool[] = []
    const failed: FailedTool[] = []
    const refusal = (file: File) => {
      if (names.has(file.name.toLowerCase()))
        return 'Another file in the collection has this name.'
      if (names.size >= MAX_TOOLS)
        return `The collection takes at most ${MAX_TOOLS} files.`
      if (file.size > TOOL_LIMIT_BYTES)
        return `Larger than ${TOOL_LIMIT_BYTES / 1024 ** 2} MiB.`
      return undefined
    }
    for (const file of files) {
      let why = refusal(file)
      if (!why)
        try {
          const tool = await uploadTool(file)
          // The backend may store another name than the one sent.
          if (names.has(tool.name.toLowerCase()))
            why = `Another file in the collection has the name ${tool.name}.`
          else {
            names.add(tool.name.toLowerCase())
            added.push(tool)
          }
        } catch (e) {
          why = describeError(e)
        }
      if (why) failed.push({ id: crypto.randomUUID(), file, why })
    }
    setState((cur) => ({
      ...cur,
      edited: true,
      toolsBusy: false,
      tools: [...cur.tools, ...added],
      toolsFailed: [...cur.toolsFailed, ...failed],
    }))
  }
  const dropFailedTool = (id: string) =>
    setState((cur) => ({
      ...cur,
      toolsFailed: cur.toolsFailed.filter((f) => f.id !== id),
    }))
  const retryTool = (failed: FailedTool) => {
    dropFailedTool(failed.id)
    return addTools([failed.file])
  }
  const removeTool = (sha256: string, name: string) =>
    setState((cur) => ({
      ...cur,
      edited: true,
      tools: cur.tools.filter((t) => !(t.sha256 === sha256 && t.name === name)),
    }))
  const applyAuto = () =>
    patch({
      auto: true,
      usePreset: false,
      runOptions: {},
    })
  const applyRecipe = (recipe: WorkbenchRecipe) =>
    change((cur) => {
      const wanted: PickerId[] = recipe.analyzers.flatMap((a): PickerId[] =>
        a.analyzerId === 'static'
          ? ['static']
          : a.analyzerId === 'sandbox'
            ? [selectable(rowOf(rows, 'linux')) ? 'linux' : 'windows']
            : a.analyzerId === 'ghidra' ||
                a.analyzerId === 'revdeck' ||
                a.analyzerId === 'cape'
              ? [a.analyzerId]
              : [],
      )
      const analyzerOptions = {
        ...cur.analyzerOptions,
        ...Object.fromEntries(
          recipe.analyzers.map((a) => [a.analyzerId, a.options]),
        ),
      }
      return {
        ...cur,
        usePreset: false,
        picks: sanitizePicks(wanted, rows),
        analyzerOptions,
      }
    })

  const limitOf = (
    id: AnalyzerId,
    info: AnalyzerInfo | undefined,
    setup: Setup = state,
  ): AnalyzerOptions | undefined =>
    setup.analyzerOptions[id] ?? info?.defaultOptions
  const infoOf = (id: PickerId): AnalyzerInfo | undefined =>
    rowOf(rows, id)?.info

  // ---- Presets -------------------------------------------------------------
  const presetsListing = useQuery(runPresetsQuery())
  const presets: RunPreset[] = presetsListing.data?.presets ?? []
  const prefs = presetsListing.data?.prefs ?? {
    autosave: false,
    selectedPreset: '',
  }
  const selectedPreset = presets.find((p) => p.id === prefs.selectedPreset)
  // A preset holds the options of file runs: the backend refuses the whole
  // preset for a route that opens addresses only.
  const presetRouteOptions = (): Record<string, SandboxRunOptions> =>
    Object.fromEntries(
      RUN_OPTION_ROUTES.filter((r) => specs[r]?.targets.includes('file')).map(
        (r) => [r, valueOf(r)],
      ),
    )
  const presetBody = (name: string, id?: string) => ({
    ...(id ? { id } : {}),
    name,
    routeOptions: presetRouteOptions(),
    analyzers: wireIdsOf(picks),
    privacy: state.privacy,
  })
  const applyPreset = async (id: string) => {
    const preset = presets.find((p) => p.id === id)
    if (preset) {
      setState((cur) => {
        const routeOptions = Object.fromEntries(
          Object.entries(preset.routeOptions).filter(([route]) =>
            (RUN_OPTION_ROUTES as readonly string[]).includes(route),
          ),
        )
        const stored = picksOfWire(preset.analyzers)
        const base = materialize(cur)
        return {
          ...base,
          usePreset: preset.analyzers.length > 0,
          auto: preset.analyzers.length === 0 ? cur.auto : false,
          picks: preset.analyzers.length
            ? sanitizePicks(stored, rows)
            : base.picks,
          runOptions: { ...base.runOptions, ...routeOptions },
          privacy: preset.privacy,
          edited: false,
        }
      })
    } else setState((cur) => ({ ...cur, edited: false }))
    await setPrefs.mutateAsync([
      {
        autosave: preset ? prefs.autosave : false,
        selectedPreset: preset ? id : '',
      },
    ])
  }
  // Autosave writes the selected preset after the operator edits, never on opening.
  const signature = JSON.stringify([picks, state.runOptions, state.privacy])
  // Nor while two setups are compared: the preset is neither of them.
  useEffect(() => {
    if (!state.edited || !prefs.autosave || !selectedPreset || state.comparing)
      return
    const handle = window.setTimeout(() => {
      savePreset
        .mutateAsync([presetBody(selectedPreset.name, selectedPreset.id)])
        .catch(() => undefined)
    }, 800)
    return () => window.clearTimeout(handle)
  }, [
    signature,
    state.edited,
    prefs.autosave,
    prefs.selectedPreset,
    state.comparing,
  ])
  const saveNewPreset = async () => {
    const created = await savePreset.mutateAsync([presetBody(state.presetName)])
    await setPrefs.mutateAsync([
      { autosave: prefs.autosave, selectedPreset: created.id },
    ])
    patch({ presetName: '', edited: false })
  }
  const updatePreset = async () => {
    if (!selectedPreset) return
    await savePreset.mutateAsync([
      presetBody(selectedPreset.name, selectedPreset.id),
    ])
    patch({ edited: false })
  }

  // ---- What blocks the run -------------------------------------------------
  const fieldProblems: Record<string, string> = {}
  for (const route of routes) {
    const own = valueOf(route)
    const spec = specs[route] ?? emptyRunSpec(route)
    const cl = commandLineProblem(own.commandLine, route)
    if (cl) fieldProblems.commandLine = cl
    for (const [field, message] of Object.entries(networkProblems(own, spec)))
      fieldProblems[field] = message
  }
  for (const id of picks) {
    const analyzer = analyzerIdOf(id)
    const info = infoOf(id)
    const own = analyzer ? limitOf(analyzer, info) : undefined
    if (analyzer && info && own)
      Object.assign(fieldProblems, limitProblems(analyzer, own, info))
  }
  if (!(
    Number.isInteger(state.privacy.autoDeleteDays) &&
    state.privacy.autoDeleteDays >= 0 &&
    state.privacy.autoDeleteDays <= 365
  ))
    fieldProblems.autoDelete = 'Enter a whole number from 0 to 365.'

  /** Reasons the Run button is off, first one shown. Each names what to do or the issue that brings the capability. */
  const blockers: string[] = []
  if (urlTarget) {
    if (!state.url.trim()) blockers.push('Type the address to analyze.')
    else if (!validUrl(state.url))
      blockers.push('Enter an address that starts with http:// or https://.')
    // The catalog and the request read the settled address: until it is the
    // one in the box, nothing may be submitted (#679).
    else if (urlText !== state.url.trim())
      blockers.push('Checking the address.')
    else if (sample.isError) blockers.push(describeError(sample.error))
    else if (!catalog) blockers.push('Checking the address.')
  } else if (state.kind === 'file' && !state.file)
    blockers.push('Drop a file to analyze.')
  else if (state.kind === 'file' && state.fileState === 'hashing')
    blockers.push('Reading the file.')
  else if (state.uploadState === 'uploading')
    blockers.push('Uploading the file.')
  else if (fileUnknown)
    blockers.push(
      'This file is not among the captured samples. Upload it to analyze it.',
    )
  else if (!hash) blockers.push('Pick a captured sample to analyze.')
  else if (!payload && !state.upload) blockers.push('Reading the sample.')
  if (state.tab === 'browser' && catalog && !selectable(rowOf(rows, 'browser')))
    blockers.push(
      rowOf(rows, 'browser')?.reason ||
        'The Browser-only check is not available on this host.',
    )
  if (state.toolsBusy) blockers.push('Uploading the tools.')
  else if (state.toolsFailed.length)
    blockers.push(
      `${state.toolsFailed[0].file.name} was not added. Retry or remove it under Tools collection.`,
    )
  if (state.tools.length && routes.length === 0)
    blockers.push(
      'A tools collection needs the Windows or the Linux sandbox; remove the tools or pick one.',
    )
  if (state.privacy.visibility === 'link') {
    const links = state.privacy.shareLinks ?? []
    if (links.length === 0)
      fieldProblems.shareLinks = 'Add at least one share link.'
    else if (
      links.some(
        (l) =>
          !Number.isInteger(l.expiresInDays) ||
          l.expiresInDays < 1 ||
          l.expiresInDays > 30,
      )
    )
      fieldProblems.shareLinks = 'Each link expires after 1 to 30 days.'
    else if (links.some((l) => l.label.length > 80))
      fieldProblems.shareLinks = 'Keep each label to 80 characters.'
  } else if (catalogMissing)
    blockers.push(
      'The analyzers cannot be offered: this sample’s file is no longer in the sensor store.',
    )
  else if (!catalog)
    blockers.push(
      sample.isError
        ? 'The analyzers for this sample could not be read. Pick it again.'
        : 'Reading the analyzers for this sample.',
    )
  if (catalog && picks.length === 0 && state.tab !== 'browser')
    blockers.push(
      state.auto
        ? 'Auto found nothing to run for this sample.'
        : 'Pick at least one analyzer.',
    )
  const problemCount = Object.keys(fieldProblems).length
  if (problemCount > 0)
    blockers.push(
      problemCount === 1
        ? 'One option needs fixing.'
        : `${problemCount} options need fixing.`,
    )

  /** What one setup runs, as the backend takes it. */
  const analyzersOf = (setup: Setup) => {
    const chosen = picksOf(setup)
    const wb = toWorkbench(chosen)
    const options: Partial<Record<AnalyzerId, AnalyzerOptions>> = {}
    for (const id of chosen) {
      const analyzer = analyzerIdOf(id)
      const own = analyzer ? limitOf(analyzer, infoOf(id), setup) : undefined
      if (analyzer && own && wb.analyzers.includes(analyzer))
        options[analyzer] = own
    }
    return {
      analyzers: wb.analyzers,
      options,
      runOptions: Object.fromEntries(
        optionRoutes(chosen).map((route) => [route, valueOf(route, setup)]),
      ),
      wireRoutes: wb.wireRoutes,
    }
  }
  /** What every run of this editor shares. */
  const shares = {
    hash,
    privacy:
      state.privacy.visibility === 'link'
        ? state.privacy
        : { ...state.privacy, shareLinks: undefined },
    ...(url
      ? {
          target: {
            url,
            mode:
              state.urlMode === 'download'
                ? ('download' as const)
                : ('open' as const),
          },
        }
      : {}),
    ...(state.tools.length ? { tools: state.tools } : {}),
  }

  // ---- Two setups of one target (APIARY#4674) ------------------------------
  const { comparing } = state
  const comparison: RunComparisonConfig | null = comparing && {
    ...shares,
    operationId: '',
    name: `${comparing.labels[0]} and ${comparing.labels[1]}`,
    variants: (comparing.active === 0
      ? [state, comparing.other]
      : [comparing.other, state]
    ).map((setup, i) => ({
      label: comparing.labels[i],
      ...analyzersOf(setup),
    })),
  }
  const comparisonText = JSON.stringify(comparison)
  const settledComparison = useDebouncedValue(comparisonText, 400)
  const setupBlocked = blockers.length > 0
  const check = useQuery({
    ...runComparisonCheckQuery(
      JSON.parse(settledComparison) as RunComparisonConfig,
    ),
    enabled:
      settledComparison !== 'null' &&
      settledComparison === comparisonText &&
      !setupBlocked,
    placeholderData: keepPreviousData,
  })
  // The answer on screen may still be the one for the setups before.
  const checking =
    settledComparison !== comparisonText ||
    check.isPending ||
    check.isPlaceholderData
  if (comparing && !setupBlocked) {
    if (checking && !check.isError) blockers.push('Checking both variants.')
    else if (check.isError) blockers.push(describeError(check.error))
    else if (!check.data.ok) blockers.push(...check.data.reasons)
  }
  /** Keeps this setup as A and goes on with a copy of it as B. */
  const compare = () =>
    change((cur) => ({
      ...cur,
      comparing: {
        active: 1,
        labels: ['Variant A', 'Variant B'],
        other: setupOf(cur),
      },
    }))
  const editVariant = (active: 0 | 1) =>
    setState((cur) =>
      cur.comparing && cur.comparing.active !== active
        ? {
            ...cur,
            ...cur.comparing.other,
            comparing: { ...cur.comparing, active, other: setupOf(cur) },
          }
        : cur,
    )
  const nameVariant = (label: string) =>
    setState((cur) => {
      if (!cur.comparing) return cur
      const labels: [string, string] = [...cur.comparing.labels]
      labels[cur.comparing.active] = label
      return { ...cur, comparing: { ...cur.comparing, labels } }
    })
  /** Goes on with the variant on screen alone. */
  const stopComparing = () => patch({ comparing: null })
  // One id per pair of setups: pressing again, or after an answer that got
  // lost, finds the comparison that was already made.
  const operation = useRef({ of: '', id: '' })

  const queue = async (): Promise<QueuedRun> => {
    if (comparison) {
      if (operation.current.of !== comparisonText)
        operation.current = { of: comparisonText, id: crypto.randomUUID() }
      const made = await startComparison.mutateAsync([
        { ...comparison, operationId: operation.current.id },
      ])
      const { id, name } = made.comparison
      return {
        run: null,
        reused: made.reused,
        shares: [],
        comparison: { id, name },
      }
    }
    const own = analyzersOf(state)
    let queued: {
      run: WorkbenchRun
      reused: boolean
      shares?: QueuedShare[]
    } | null = null
    if (own.analyzers.length)
      queued = (await startRun.mutateAsync([{ ...shares, ...own }])) ?? null
    return {
      run: queued?.run ?? null,
      reused: queued?.reused ?? false,
      shares: queued?.shares ?? [],
    }
  }

  return {
    state,
    patch,
    mode: state.mode,
    // target
    search: setSearch,
    /** The picker's rows do not yet answer the typed text (#685). */
    searching: search !== text || listing.isPlaceholderData,
    listing,
    targets,
    /** Why the backend refused the picker's text, for the field. */
    searchStatus: refusalStatus(listing.data),
    hash,
    payload,
    fileUnknown,
    url,
    urlTarget,
    catalogError: sample.isError ? describeError(sample.error) : undefined,
    uploadDropped,
    useEmailPart,
    addTools,
    retryTool,
    dropFailedTool,
    removeTool,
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
    os: osOfPicks(
      picks,
      picks.includes('windows')
        ? valueOf('windows-sandbox').guestImage
        : undefined,
      picks.includes('linux') ? valueOf('linux-sandbox').guestImage : undefined,
    ),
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
    fieldProblems,
    blockers,
    queue,
    // two setups
    comparing,
    comparisonCheck: comparing ? check.data : undefined,
    checking,
    /** The first answer is on its way, so its place is kept. */
    checkWaits: !setupBlocked && check.isLoading,
    compare,
    editVariant,
    nameVariant,
    stopComparing,
    busy:
      startRun.isPending || startComparison.isPending || queueAction.isPending,
    /** Changes the operator has made, so leaving asks first. */
    dirty:
      state.edited ||
      state.url !== (init.url ?? '') ||
      state.file !== (init.file ?? null) ||
      (state.kind === 'sample' && state.hash !== (init.hash ?? '')),
  }
}

export type RunEditorState = ReturnType<typeof useRunEditor>
