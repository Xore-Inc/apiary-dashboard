/**
 * Launch an analysis run: pick a captured sample, pick analyzers, set the
 * options each of them takes, and queue it. Used by Analysis results, Captured
 * payloads, and a payload's own page (which opens it with its hash).
 *
 * The analyzers, their default options and the bounds each option must fall
 * within all come from the backend's catalogue for the picked sample.
 */
import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Selector } from '@astryxdesign/core/Selector'
import { Spinner } from '@astryxdesign/core/Spinner'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { analysisResultsQuery, analyzerCatalogQuery, payloadAnalysisQuery, payloadsQuery, runPresetsQuery } from '#/data/resources'
import { saveRunPresetWrite, setRunPresetPrefsWrite, startAnalysisRunWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
import type { AnalysisRunConfig, AnalyzerId, AnalyzerInfo, AnalyzerOptions, RunPrivacy, SandboxRunOptions, WorkbenchRecipe, WorkbenchRun } from '#/data/types'
import { RUN_OPTION_ROUTES, ROUTE_NOUN, RunPresetBar, RunPrivacyStep, SandboxRunOptionsStep, capability, commandLineProblem, defaultRunOptions } from './RunOptionsSteps'
import type { RunOptionRoute } from './RunOptionsSteps'
import { formatNumber } from '#/lib/format'
import { FilterSelect } from '../FilterSelect'
import { WizardDialog, statusOf } from '../WizardDialog'

/** Private until the operator says otherwise: only the owner and admins. */
const DEFAULT_PRIVACY: RunPrivacy = { visibility: 'only_me', autoDeleteDays: 0 }

/** The workbench's analyzers the dialog starts with. YARA is not one of them:
 * the backend runs it inside the deterministic analysis (`static`), so a
 * `yara` selection has no catalog row, no options and no wire id (#454). */
function defaults(hash: string): AnalysisRunConfig {
  return { hash, analyzers: ['static'], options: {}, runOptions: {}, privacy: DEFAULT_PRIVACY }
}

/** The dialog's analyzer id for each sandbox route the run options cover. */
const ANALYZER_FOR_ROUTE: Record<RunOptionRoute, AnalyzerId> = { 'linux-sandbox': 'sandbox', cape: 'cape' }

const ANALYZER_NOUN: Record<AnalyzerId, string> = { static: 'Static analysis', yara: 'YARA', sandbox: 'Linux sandbox', cape: 'CAPE (Windows)', ghidra: 'Ghidra', revdeck: 'RevDeck', github: 'GitHub scanners' }

/** A recipe's options for the analyzers it runs, over the rest of the config. */
/** An analyzer can be queued only when it applies to this sample and the host probe says it is ready (#4031). */
function runnable(a: { applicable: boolean; availability: string } | undefined): boolean {
  return Boolean(a?.applicable) && a?.availability !== 'unavailable'
}

/** Why a row cannot be picked: the sample is incompatible, or the route is not ready (its reason, not a generic one). */
function blockedReason(a: { applicable: boolean; availability: string; availabilityNote?: string; reason?: string }): string | undefined {
  if (!a.applicable) return a.reason
  if (a.availability === 'unavailable') return a.availabilityNote ?? a.reason ?? 'Not ready on this host.'
  return undefined
}

function fromRecipe(config: AnalysisRunConfig, recipe: WorkbenchRecipe, applicable: (id: AnalyzerId) => boolean): AnalysisRunConfig {
  const picked = recipe.analyzers.filter((a) => applicable(a.analyzerId))
  return { ...config, analyzers: picked.map((a) => a.analyzerId), options: { ...config.options, ...Object.fromEntries(picked.map((a) => [a.analyzerId, a.options])) } }
}

const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max

/** Messages for the options that fall outside the backend's bounds, keyed by
 * the field they sit under. */
function optionProblems(id: AnalyzerId, own: AnalyzerOptions, info: AnalyzerInfo): Record<string, string> {
  const s = info.optionSchema
  const problems: Record<string, string> = {}
  if (!inRange(own.timeoutSeconds, s.timeoutMinSeconds, s.timeoutMaxSeconds)) problems[`${id}.timeout`] = `Enter a whole number from ${formatNumber(s.timeoutMinSeconds)} to ${formatNumber(s.timeoutMaxSeconds)}.`
  if (!inRange(own.maxQueueAgeSeconds, s.queueAgeMinSeconds, s.queueAgeMaxSeconds)) problems[`${id}.queueAge`] = `Enter a whole number from ${formatNumber(s.queueAgeMinSeconds)} to ${formatNumber(s.queueAgeMaxSeconds)}.`
  if (!inRange(own.retryLimit, 0, s.retryLimitMax)) problems[`${id}.retry`] = `Enter a whole number from 0 to ${s.retryLimitMax}.`
  return problems
}

const size = (bytes: number) => (bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`)

type AnalysisRunDialogProps = { isOpen: boolean; onOpenChange: (open: boolean) => void; initialHash?: string; onQueued?: (queued: { run: WorkbenchRun; reused: boolean }) => void }

/** Renders nothing while closed. Pages mount this dialog whether or not it is
 * open (the payload index does), and its queries answer from the cache only
 * on the client, so a closed dialog that read them would render differently
 * from the server and fail hydration. The dialog's state and data start with
 * each opening, which is what its reset on open did anyway. */
export function AnalysisRunDialog(props: AnalysisRunDialogProps) {
  if (!props.isOpen) return null
  return <OpenAnalysisRunDialog {...props} />
}

function OpenAnalysisRunDialog({ isOpen, onOpenChange, initialHash, onQueued }: AnalysisRunDialogProps) {
  // Queuing invalidates the workbench and the payload's analysis reads (data/writes.ts).
  const startRun = useDataMutation(startAnalysisRunWrite())
  const [config, setConfig] = useState<AnalysisRunConfig>(() => defaults(initialHash ?? ''))

  // The picker searches the whole inventory as the operator types. The text
  // is debounced, and an empty search is the payload page's own list.
  const [search, setSearch] = useState('')
  const text = useDebouncedValue(search, 250)
  const listing = useQuery({ ...(text ? payloadsQuery(text) : payloadsQuery()), enabled: isOpen, placeholderData: keepPreviousData })
  const listed = listing.data?.payloads ?? []
  const listedHit = listed.find((p) => p.hash === config.hash)
  // A payload the list does not show (a deep link, or one outside the search)
  // is resolved by its own read, so it always validates.
  const resolved = useQuery({ ...payloadAnalysisQuery(config.hash), enabled: isOpen && Boolean(config.hash) && listing.isSuccess && !listedHit })
  const payload = listedHit ?? resolved.data?.payload
  const recipes = useQuery({ ...analysisResultsQuery(), enabled: isOpen }).data?.recipes ?? []

  // Which analyzers apply to the picked sample, and why not: the backend's
  // answer for that sample.
  const sample = useQuery({ ...analyzerCatalogQuery(config.hash), enabled: isOpen && Boolean(config.hash) })
  const forSample = config.hash ? (sample.data ?? null) : null
  // Drop what the picked sample cannot take.
  useEffect(() => {
    if (forSample) setConfig((cur) => ({ ...cur, analyzers: cur.analyzers.filter((id) => runnable(forSample.analyzers.find((a) => a.id === id))) }))
  }, [forSample])
  // The dashboard's analyzer ids fold the three sandbox routes into 'sandbox'. The
  // dialog offers only the row that applies to this sample, and queues that row's
  // backend route (#4102): a Linux pick must never queue a Windows route.
  const sandboxRows = forSample?.analyzers.filter((a) => a.id === 'sandbox') ?? []
  const sandboxRow = sandboxRows.find((a) => a.applicable) ?? sandboxRows.at(0)
  const sandboxWire = sandboxRow?.wireId
  const infoOf = (id: AnalyzerId) => (id === 'sandbox' ? sandboxRow : forSample?.analyzers.find((a) => a.id === id))
  // What the operator can see and the backend takes: a selection with no runnable
  // catalog row is never sent (it would be an invisible, unknown analyzer, #454).
  const chosen = config.analyzers.filter((id) => runnable(infoOf(id)))

  // #4102: run options for the sandbox routes, and the presets that hold them.
  const [mode, setMode] = useState<'simple' | 'pro'>('simple')
  const [presetName, setPresetName] = useState('')
  const [edited, setEdited] = useState(false)
  const presetsListing = useQuery({ ...runPresetsQuery(), enabled: isOpen })
  const presets = presetsListing.data?.presets ?? []
  const prefs = presetsListing.data?.prefs ?? { autosave: false, selectedPreset: '' }
  const savePreset = useDataMutation(saveRunPresetWrite())
  const setPrefs = useDataMutation(setRunPresetPrefsWrite())
  const privacy = config.privacy ?? DEFAULT_PRIVACY
  const specOf = (route: RunOptionRoute) => (route === 'cape' ? infoOf('cape')?.runSpec : sandboxWire === route ? sandboxRow?.runSpec : undefined)
  const picked = RUN_OPTION_ROUTES.filter((route) => config.analyzers.includes(ANALYZER_FOR_ROUTE[route]) && specOf(route) !== undefined)
  const specsPicked = Object.fromEntries(picked.map((route) => [route, specOf(route)])) as Partial<Record<RunOptionRoute, NonNullable<ReturnType<typeof specOf>>>>
  const runValueOf = (route: RunOptionRoute): SandboxRunOptions => config.runOptions?.[route] ?? defaultRunOptions(specOf(route) ?? { route, durationDefaultSeconds: 120, durationMaxSeconds: 120, durationMinSeconds: 30, capabilities: {}, startLocations: [], interactivity: [], locales: [], commandLinePeOnly: false })
  const setRunValue = (route: RunOptionRoute, patch: Partial<SandboxRunOptions>) => {
    setEdited(true)
    setConfig((c) => ({ ...c, runOptions: { ...c.runOptions, [route]: { ...runValueOf(route), ...patch } } }))
  }
  const setPrivacy = (patch: Partial<RunPrivacy>) => {
    setEdited(true)
    setConfig((c) => ({ ...c, privacy: { ...(c.privacy ?? DEFAULT_PRIVACY), ...patch } }))
  }
  /** Every sandbox route's options, the set a preset stores. */
  const presetRouteOptions = (): Record<string, SandboxRunOptions> => Object.fromEntries(RUN_OPTION_ROUTES.filter((route) => specOf(route)).map((route) => [route, runValueOf(route)]))
  const applyPreset = async (id: string) => {
    const preset = presets.find((p) => p.id === id)
    setEdited(false)
    if (preset) setConfig((c) => ({ ...c, runOptions: { ...c.runOptions, ...preset.routeOptions }, privacy: preset.privacy }))
    await setPrefs.mutateAsync([{ autosave: preset ? prefs.autosave : false, selectedPreset: preset ? id : '' }])
  }
  // Autosave writes the selected preset after the operator edits it, never on opening.
  useEffect(() => {
    if (!isOpen || !edited || !prefs.autosave || !prefs.selectedPreset) return
    const selected = presets.find((p) => p.id === prefs.selectedPreset)
    if (!selected) return
    const handle = window.setTimeout(() => {
      savePreset.mutateAsync([{ id: selected.id, name: selected.name, routeOptions: presetRouteOptions(), privacy: privacy }]).catch(() => undefined)
    }, 800)
    return () => window.clearTimeout(handle)
  }, [JSON.stringify(config.runOptions), JSON.stringify(config.privacy), edited, prefs.autosave, prefs.selectedPreset])
  const nameProblem = presetName.length > 80 ? 'Keep the name to 80 characters.' : undefined
  const runErrors = picked.reduce<Record<string, string>>((all, route) => {
    const problem = commandLineProblem(runValueOf(route).commandLine, route)
    return problem ? { ...all, [`${route}.commandLine`]: problem } : all
  }, {})
  const privacyErrors: Record<string, string> = Number.isInteger(privacy.autoDeleteDays) && privacy.autoDeleteDays >= 0 && privacy.autoDeleteDays <= 365 ? {} : { autoDelete: 'Enter a whole number from 0 to 365.' }
  // Each opening starts from a clean config for the host's sample.
  useEffect(() => {
    if (isOpen) setConfig(defaults(initialHash ?? ''))
  }, [isOpen, initialHash])

  // An analyzer's options are what the operator set over the backend's
  // defaults for it, so a freshly chosen analyzer starts from its defaults.
  const optionsOf = (id: AnalyzerId): AnalyzerOptions | undefined => config.options[id] ?? infoOf(id)?.defaultOptions
  const setOption = (id: AnalyzerId, patch: Partial<AnalyzerOptions>) => {
    const own = optionsOf(id)
    if (own) setConfig((c) => ({ ...c, options: { ...c.options, [id]: { ...own, ...patch } } }))
  }

  const gpu = chosen.filter((a) => a === 'ghidra' || a === 'revdeck')
  const optionSummary = (id: AnalyzerId) => {
    const own = optionsOf(id)
    return own ? `${formatNumber(own.timeoutSeconds)} s timeout, ${formatNumber(own.maxQueueAgeSeconds)} s max queue age, ${formatNumber(own.retryLimit)} ${own.retryLimit === 1 ? 'retry' : 'retries'}` : '—'
  }

  const optionsFor = (id: AnalyzerId, shown: Record<string, string>) => {
    const info = infoOf(id)
    const own = optionsOf(id)
    if (!info || !own) return null
    const s = info.optionSchema
    return (
      <FormLayout defaultOptionality="optional">
        <NumberInput
          label="Timeout (seconds)"
          value={own.timeoutSeconds}
          onChange={(n) => setOption(id, { timeoutSeconds: n })}
          isIntegerOnly
          description={`${formatNumber(s.timeoutMinSeconds)} to ${formatNumber(s.timeoutMaxSeconds)} seconds.`}
          status={statusOf(shown, `${id}.timeout`)}
        />
        <NumberInput
          label="Longest wait in the queue (seconds)"
          value={own.maxQueueAgeSeconds}
          onChange={(n) => setOption(id, { maxQueueAgeSeconds: n })}
          isIntegerOnly
          description={`The run is dropped if it waits longer. ${formatNumber(s.queueAgeMinSeconds)} to ${formatNumber(s.queueAgeMaxSeconds)} seconds.`}
          status={statusOf(shown, `${id}.queueAge`)}
        />
        <NumberInput label="Retries" value={own.retryLimit} onChange={(n) => setOption(id, { retryLimit: n })} isIntegerOnly description={`0 to ${s.retryLimitMax}.`} status={statusOf(shown, `${id}.retry`)} />
      </FormLayout>
    )
  }

  const optionErrors = chosen.reduce<Record<string, string>>((all, id) => {
    const info = infoOf(id)
    const own = optionsOf(id)
    return info && own ? { ...all, ...optionProblems(id, own, info) } : all
  }, {})

  const loading = (
    <HStack gap={2} vAlign="center">
      <Spinner size="sm" />
      <Text type="supporting">Loading captured payloads…</Text>
    </HStack>
  )

  return (
    <WizardDialog
      title="New analysis run"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      finishLabel="Queue the run"
      width={680}
      onFinish={async () => {
        const options: Partial<Record<AnalyzerId, AnalyzerOptions>> = {}
        for (const id of chosen) {
          const own = optionsOf(id)
          if (own) options[id] = own
        }
        const runOptions = Object.fromEntries(picked.map((route) => [route, runValueOf(route)]))
        const wireRoutes = sandboxWire ? { sandbox: sandboxWire } : undefined
        const queued = await startRun.mutateAsync([{ hash: config.hash, analyzers: chosen, options, runOptions, privacy, wireRoutes }])
        if (queued) onQueued?.(queued)
      }}
      steps={[
        {
          label: 'Sample',
          errors: payload ? {} : { hash: 'Pick a captured payload to analyze.' },
          render: (shown) =>
            !listing.data && !payload ? (
              loading
            ) : (
              <FormLayout>
                <FilterSelect
                  label="Payload"
                  mode="single"
                  options={[...listed, ...(payload && !listedHit ? [payload] : [])].map((p) => ({ value: p.hash, label: `${p.hash.slice(0, 16)}… · ${p.kind} · ${p.platform}` }))}
                  value={config.hash ? [config.hash] : []}
                  onChange={([hash]) => hash && setConfig((c) => ({ ...c, hash }))}
                  placeholder="Pick a captured payload"
                  description="Every captured sample. Type part of its hash, or its kind, platform, MIME type or source."
                  searchHint="Hash prefix, kind, platform, MIME type, source…"
                  onSearch={setSearch}
                  status={statusOf(shown, 'hash')}
                />
                {payload && (
                  <Card variant="muted" padding={3}>
                    <MetadataList orientation="vertical">
                      <MetadataListItem label="SHA-256">
                        <Text type="code" maxLines={1}>
                          {payload.hash}
                        </Text>
                      </MetadataListItem>
                      <MetadataListItem label="File">{`${payload.kind} · ${payload.platform} · ${size(payload.sizeBytes)}`}</MetadataListItem>
                      <MetadataListItem label="Captured by">{payload.sources.join(', ')}</MetadataListItem>
                      <MetadataListItem label="Classified as">{forSample ? `${forSample.classification.label} (${forSample.classification.code})` : '…'}</MetadataListItem>
                      <MetadataListItem label="Analysis path">{forSample?.classification.analysisPath ?? (payload.dynamic ? 'static and dynamic' : 'static only')}</MetadataListItem>
                    </MetadataList>
                  </Card>
                )}
              </FormLayout>
            ),
        },
        {
          label: 'Analyzers',
          errors: chosen.length ? {} : { analyzers: 'Pick at least one analyzer.' },
          render: (shown) =>
            !forSample ? (
              loading
            ) : (
              <VStack gap={4}>
                {recipes.length > 0 && (
                  <Selector
                    label="Start from a recipe"
                    placeholder="Pick analyzers by hand"
                    options={recipes.map((r) => ({ value: r.id, label: `${r.name} (${r.scope}, rev ${r.revision})` }))}
                    value={null}
                    hasClear
                    onChange={(id) => {
                      const recipe = recipes.find((r) => r.id === id)
                      if (recipe) setConfig((c) => fromRecipe(c, recipe, (a) => runnable(infoOf(a))))
                    }}
                    description="Sets its analyzers and their options; what this sample cannot take is left out."
                  />
                )}
                <CheckboxList
                  label="Analyzers"
                  description="Those that cannot take this sample say why."
                  value={chosen}
                  onChange={(analyzers) => setConfig((c) => ({ ...c, analyzers: analyzers as AnalyzerId[] }))}
                  status={statusOf(shown, 'analyzers')}
                >
                  {forSample.analyzers.filter((a) => a.id !== 'sandbox' || a === sandboxRow).map((a) => (
                    <CheckboxListItem
                      key={a.id}
                      value={a.id}
                      label={a.label}
                      description={blockedReason(a) ?? (a.availability === 'degraded' && a.availabilityNote ? `${a.description} ${a.availabilityNote}` : a.description)}
                      isDisabled={!runnable(a)}
                      endContent={
                        <HStack gap={1}>
                          {a.applicable && a.availability === 'unavailable' && <Token size="sm" color="yellow" label="unavailable" />}
                          {a.detonates && <Token size="sm" color="red" label="detonates" />}
                          {!a.localOnly && <Token size="sm" color="orange" label="publishes" />}
                          {a.gpu && <Token size="sm" color="purple" label="GPU queue" />}
                          {a.requiredRole === 'admin' && <Token size="sm" label="admin" />}
                          {a.availability === 'degraded' && <Token size="sm" color="yellow" label="degraded" />}
                        </HStack>
                      }
                    />
                  ))}
                </CheckboxList>
              </VStack>
            ),
        },
        {
          label: 'Options',
          errors: optionErrors,
          render: (shown) => (
            <VStack gap={3}>
              <Text type="supporting">Each chosen analyzer’s timeout, queue wait and retries. The backend's defaults are filled in; change them only if the sample needs it.</Text>
              {chosen.map((id, i) => (
                <Collapsible key={id} trigger={ANALYZER_NOUN[id]} defaultIsOpen={i === 0}>
                  {optionsFor(id, shown)}
                </Collapsible>
              ))}
            </VStack>
          ),
        },
        ...(picked.length
          ? [
              {
                label: 'Run options',
                errors: runErrors,
                render: () => (
                  <VStack gap={4}>
                    <RunPresetBar
                      presets={presets}
                      prefs={prefs}
                      canSave={Boolean(picked.length)}
                      name={presetName}
                      onName={setPresetName}
                      nameProblem={nameProblem}
                      onSelect={(id) => void applyPreset(id)}
                      onSaveNew={async () => {
                        const created = await savePreset.mutateAsync([{ name: presetName, routeOptions: presetRouteOptions(), privacy }])
                        await setPrefs.mutateAsync([{ autosave: prefs.autosave, selectedPreset: created.id }])
                        setPresetName('')
                      }}
                      onUpdate={() => {
                        const selected = presets.find((p) => p.id === prefs.selectedPreset)
                        if (selected) void savePreset.mutateAsync([{ id: selected.id, name: selected.name, routeOptions: presetRouteOptions(), privacy }])
                      }}
                      onAutosave={(on) => void setPrefs.mutateAsync([{ autosave: on, selectedPreset: prefs.selectedPreset }])}
                    />
                    <SandboxRunOptionsStep routes={picked} specs={specsPicked} valueOf={runValueOf} onChange={setRunValue} mode={mode} onMode={setMode} />
                  </VStack>
                ),
              },
            ]
          : []),
        {
          label: 'Privacy',
          errors: privacyErrors,
          render: () => <RunPrivacyStep privacy={privacy} onChange={setPrivacy} errors={privacyErrors} />,
        },
        {
          label: 'Review',
          errors: {},
          render: () => (
            <FormLayout defaultOptionality="optional">
              <Card variant="muted" padding={3}>
                <MetadataList orientation="vertical">
                  <MetadataListItem label="Sample">{payload ? `${payload.hash.slice(0, 16)}… · ${payload.kind}` : '—'}</MetadataListItem>
                  <MetadataListItem label="Analyzers">{chosen.map((a) => ANALYZER_NOUN[a]).join(', ')}</MetadataListItem>
                  {picked.map((route) => {
                    const own = runValueOf(route)
                    const spec = specOf(route)
                    const start = spec?.startLocations.find((c) => c.id === own.startLocation)?.label ?? own.startLocation
                    return (
                      <MetadataListItem key={route} label={ROUTE_NOUN[route]}>
                        {`${own.durationSeconds} s, start ${start}${own.commandLine ? `, arguments “${own.commandLine}”` : ''}${own.changeExtension ? ', extension fixed' : ''}${own.hideSource ? ', source hidden' : ''}${capability(spec ?? { route, durationDefaultSeconds: 0, durationMaxSeconds: 0, durationMinSeconds: 0, capabilities: {}, startLocations: [], interactivity: [], locales: [], commandLinePeOnly: false }, 'interactivity').supported ? `, interaction ${own.interactivity}` : ''}`}
                      </MetadataListItem>
                    )
                  })}
                  <MetadataListItem label="Visible to">{privacy.visibility === 'team' ? 'Team' : 'Only me and admins'}</MetadataListItem>
                  <MetadataListItem label="Auto-delete">{privacy.autoDeleteDays === 0 ? 'Keep' : `After ${privacy.autoDeleteDays} days`}</MetadataListItem>
                  {chosen.map((id) => (
                    <MetadataListItem key={id} label={ANALYZER_NOUN[id]}>
                      {optionSummary(id)}
                    </MetadataListItem>
                  ))}
                </MetadataList>
              </Card>
              {chosen.flatMap((id) => {
                const confirmation = infoOf(id)?.confirmation
                return confirmation ? [<Banner key={id} status="warning" title={ANALYZER_NOUN[id]} description={confirmation} />] : []
              })}
              {gpu.length > 0 && <Banner status="info" title={`${gpu.map((a) => ANALYZER_NOUN[a]).join(' and ')} ${gpu.length === 1 ? 'waits' : 'wait'} on the GPU queue`} description="Other analyzers start right away; the GPU jobs run in queue order and can be aborted there." />}
            </FormLayout>
          ),
        },
      ]}
    />
  )
}
