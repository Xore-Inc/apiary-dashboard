/**
 * The analysis-run dialog's decisions, as plain functions (APIARY #4102,
 * addenda 3 to 6): which analyzers the picker offers and why one cannot be
 * chosen, what Auto picks for a sample, which options follow the chosen
 * analyzers, and what the privacy choice must say about them.
 *
 * Nothing here decides what a route supports. Readiness, applicability and
 * every option's capability come from the backend's catalogue for the sample
 * (`AnalyzerCatalog`); this file only reads it. Where the catalogue has no
 * answer (an analyzer with no backend capability yet) the row says so and
 * names the issue that brings it.
 */
import type {
  AnalyzerCatalog,
  AnalyzerId,
  AnalyzerInfo,
  PayloadClassification,
  RouteRunSpec,
  RunPrivacy,
  SandboxRunOptions,
} from '#/data/types'

/** The picker's own ids. `linux` and `windows` are the two sandbox routes the
 * dashboard otherwise folds into `sandbox`; `statictools` and `llm` have no
 * workbench route of their own yet. */
export type PickerId =
  | 'static'
  | 'statictools'
  | 'ghidra'
  | 'revdeck'
  | 'linux'
  | 'windows'
  | 'cape'
  | 'browser'
  | 'github'
  | 'llm'

/** The backend routes whose run options the dialog edits. */
export const RUN_OPTION_ROUTES = [
  'linux-sandbox',
  'cape',
  'windows-sandbox',
  'browser-check',
] as const
export type RunOptionRoute = (typeof RUN_OPTION_ROUTES)[number]

/** Where each picker row sits in the catalogue (its wire id), when it has one. */
export const WIRE_OF: Partial<Record<PickerId, string>> = {
  static: 'deterministic',
  ghidra: 'ghidra',
  revdeck: 'revdeck',
  linux: 'linux-sandbox',
  windows: 'windows-sandbox',
  cape: 'cape',
  // APIARY#4221 and #4225: their own workbench routes.
  browser: 'browser-check',
  statictools: 'statictools',
  github: 'github',
}

export type RowState =
  | 'ready'
  | 'unavailable'
  | 'not-applicable'
  | 'included'
  | 'coming'

export interface PickerRow {
  id: PickerId
  label: string
  description: string
  group: 'static' | 'dynamic' | 'publish' | 'report'
  state: RowState
  /** Why the row cannot be chosen, or the note that goes with a ready one. */
  reason: string
  detonates: boolean
  publishes: boolean
  gpu: boolean
  info?: AnalyzerInfo & { applicable: boolean; reason?: string }
}

export const DYNAMIC: readonly PickerId[] = [
  'linux',
  'windows',
  'cape',
  'browser',
]
export const isDynamic = (id: PickerId): boolean => DYNAMIC.includes(id)

/** The issue that brings a capability the backend does not have yet. */
export const TRACKING = {
  /** The local-LLM report per run waits for the model choice (LLM benchmark #4245; #4146). */
  llm: '#4245',
  windowsRoute: '#4227',
  images: '#4182',
} as const

type CatalogRow = AnalyzerCatalog['analyzers'][number]

const LABELS: Record<
  PickerId,
  { label: string; description: string; group: PickerRow['group'] }
> = {
  static: {
    label: 'Static analysis',
    description:
      'Hashes, type, entropy, strings, IOCs and YARA. The sample is never executed.',
    group: 'static',
  },
  statictools: {
    label: 'Static tools',
    description: 'capa, FLOSS and LIEF.',
    group: 'static',
  },
  ghidra: {
    label: 'Ghidra',
    description:
      'Disassembly and decompilation, with the local advisory model.',
    group: 'static',
  },
  revdeck: {
    label: 'Rev·Deck',
    description: 'An autonomous reverse-engineering loop against Ghidra.',
    group: 'static',
  },
  linux: {
    label: 'Linux sandbox',
    description:
      'Runs the sample on an isolated Ubuntu desktop: programs under strace, documents in LibreOffice, links in Firefox or Chrome.',
    group: 'dynamic',
  },
  windows: {
    label: 'Windows sandbox',
    description: 'Runs the sample in an isolated Windows guest.',
    group: 'dynamic',
  },
  cape: {
    label: 'CAPE',
    description: 'Runs the sample in a CAPE-managed Windows guest.',
    group: 'dynamic',
  },
  browser: {
    label: 'Browser-only check',
    description:
      'Opens the link in a disposable browser in a Windows guest: redirects, headers, downloads, screenshots and network.',
    group: 'dynamic',
  },
  github: {
    label: 'GitHub analysis',
    description:
      'Publishes the sample to a public repository for third-party scanning.',
    group: 'publish',
  },
  llm: {
    label: 'Local-LLM report',
    description: 'A written summary from the local model.',
    group: 'report',
  },
}

const ORDER: PickerId[] = [
  'static',
  'statictools',
  'ghidra',
  'revdeck',
  'linux',
  'windows',
  'cape',
  'browser',
  'github',
  'llm',
]

function fromCatalog(
  id: PickerId,
  row: CatalogRow | undefined,
): Pick<
  PickerRow,
  'state' | 'reason' | 'info' | 'detonates' | 'publishes' | 'gpu'
> {
  if (!row)
    return {
      state: 'unavailable',
      reason: 'The backend does not report this analyzer.',
      detonates: false,
      publishes: id === 'github',
      gpu: false,
    }
  const flags = {
    info: row,
    detonates: row.detonates,
    publishes: !row.localOnly,
    gpu: row.gpu,
  }
  if (!row.applicable)
    return {
      state: 'not-applicable',
      reason: row.reason ?? 'Does not apply to this sample.',
      ...flags,
    }
  if (row.availability === 'unavailable')
    return {
      state: 'unavailable',
      reason: row.availabilityNote ?? row.reason ?? 'Not ready on this host.',
      ...flags,
    }
  return {
    state: 'ready',
    reason: row.availability === 'degraded' ? (row.availabilityNote ?? '') : '',
    ...flags,
  }
}

/** Every analyzer the dialog can show, in a fixed order, each with its state
 * for the sample the catalogue answered for. Without a sample (`catalog` null)
 * rows are `ready` only where the choice does not depend on the sample. */
export function pickerRows(catalog: AnalyzerCatalog | null): PickerRow[] {
  const byWire = new Map(catalog?.analyzers.map((a) => [a.wireId ?? a.id, a]))
  return ORDER.map((id) => {
    const base = {
      id,
      ...LABELS[id],
      detonates: false,
      publishes: false,
      gpu: false,
    }
    if (id === 'llm')
      return {
        ...base,
        state: 'coming',
        reason: `Waits for the model choice from the LLM benchmark (${TRACKING.llm}, #4146); the local model writes its reports on its own schedule until then.`,
      }
    const wire = WIRE_OF[id]
    if (!catalog)
      return {
        ...base,
        state: 'unavailable',
        reason: 'Pick a sample to see whether this applies.',
        detonates: isDynamic(id),
        publishes: id === 'github',
      }
    // A link opens in the guest's browser rather than running as a sample.
    const linkWords =
      catalog.classification.code === 'url' && id === 'windows'
        ? {
            description:
              'Opens the link in a browser in an isolated Windows guest.',
          }
        : catalog.classification.code === 'url' && id === 'linux'
          ? {
              description:
                'Opens the link in Firefox or Chrome on an isolated Ubuntu desktop (APIARY#4182).',
            }
          : {}
    return {
      ...base,
      ...linkWords,
      ...fromCatalog(id, wire ? byWire.get(wire) : undefined),
    }
  })
}

export const rowOf = (rows: PickerRow[], id: PickerId): PickerRow | undefined =>
  rows.find((r) => r.id === id)
export const selectable = (row: PickerRow | undefined): boolean =>
  row?.state === 'ready'

/** The picks the catalogue allows: unknown, blocked and mutually exclusive ones dropped. */
export function sanitizePicks(
  picks: PickerId[],
  rows: PickerRow[],
): PickerId[] {
  const kept = picks.filter(
    (id, i) => picks.indexOf(id) === i && selectable(rowOf(rows, id)),
  )
  // One sandbox family at a time: the run carries one `sandbox` route. The
  // Browser-only check shares the Windows guest, so it is one of them too.
  const sandbox = kept.filter(
    (id) => id === 'linux' || id === 'windows' || id === 'browser',
  )
  const dropped = new Set<PickerId>(sandbox.slice(1))
  return sandbox.length > 1 ? kept.filter((id) => !dropped.has(id)) : kept
}

/** The routes whose run options apply to these picks (the Windows sandbox since APIARY#4227). */
export function optionRoutes(picks: PickerId[]): RunOptionRoute[] {
  const routes: RunOptionRoute[] = []
  if (picks.includes('linux')) routes.push('linux-sandbox')
  if (picks.includes('cape')) routes.push('cape')
  if (picks.includes('windows')) routes.push('windows-sandbox')
  if (picks.includes('browser')) routes.push('browser-check')
  return routes
}

export const hasDynamic = (picks: PickerId[]): boolean => picks.some(isDynamic)

/** What the run create call takes for these picks: the dashboard's analyzer ids and the
 * wire route of the sandbox. GitHub is not a workbench analyzer; it is queued on its own. */
export function toWorkbench(picks: PickerId[]): {
  analyzers: AnalyzerId[]
  wireRoutes?: { sandbox: string }
  github: boolean
} {
  const analyzers: AnalyzerId[] = []
  let sandbox: string | undefined
  for (const id of picks) {
    if (id === 'static') analyzers.push('static')
    else if (id === 'ghidra') analyzers.push('ghidra')
    else if (id === 'revdeck') analyzers.push('revdeck')
    else if (id === 'cape') analyzers.push('cape')
    else if (id === 'browser') analyzers.push('browser')
    else if (id === 'statictools') analyzers.push('statictools')
    else if (id === 'linux' || id === 'windows') {
      analyzers.push('sandbox')
      sandbox = id === 'linux' ? 'linux-sandbox' : 'windows-sandbox'
    }
  }
  return {
    analyzers,
    ...(sandbox ? { wireRoutes: { sandbox } } : {}),
    github: picks.includes('github'),
  }
}

/** The wire ids a preset stores for these picks, and back. */
export const wireIdsOf = (picks: PickerId[]): string[] =>
  picks.flatMap((id) => (WIRE_OF[id] ? [WIRE_OF[id]] : []))
export const picksOfWire = (ids: string[]): PickerId[] =>
  ids.flatMap((wire) => ORDER.filter((id) => WIRE_OF[id] === wire))

// ---- Guest OS ---------------------------------------------------------------

export type OsId =
  | 'windows11'
  | 'ubuntu'
  | 'windows10'
  | 'windows7-64'
  | 'windows7-32'
  | 'server2025'
  | 'debian-arm'
  | 'android14'

export interface OsEntry {
  id: OsId
  label: string
  family: 'Windows' | 'Server' | 'Linux' | 'Android'
  bits: string
  /** The dynamic analyzers that run on this guest, in preference order. */
  routes: PickerId[]
}

export const OS_ENTRIES: OsEntry[] = [
  {
    id: 'windows11',
    label: 'Windows 11',
    family: 'Windows',
    bits: '64-bit',
    routes: ['cape', 'windows'],
  },
  {
    id: 'windows10',
    label: 'Windows 10',
    family: 'Windows',
    bits: '64-bit',
    routes: ['windows'],
  },
  {
    id: 'windows7-64',
    label: 'Windows 7',
    family: 'Windows',
    bits: '64-bit',
    routes: [],
  },
  {
    id: 'windows7-32',
    label: 'Windows 7',
    family: 'Windows',
    bits: '32-bit',
    routes: [],
  },
  {
    id: 'server2025',
    label: 'Windows Server 2025',
    family: 'Server',
    bits: '64-bit',
    routes: ['windows'],
  },
  {
    id: 'ubuntu',
    label: 'Ubuntu 26.04 LTS desktop',
    family: 'Linux',
    bits: '64-bit',
    routes: ['linux'],
  },
  {
    id: 'debian-arm',
    label: 'Debian 13 server',
    family: 'Linux',
    bits: 'ARM64',
    routes: ['linux'],
  },
  {
    id: 'android14',
    label: 'Android 14',
    family: 'Android',
    bits: '64-bit',
    routes: ['linux'],
  },
]

export interface OsOption extends OsEntry {
  disabled: boolean
  reason: string
}

/** The guests the picker offers and which of them this sample can run on. A guest
 * with no image yet is disabled with the issue that builds it; a guest whose
 * analyzers do not apply says the catalogue's reason. */
export function osOptions(rows: PickerRow[]): OsOption[] {
  return OS_ENTRIES.map((os) => {
    if (os.routes.length === 0)
      return {
        ...os,
        disabled: true,
        reason: `No image yet; guest images are built with ${TRACKING.images}.`,
      }
    const image = GUEST_IMAGE_OF_OS[os.id]
    if (
      image &&
      os.routes.length === 1 &&
      (os.routes[0] === 'windows' || os.routes[0] === 'linux')
    ) {
      // A sandbox image of its own (Windows APIARY#4227, Linux APIARY#4182): offered while the host reports it ready.
      const images = rowOf(rows, os.routes[0])?.info?.runSpec?.guestImages ?? []
      const choice = images.find((c) => c.id === image)
      if (!choice)
        return {
          ...os,
          disabled: true,
          reason: `No image yet; guest images are built with ${TRACKING.images}.`,
        }
      if (!choice.supported)
        return {
          ...os,
          disabled: true,
          reason: choice.reason || 'Not ready on this host.',
        }
    }
    const candidates = os.routes.map((id) => rowOf(rows, id))
    const open = candidates.find(selectable)
    if (open) return { ...os, disabled: false, reason: '' }
    const first =
      candidates.find((r) => r?.state === 'not-applicable') ?? candidates[0]
    return {
      ...os,
      disabled: true,
      reason: first?.reason || 'Not ready on this host.',
    }
  })
}

/** The sandbox image each guest runs on (run option `guest_image`): the Windows
 * sandbox's (APIARY#4227) and the Linux sandbox's other guests (APIARY#4182). */
export const GUEST_IMAGE_OF_OS: Partial<Record<OsId, string>> = {
  windows11: 'win11',
  windows10: 'win10',
  server2025: 'server2025',
  'debian-arm': 'debian-arm64',
  android14: 'android14',
}

/** The Linux sandbox route the guest's image belongs to, when it has one. */
export const LINUX_IMAGE_OS: Partial<Record<string, OsId>> = {
  default: 'ubuntu',
  'debian-arm64': 'debian-arm',
  android14: 'android14',
}

/** The guest the picks run on, or none when nothing dynamic is picked. On the
 * Windows sandbox the run's guest image says which Windows, on the Linux
 * sandbox which Linux guest. */
export function osOfPicks(
  picks: PickerId[],
  windowsImage?: string,
  linuxImage?: string,
): OsId | undefined {
  if (picks.includes('linux'))
    return LINUX_IMAGE_OS[linuxImage ?? 'default'] ?? 'ubuntu'
  if (
    (picks.includes('windows') || picks.includes('browser')) &&
    !picks.includes('cape')
  ) {
    const os = (
      Object.entries(GUEST_IMAGE_OF_OS) as Array<[OsId, string]>
    ).find(([, image]) => image === windowsImage)?.[0]
    return os ?? 'windows11'
  }
  if (picks.includes('cape') || picks.includes('windows')) return 'windows11'
  return undefined
}

/** Picks after the guest changes: the other family's sandbox routes go, and the
 * new guest's first ready route comes in. */
export function withOs(
  picks: PickerId[],
  os: OsId,
  rows: PickerRow[],
): PickerId[] {
  const entry = OS_ENTRIES.find((o) => o.id === os)
  if (!entry) return picks
  const rest = picks.filter((id) => !isDynamic(id))
  const route = entry.routes.find((id) => selectable(rowOf(rows, id)))
  return route ? [...rest, route] : rest
}

// ---- Auto -------------------------------------------------------------------

export interface AutoPlan {
  picks: PickerId[]
  /** One line per decision, in the order the dialog shows them. */
  reasons: string[]
  /** What Auto set on top of each route's defaults. */
  options: Partial<Record<RunOptionRoute, Partial<SandboxRunOptions>>>
}

type Classified = Pick<
  PayloadClassification,
  'platform' | 'category' | 'dynamic'
> & { truncated?: boolean; label?: string }

const NOUN: Partial<Record<PickerId, string>> = {
  static: 'Static analysis',
  ghidra: 'Ghidra',
  cape: 'CAPE',
  windows: 'the Windows sandbox',
  linux: 'the Linux sandbox',
}

/** Auto's choice for a sample (addendum 6): a Windows executable gets static analysis,
 * Ghidra and CAPE; an ELF gets static analysis, Ghidra and the Linux sandbox; a truncated
 * capture, which cannot run, gets static analysis only. A choice the catalogue says is not
 * ready is left out and the reason is given. */
export function autoPlan(
  rows: PickerRow[],
  sample: Classified | null,
): AutoPlan {
  if (!sample)
    return {
      picks: [],
      reasons: ['Pick a sample and Auto chooses what to run.'],
      options: {},
    }
  const reasons: string[] = []
  const picks: PickerId[] = []
  const take = (id: PickerId, why: string) => {
    const row = rowOf(rows, id)
    if (selectable(row)) {
      picks.push(id)
      reasons.push(why)
    } else
      reasons.push(
        `${NOUN[id] ?? row?.label ?? id} left out: ${row?.reason || 'not ready'}`,
      )
  }
  // APIARY#4221: a link has no file: it opens in a browser in the Windows sandbox.
  if ((sample.category as string) === 'url') {
    if (selectable(rowOf(rows, 'windows')))
      take('windows', 'A link: it opens in a browser in a Windows guest.')
    else take('linux', 'A link: it opens in a browser on the Ubuntu desktop.')
    return { picks, reasons, options: {} }
  }
  take('static', 'Static analysis runs on every sample.')
  if (sample.truncated) {
    reasons.push(
      'The capture is truncated, so it cannot run: static analysis only.',
    )
    return { picks, reasons, options: {} }
  }
  const ghidra = rowOf(rows, 'ghidra')
  const codeLike = ghidra !== undefined && ghidra.state !== 'not-applicable'
  if (codeLike) take('ghidra', 'A code image: Ghidra reads its disassembly.')
  if (sample.dynamic) {
    const windows = sample.platform === 'Windows'
    const order: PickerId[] = windows ? ['cape', 'windows'] : ['linux']
    const route = order.find((id) => selectable(rowOf(rows, id)))
    const document = (sample.category as string) === 'document'
    if (route)
      take(
        route,
        windows
          ? 'A Windows executable: it runs in CAPE.'
          : document
            ? 'A document: it opens in LibreOffice on the Linux desktop.'
            : 'A Linux executable: it runs in the Linux sandbox.',
      )
    else take(order[0], '')
  } else
    reasons.push('It does not run on a guest here, so there is no sandbox run.')
  const options: AutoPlan['options'] = {}
  for (const route of optionRoutes(picks)) {
    const spec = rowOf(
      rows,
      route === 'cape'
        ? 'cape'
        : route === 'windows-sandbox'
          ? 'windows'
          : 'linux',
    )?.info?.runSpec
    if (spec?.interactivity.some((c) => c.id === 'automated' && c.supported))
      options[route] = { interactivity: 'automated' }
  }
  if (Object.keys(options).length)
    reasons.push(
      'Options: the route defaults, with automated interaction where the route has it.',
    )
  return { picks, reasons, options }
}

// ---- Options that follow the analyzers -------------------------------------

export const RUN_ROUTE_NOUN: Record<RunOptionRoute, string> = {
  'linux-sandbox': 'Linux sandbox',
  cape: 'CAPE',
  'windows-sandbox': 'Windows sandbox',
  'browser-check': 'Browser-only check',
}

/** The spec the shared option controls read: with one dynamic route, that route's own; with
 * two, what both honour (a capability is on only where every route has it, and then says
 * which route does not). Durations narrow to the range both accept. */
export function scopedSpec(
  specs: Partial<Record<RunOptionRoute, RouteRunSpec>>,
  routes: RunOptionRoute[],
): RouteRunSpec | undefined {
  const list = routes.flatMap((r) =>
    specs[r] ? [{ route: r, spec: specs[r] }] : [],
  )
  if (list.length === 0) return undefined
  if (list.length === 1) return list[0].spec
  const options = new Set(
    list.flatMap(({ spec }) => Object.keys(spec.capabilities)),
  )
  const capabilities: RouteRunSpec['capabilities'] = {}
  for (const option of options) {
    const listed = (spec: RouteRunSpec) =>
      option in spec.capabilities ? spec.capabilities[option] : undefined
    const missing = list.find(({ spec }) => !listed(spec)?.supported)
    capabilities[option] = missing
      ? {
          supported: false,
          reason: `${RUN_ROUTE_NOUN[missing.route]}: ${listed(missing.spec)?.reason || 'not listed.'}`,
        }
      : { supported: true, reason: '' }
  }
  const choices = (
    pick: (s: RouteRunSpec) => RouteRunSpec['startLocations'],
  ) => {
    const first = pick(list[0].spec)
    return first.map((c) => {
      const others = list
        .slice(1)
        .map(({ spec }) => pick(spec).find((o) => o.id === c.id))
      const bad = [c, ...others].findIndex((o) => !o?.supported)
      return {
        ...c,
        supported: bad === -1,
        reason:
          bad === -1
            ? ''
            : [c, ...others][bad]?.reason ||
              `${RUN_ROUTE_NOUN[list[bad].route]} does not offer this.`,
      }
    })
  }
  const max = Math.min(...list.map(({ spec }) => spec.durationMaxSeconds))
  const min = Math.max(...list.map(({ spec }) => spec.durationMinSeconds))
  return {
    route: list.map(({ route }) => route).join('+'),
    durationDefaultSeconds: Math.min(
      max,
      Math.max(
        min,
        Math.min(...list.map(({ spec }) => spec.durationDefaultSeconds)),
      ),
    ),
    durationMaxSeconds: max,
    durationMinSeconds: min,
    capabilities,
    startLocations: choices((s) => s.startLocations),
    interactivity: choices((s) => s.interactivity),
    locales: choices((s) => s.locales),
    commandLinePeOnly: list.some(({ spec }) => spec.commandLinePeOnly),
    networkModes: choices((s) => s.networkModes),
    torCountries: choices((s) => s.torCountries),
    guestImages: choices((s) => s.guestImages),
    targets: list[0].spec.targets.filter((t) =>
      list.every(({ spec }) => spec.targets.includes(t)),
    ),
    browsers: choices((s) => s.browsers),
    softwareSets: choices((s) => s.softwareSets),
    inventory: list[0].spec.inventory,
    control: {
      modes: choices((s) => s.control.modes),
      extendMaxSeconds: Math.min(
        ...list.map(({ spec }) => spec.control.extendMaxSeconds),
      ),
      idleFallbackDefaultSeconds:
        list[0].spec.control.idleFallbackDefaultSeconds,
      rebootReason: list[0].spec.control.rebootReason,
    },
  }
}

// ---- Privacy follows the analyzers -----------------------------------------

export const GITHUB_REPOSITORY = 'Xore/Honeypot'

export interface PrivacyNotice {
  /** The analyzers whose effect reaches beyond the run's own visibility. */
  publishes: boolean
  /** What happens, in plain words. */
  effect: string
  /** Set when the chosen visibility says private and an analyzer publishes: needs an explicit yes. */
  conflict: string | undefined
}

const VISIBILITY_WORD: Record<RunPrivacy['visibility'], string> = {
  only_me: 'Only me',
  team: 'Team',
  link: 'Link',
}

/** What the picked analyzers do to the run's privacy. GitHub analysis uploads the sample, password-protected, to a public
 * repository; its results and the rules generated from it become public there, and the
 * archive is removed once the upload succeeded. Any visibility the dialog offers is narrower than
 * that, so the choice always needs an explicit yes. */
export function privacyNotice(
  picks: PickerId[],
  privacy: RunPrivacy,
): PrivacyNotice {
  if (!picks.includes('github'))
    return { publishes: false, effect: '', conflict: undefined }
  return {
    publishes: true,
    effect: `GitHub analysis uploads the sample, password-protected, to the public repository ${GITHUB_REPOSITORY}. The scan results and the rules generated from it become public there; the archive is removed after the upload succeeds.`,
    conflict: `You chose “${VISIBILITY_WORD[privacy.visibility]}” for this run, but GitHub analysis makes its results public in ${GITHUB_REPOSITORY}. Confirm to publish, or untick GitHub analysis.`,
  }
}

/** The one-line visibility summary under the Simple/Pro switch. */
export function visibilitySummary(
  picks: PickerId[],
  privacy: RunPrivacy,
): string {
  const links = privacy.shareLinks?.length ?? 0
  const who =
    privacy.visibility === 'team'
      ? 'Visible to the team'
      : privacy.visibility === 'link'
        ? `Visible to you and admins, and through ${links} share ${links === 1 ? 'link' : 'links'} with an access code`
        : 'Visible to you and admins'
  const keep =
    privacy.autoDeleteDays === 0
      ? 'kept until deleted'
      : `deleted after ${privacy.autoDeleteDays} ${privacy.autoDeleteDays === 1 ? 'day' : 'days'}`
  return `${who}, ${keep}${picks.includes('github') ? '. GitHub results are public.' : '.'}`
}
