import { describe, expect, it } from 'vitest'
import type {
  AnalyzerCatalog,
  PayloadClassification,
  RouteRunSpec,
} from '#/data/types'
import {
  autoPlan,
  optionRoutes,
  osOptions,
  osOfPicks,
  picksOfWire,
  pickerRows,
  privacyNotice,
  sanitizePicks,
  scopedSpec,
  toWorkbench,
  visibilitySummary,
  withOs,
  wireIdsOf,
} from './runPlan'

const opts = { timeoutSeconds: 60, maxQueueAgeSeconds: 60, retryLimit: 0 }
const schema = {
  timeoutMinSeconds: 5,
  timeoutMaxSeconds: 300,
  queueAgeMinSeconds: 10,
  queueAgeMaxSeconds: 86400,
  retryLimitMax: 3,
}

function spec(route: string, over: Partial<RouteRunSpec> = {}): RouteRunSpec {
  return {
    route,
    durationDefaultSeconds: 120,
    durationMaxSeconds: 300,
    durationMinSeconds: 30,
    capabilities: {
      duration: { supported: true, reason: '' },
      elevate: {
        supported: route === 'linux-sandbox',
        reason:
          route === 'linux-sandbox' ? '' : 'CAPE has no per-run elevation.',
      },
    },
    startLocations: [
      { id: 'appdata', label: 'AppData', supported: true, reason: '' },
    ],
    interactivity:
      route === 'cape'
        ? [{ id: 'automated', label: 'Automated', supported: true, reason: '' }]
        : [
            {
              id: 'default',
              label: 'Not available',
              supported: false,
              reason: 'none',
            },
          ],
    locales: [],
    commandLinePeOnly: route === 'cape',
    networkModes: [],
    torCountries: [],
    guestImages: [],
    targets: ['file'],
    browsers: [],
    softwareSets: [],
    inventory: {},
    control: {
      modes: [],
      extendMaxSeconds: 0,
      idleFallbackDefaultSeconds: 120,
      rebootReason: '',
    },
    ...over,
  }
}

type Row = AnalyzerCatalog['analyzers'][number]
const row = (
  wireId: string,
  over: Partial<Row> = {},
  runSpec?: RouteRunSpec,
): Row => ({
  id: wireId === 'deterministic' ? 'static' : (wireId as Row['id']),
  wireId,
  label: wireId,
  description: wireId,
  gpu: false,
  acceptedKinds: [],
  availability: 'available',
  requiredRole: 'admin',
  detonates: ['linux-sandbox', 'windows-sandbox', 'cape'].includes(wireId),
  localOnly: wireId !== 'github',
  requiresOptIn: false,
  defaultOptions: opts,
  optionSchema: schema,
  applicable: true,
  ...(runSpec ? { runSpec } : {}),
  ...over,
})

const NO = 'payload is not compatible with the route'
function catalog(
  c: Partial<PayloadClassification>,
  over: Record<string, Partial<Row>> = {},
): AnalyzerCatalog {
  const classification: PayloadClassification = {
    code: 'x',
    label: 'x',
    platform: 'Linux',
    category: 'executable',
    analysisPath: 'x',
    dynamic: true,
    truncated: false,
    ...c,
  }
  const win = classification.dynamic && classification.platform === 'Windows'
  const lin = classification.dynamic && classification.platform !== 'Windows'
  const code = classification.category === 'executable'
  return {
    classification,
    analyzers: [
      row('deterministic', over.deterministic),
      row('ghidra', {
        applicable: code,
        reason: code ? 'ready' : NO,
        ...over.ghidra,
      }),
      row('revdeck', { applicable: code, ...over.revdeck }),
      row(
        'linux-sandbox',
        {
          applicable: lin,
          reason: lin ? 'ready' : NO,
          ...over['linux-sandbox'],
        },
        spec('linux-sandbox'),
      ),
      row(
        'windows-sandbox',
        {
          applicable: win,
          reason: win ? 'ready' : NO,
          ...over['windows-sandbox'],
        },
        spec('windows-sandbox'),
      ),
      row(
        'cape',
        { applicable: win, reason: win ? 'ready' : NO, ...over.cape },
        spec('cape'),
      ),
      row('statictools', {
        applicable: code,
        reason: code ? 'ready' : NO,
        ...over.statictools,
      }),
      row(
        'browser-check',
        {
          applicable: false,
          reason: 'the Browser-only check opens a URL; it does not take a file',
          ...over['browser-check'],
        },
        spec('browser-check'),
      ),
      row('github', over.github),
    ],
  }
}

const rowsFor = (c: AnalyzerCatalog) => pickerRows(c)

describe('the analyzer picker rows', () => {
  it('lists every analyzer in a fixed order, with readiness from the catalog', () => {
    const rows = rowsFor(
      catalog(
        { platform: 'Windows' },
        {
          cape: {
            availability: 'unavailable',
            availabilityNote: 'guest is down',
          },
        },
      ),
    )
    expect(rows.map((r) => r.id)).toEqual([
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
    ])
    expect(rows.find((r) => r.id === 'cape')).toMatchObject({
      state: 'unavailable',
      reason: 'guest is down',
    })
    expect(rows.find((r) => r.id === 'linux')).toMatchObject({
      state: 'not-applicable',
      reason: NO,
    })
    expect(rows.find((r) => r.id === 'github')).toMatchObject({
      state: 'ready',
      publishes: true,
    })
  })

  it('offers static tools on their own from the catalog, and keeps the local-LLM report waiting for the benchmark', () => {
    const rows = rowsFor(catalog({}))
    expect(rows.find((r) => r.id === 'statictools')?.state).toBe('ready')
    expect(toWorkbench(['statictools']).analyzers).toEqual(['statictools'])
    const llm = rows.find((r) => r.id === 'llm')
    expect(llm?.state).toBe('coming')
    expect(llm?.reason).toContain('#4245')
    expect(rows.find((r) => r.id === 'browser')).toMatchObject({
      state: 'not-applicable',
    })
  })

  it('sends a link to the Windows sandbox under Auto, and the Browser-only check as its own route', () => {
    const url = catalog(
      { category: 'url' as PayloadClassification['category'], platform: 'Any' },
      {
        'windows-sandbox': { applicable: true, reason: 'ready' },
        'browser-check': { applicable: true, reason: 'ready' },
      },
    )
    const rows = rowsFor(url)
    expect(autoPlan(rows, url.classification).picks).toEqual(['windows'])
    expect(optionRoutes(['browser'])).toEqual(['browser-check'])
    expect(toWorkbench(['browser']).analyzers).toEqual(['browser'])
    expect(sanitizePicks(['windows', 'browser'], rows)).toEqual(['windows'])
  })

  it('says the backend does not report an analyzer the catalog lacks, instead of calling it ready', () => {
    const c = catalog({})
    c.analyzers = c.analyzers.filter((a) => a.wireId !== 'github')
    expect(pickerRows(c).find((r) => r.id === 'github')).toMatchObject({
      state: 'unavailable',
    })
  })

  it('only keeps picks the catalog allows, and one sandbox family', () => {
    const rows = rowsFor(catalog({ platform: 'Windows' }))
    expect(
      sanitizePicks(['static', 'linux', 'cape', 'cape', 'llm'], rows),
    ).toEqual(['static', 'cape'])
    expect(
      sanitizePicks(
        ['linux', 'windows'],
        rowsFor(catalog({ platform: 'Windows' })),
      ),
    ).toEqual(['windows'])
  })
})

describe('Auto (addendum 6)', () => {
  it('picks static, Ghidra and CAPE for a PE', () => {
    const c = catalog({ platform: 'Windows', code: 'pe', label: 'PE' })
    const plan = autoPlan(rowsFor(c), c.classification)
    expect(plan.picks).toEqual(['static', 'ghidra', 'cape'])
    expect(plan.options.cape).toEqual({ interactivity: 'automated' })
  })

  it('picks static, Ghidra and the Linux sandbox for an ELF', () => {
    const c = catalog({ platform: 'Linux', code: 'elf64', label: 'ELF' })
    const plan = autoPlan(rowsFor(c), c.classification)
    expect(plan.picks).toEqual(['static', 'ghidra', 'linux'])
  })

  it('picks static only for a truncated capture, which cannot run', () => {
    const c = catalog({ platform: 'Linux', dynamic: false, truncated: true })
    const plan = autoPlan(rowsFor(c), c.classification)
    expect(plan.picks).toEqual(['static'])
    expect(plan.reasons.join(' ')).toContain('truncated')
  })

  it('leaves out a route that is not ready and says why', () => {
    const c = catalog(
      { platform: 'Windows' },
      {
        cape: {
          availability: 'unavailable',
          availabilityNote: 'CAPE spool is not configured',
        },
      },
    )
    const plan = autoPlan(rowsFor(c), c.classification)
    expect(plan.picks).toEqual(['static', 'ghidra', 'windows'])
  })

  it('names the route it left out when nothing dynamic is ready', () => {
    const c = catalog(
      { platform: 'Linux' },
      {
        'linux-sandbox': {
          availability: 'unavailable',
          availabilityNote: 'guest is down',
        },
      },
    )
    const plan = autoPlan(rowsFor(c), c.classification)
    expect(plan.picks).toEqual(['static', 'ghidra'])
    expect(plan.reasons.join(' ')).toContain('guest is down')
  })

  it('never picks the GitHub analysis, which publishes', () => {
    for (const platform of ['Windows', 'Linux']) {
      const c = catalog({ platform })
      expect(autoPlan(rowsFor(c), c.classification).picks).not.toContain(
        'github',
      )
    }
  })

  it('asks for a sample first', () => {
    expect(autoPlan(rowsFor(catalog({})), null).picks).toEqual([])
  })
})

describe('options follow the analyzers', () => {
  it('has sandbox options only with a route that takes them', () => {
    expect(optionRoutes(['static', 'ghidra'])).toEqual([])
    expect(optionRoutes(['static', 'cape'])).toEqual(['cape'])
    expect(optionRoutes(['linux'])).toEqual(['linux-sandbox'])
    // APIARY#4227: the Windows sandbox takes run options too.
    expect(optionRoutes(['windows'])).toEqual(['windows-sandbox'])
  })

  it('maps the Windows guests to the Windows sandbox images (APIARY#4227)', () => {
    expect(osOfPicks(['windows'], 'win10')).toBe('windows10')
    expect(osOfPicks(['windows'], 'server2025')).toBe('server2025')
    expect(osOfPicks(['windows'], 'win11')).toBe('windows11')
    expect(osOfPicks(['windows'])).toBe('windows11')
    expect(osOfPicks(['cape'])).toBe('windows11')
  })

  it('scopes to the one route chosen', () => {
    const specs = { 'linux-sandbox': spec('linux-sandbox'), cape: spec('cape') }
    expect(scopedSpec(specs, ['cape'])?.capabilities.elevate.supported).toBe(
      false,
    )
    expect(scopedSpec(specs, [])).toBeUndefined()
  })

  it('narrows to what both routes honour, naming the route that cannot', () => {
    const both = scopedSpec(
      { 'linux-sandbox': spec('linux-sandbox'), cape: spec('cape') },
      ['linux-sandbox', 'cape'],
    )
    expect(both?.capabilities.duration.supported).toBe(true)
    expect(both?.capabilities.elevate).toMatchObject({ supported: false })
    expect(both?.capabilities.elevate.reason).toContain('CAPE: ')
  })

  it('maps picks to the run create call, with GitHub kept out of it', () => {
    expect(toWorkbench(['static', 'linux', 'github'])).toEqual({
      analyzers: ['static', 'sandbox'],
      wireRoutes: { sandbox: 'linux-sandbox' },
      github: true,
    })
    expect(toWorkbench(['cape'])).toEqual({
      analyzers: ['cape'],
      github: false,
    })
  })

  it('round-trips a preset through the wire ids', () => {
    const picks = ['static', 'ghidra', 'cape', 'github'] as const
    expect(wireIdsOf([...picks])).toEqual([
      'deterministic',
      'ghidra',
      'cape',
      'github',
    ])
    expect(picksOfWire(wireIdsOf([...picks]))).toEqual([...picks])
  })
})

describe('the guest OS', () => {
  it('offers a guest only where its analyzers apply, with the reason otherwise', () => {
    const options = osOptions(rowsFor(catalog({ platform: 'Windows' })))
    expect(options.find((o) => o.id === 'windows11')?.disabled).toBe(false)
    expect(options.find((o) => o.id === 'ubuntu')).toMatchObject({
      disabled: true,
      reason: NO,
    })
  })

  it('disables a guest with no image yet, naming the issue that builds it', () => {
    const win7 = osOptions(rowsFor(catalog({}))).find(
      (o) => o.id === 'windows7-64',
    )
    expect(win7).toMatchObject({ disabled: true })
    expect(win7?.reason).toContain('#4182')
  })

  it('maps the Linux sandbox guest images to their guests (APIARY#4182)', () => {
    expect(osOfPicks(['linux'], undefined, 'debian-arm64')).toBe('debian-arm')
    expect(osOfPicks(['linux'], undefined, 'android14')).toBe('android14')
    expect(osOfPicks(['linux'], undefined, 'default')).toBe('ubuntu')
    expect(osOfPicks(['linux'])).toBe('ubuntu')
  })

  it('moves the dynamic picks with the guest and leaves the static ones', () => {
    const rows = rowsFor(catalog({ platform: 'Windows' }))
    expect(withOs(['static', 'ghidra', 'cape'], 'windows11', rows)).toEqual([
      'static',
      'ghidra',
      'cape',
    ])
    expect(osOfPicks(['static', 'cape'])).toBe('windows11')
    expect(osOfPicks(['static'])).toBeUndefined()
    expect(osOfPicks(['linux'])).toBe('ubuntu')
  })
})

describe('privacy follows the analyzers', () => {
  const priv = { visibility: 'only_me' as const, autoDeleteDays: 0 }

  it('says nothing when no analyzer publishes', () => {
    expect(privacyNotice(['static', 'cape'], priv)).toMatchObject({
      publishes: false,
      conflict: undefined,
    })
  })

  it('states the public upload plainly and conflicts with Only me', () => {
    const n = privacyNotice(['static', 'github'], priv)
    expect(n.publishes).toBe(true)
    expect(n.effect).toContain('public repository Xore/Honeypot')
    expect(n.effect).toContain('password-protected')
    expect(n.effect).toContain('generated from it become public')
    expect(n.effect).toContain('removed after the upload succeeds')
    expect(n.conflict).toContain('Only me')
  })

  it('conflicts with Team too, because every visibility offered is narrower than public', () => {
    expect(
      privacyNotice(['github'], { ...priv, visibility: 'team' }).conflict,
    ).toContain('Team')
  })

  it('summarizes visibility and retention in one line', () => {
    expect(visibilitySummary(['static'], priv)).toBe(
      'Visible to you and admins, kept until deleted.',
    )
    expect(
      visibilitySummary(['github'], { visibility: 'team', autoDeleteDays: 7 }),
    ).toBe(
      'Visible to the team, deleted after 7 days. GitHub results are public.',
    )
  })
})
