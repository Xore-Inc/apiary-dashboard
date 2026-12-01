/**
 * The run-options controls for a sandbox analyzer and the privacy step of the
 * analysis-run dialog (APIARY #4102, phase 1).
 *
 * What a route can honour comes from the backend's capability list
 * (`RouteRunSpec.capabilities`). An option the route cannot honour is shown
 * disabled, with the backend's reason as its message. Nothing here decides
 * support on its own.
 */
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Selector } from '@astryxdesign/core/Selector'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Slider } from '@astryxdesign/core/Slider'
import { Switch } from '@astryxdesign/core/Switch'
import { TextInput } from '@astryxdesign/core/TextInput'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { RouteRunSpec, RunPreset, RunPresetPrefs, RunPrivacy, SandboxRunOptions } from '#/data/types'
import { DEFAULT_NETWORK_MODE, DEFAULT_TOR_COUNTRY, hasNetworkModes, networkModeOptions, networkProblems, tlsInterceptApplies, torCountryApplies, torCountryOptions, withNetworkMode } from '#/lib/networkModes'

/** The backend's route ids for the sandboxes the run options cover. */
export const RUN_OPTION_ROUTES = ['linux-sandbox', 'cape'] as const
export type RunOptionRoute = (typeof RUN_OPTION_ROUTES)[number]

export const ROUTE_NOUN: Record<RunOptionRoute, string> = { 'linux-sandbox': 'Linux sandbox', cape: 'CAPE (Windows 11)' }

/** The backend's defaults for a route, read from its own spec: the first
 * start location and interaction mode, and the spec's default duration. */
export function defaultRunOptions(spec: RouteRunSpec): SandboxRunOptions {
  return {
    durationSeconds: spec.durationDefaultSeconds,
    startLocation: spec.startLocations[0]?.id ?? '',
    changeExtension: false,
    hideSource: false,
    commandLine: '',
    browser: 'none',
    autoConfirmUac: false,
    elevate: false,
    softwareSet: 'default',
    locale: 'default',
    interactivity: spec.interactivity[0]?.id ?? 'default',
    networkMode: DEFAULT_NETWORK_MODE,
    tlsIntercept: false,
    torExitCountry: DEFAULT_TOR_COUNTRY,
  }
}

/** A spec with nothing listed, for a route the backend has not answered for yet. */
export const emptyRunSpec = (route: string): RouteRunSpec => ({ route, durationDefaultSeconds: 120, durationMaxSeconds: 120, durationMinSeconds: 30, capabilities: {}, startLocations: [], interactivity: [], locales: [], commandLinePeOnly: false, networkModes: [], torCountries: [] })

/** Whether a route honours an option, and why not when it does not. */
export function capability(spec: RouteRunSpec, option: string): { supported: boolean; reason: string } {
  return spec.capabilities[option] ?? { supported: false, reason: 'The backend does not list this option for this route.' }
}

/** Command lines a run can start from. Values, not promises: the backend
 * checks each one again (run_options.rs `split_command_line`). */
const COMMAND_LINE_PRESETS: Record<RunOptionRoute, Array<{ value: string; label: string }>> = {
  'linux-sandbox': [
    { value: '', label: 'No arguments' },
    { value: '--version', label: '--version' },
    { value: '--help', label: '--help' },
  ],
  cape: [
    { value: '', label: 'No arguments' },
    { value: '/S', label: 'Silent install (/S)' },
    { value: '/quiet', label: 'Quiet (/quiet)' },
  ],
}

/** The same rules the backend applies, for the message under the field. */
export function commandLineProblem(value: string, route: RunOptionRoute): string | undefined {
  if (value.trim() === '') return undefined
  if (value.length > 512) return 'Keep the command line to 512 characters.'
  if ([...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return 'The command line may not contain control characters.'
  if (value.includes('\\')) return 'Use forward slashes; backslashes are refused.'
  if (route === 'cape' && value.includes(',')) return 'CAPE splits its options on commas; remove the comma.'
  let quote: string | null = null
  for (const c of value) {
    if (quote) {
      if (c === quote) quote = null
    } else if (c === '"' || c === "'") quote = c
  }
  if (quote) return 'Close the quote.'
  return undefined
}

const formatSeconds = (n: number) => `${n} s`

type RouteSpecs = Partial<Record<RunOptionRoute, RouteRunSpec>>

export function SandboxRunOptionsStep(props: {
  routes: RunOptionRoute[]
  specs: RouteSpecs
  valueOf: (route: RunOptionRoute) => SandboxRunOptions
  onChange: (route: RunOptionRoute, patch: Partial<SandboxRunOptions>) => void
  mode: 'simple' | 'pro'
  onMode: (mode: 'simple' | 'pro') => void
}) {
  const { routes, specs, valueOf, onChange, mode, onMode } = props
  return (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center">
        <Text type="supporting">Options a route cannot honour are disabled, with the reason.</Text>
        <SegmentedControl value={mode} onChange={(v) => onMode(v === 'pro' ? 'pro' : 'simple')} label="Options view">
          <SegmentedControlItem value="simple" label="Simple" />
          <SegmentedControlItem value="pro" label="Pro" />
        </SegmentedControl>
      </HStack>
      {routes.map((route) => {
        const spec = specs[route]
        if (!spec) return null
        const own = valueOf(route)
        const cap = (option: string) => capability(spec, option)
        const gate = (option: string) => ({ isDisabled: !cap(option).supported, disabledMessage: cap(option).reason || undefined })
        const problem = commandLineProblem(own.commandLine, route)
        const net = networkProblems(own, spec)
        return (
          <Collapsible key={route} trigger={ROUTE_NOUN[route]} defaultIsOpen>
            <FormLayout defaultOptionality="optional">
              <Slider
                label="Duration"
                description={`Default ${formatSeconds(spec.durationDefaultSeconds)}; up to ${formatSeconds(spec.durationMaxSeconds)} on this route.`}
                value={own.durationSeconds}
                onChange={(v: number) => onChange(route, { durationSeconds: v })}
                min={spec.durationMinSeconds}
                max={spec.durationMaxSeconds}
                step={5}
                formatValue={formatSeconds}
                valueDisplay="text"
                {...gate('duration')}
              />
              <Selector
                label="Start location"
                description={cap('start_location').supported ? 'Where the sample is placed and runs from.' : cap('start_location').reason}
                options={spec.startLocations.map((c) => ({ value: c.id, label: c.label, disabled: !c.supported, description: c.supported ? undefined : c.reason }))}
                value={own.startLocation}
                onChange={(v) => v && onChange(route, { startLocation: v })}
                isDisabled={!cap('start_location').supported}
              />
              <Switch
                label="Change extension to valid"
                description={cap('change_extension').supported ? 'Give the sample the extension its type needs, so the runner picks the matching handler.' : cap('change_extension').reason}
                value={own.changeExtension}
                onChange={(v) => onChange(route, { changeExtension: v })}
                {...gate('change_extension')}
              />
              <Switch
                label="Hide source"
                description={cap('hide_source').supported ? 'Leave the capture name and source out of the run record and export.' : cap('hide_source').reason}
                value={own.hideSource}
                onChange={(v) => onChange(route, { hideSource: v })}
                {...gate('hide_source')}
              />
              <TextInput
                label="Command line"
                description={cap('command_line').supported ? (spec.commandLinePeOnly ? 'Arguments for a PE executable. No commas, no backslashes.' : 'Arguments for the sample. No shell: quotes group words.') : cap('command_line').reason}
                value={own.commandLine}
                onChange={(v) => onChange(route, { commandLine: v })}
                status={problem ? { type: 'error', message: problem } : undefined}
                isDisabled={!cap('command_line').supported}
              />
              <Selector
                label="Command line preset"
                placeholder="Pick a preset"
                options={COMMAND_LINE_PRESETS[route].map((p) => ({ value: p.value, label: p.label }))}
                value={COMMAND_LINE_PRESETS[route].some((p) => p.value === own.commandLine) ? own.commandLine : undefined}
                onChange={(v: string) => onChange(route, { commandLine: v })}
                isDisabled={!cap('command_line').supported}
              />
              {hasNetworkModes(spec) && (
                <>
                  <Selector
                    label="Network"
                    description="Where the sample's traffic goes. Modes this host cannot run now are disabled, with the reason."
                    options={networkModeOptions(spec)}
                    value={own.networkMode}
                    onChange={(v) => v && onChange(route, withNetworkMode(own, v))}
                    status={net.networkMode ? { type: 'error', message: net.networkMode } : undefined}
                  />
                  <Switch
                    label="Decrypt HTTPS (MITM)"
                    description={tlsInterceptApplies(own.networkMode) ? 'Record the decrypted requests and responses, and keep the TLS session keys for the PCAP.' : 'Available with the guarded internet mode only.'}
                    value={own.tlsIntercept}
                    onChange={(v) => onChange(route, { tlsIntercept: v })}
                    isDisabled={!tlsInterceptApplies(own.networkMode)}
                  />
                  {torCountryApplies(own.networkMode) && (
                    <Selector
                      label="Tor exit country"
                      description="Where the traffic leaves the Tor network."
                      options={torCountryOptions(spec)}
                      value={own.torExitCountry || DEFAULT_TOR_COUNTRY}
                      onChange={(v) => v && onChange(route, { torExitCountry: v })}
                      status={net.torExitCountry ? { type: 'error', message: net.torExitCountry } : undefined}
                    />
                  )}
                </>
              )}
              {mode === 'pro' && (
                <>
                  <Selector
                    label="Browser"
                    description={cap('browser').reason || 'Opens a URL inside the guest.'}
                    options={[
                      { value: 'none', label: 'None' },
                      { value: 'edge', label: 'Microsoft Edge', disabled: true },
                      { value: 'ie', label: 'Internet Explorer', disabled: true },
                      { value: 'chrome', label: 'Google Chrome', disabled: true },
                      { value: 'firefox', label: 'Firefox', disabled: true },
                    ]}
                    value={own.browser}
                    onChange={(v) => v && onChange(route, { browser: v })}
                    isDisabled={!cap('browser').supported}
                  />
                  <Switch
                    label="Auto-confirm UAC"
                    description={cap('auto_confirm_uac').supported ? 'Answer elevation prompts automatically.' : cap('auto_confirm_uac').reason}
                    value={own.autoConfirmUac}
                    onChange={(v) => onChange(route, { autoConfirmUac: v })}
                    {...gate('auto_confirm_uac')}
                  />
                  <Switch
                    label="Elevate privileges"
                    description={cap('elevate').supported ? 'Run the sample as root instead of the unprivileged sandbox user.' : cap('elevate').reason}
                    value={own.elevate}
                    onChange={(v) => onChange(route, { elevate: v })}
                    {...gate('elevate')}
                  />
                  <Selector
                    label="Software set"
                    description={cap('software_set').reason || 'Installed applications in the guest.'}
                    options={[{ value: 'default', label: 'Default image' }]}
                    value={own.softwareSet}
                    onChange={(v) => v && onChange(route, { softwareSet: v })}
                    isDisabled={!cap('software_set').supported}
                  />
                  <Selector
                    label="Locale"
                    description={cap('locale').reason || 'The guest language and region.'}
                    options={spec.locales.map((c) => ({ value: c.id, label: c.label, disabled: !c.supported, description: c.supported ? undefined : c.reason }))}
                    value={own.locale}
                    onChange={(v) => v && onChange(route, { locale: v })}
                    isDisabled={!cap('locale').supported}
                  />
                  <Selector
                    label="Interaction"
                    description={cap('interactivity').reason || 'Whether the guest drives the sample with automated interaction.'}
                    options={spec.interactivity.map((c) => ({ value: c.id, label: c.label, disabled: !c.supported, description: c.supported ? undefined : c.reason }))}
                    value={own.interactivity}
                    onChange={(v) => v && onChange(route, { interactivity: v })}
                    isDisabled={!cap('interactivity').supported}
                  />
                </>
              )}
            </FormLayout>
          </Collapsible>
        )
      })}
    </VStack>
  )
}

/** Presets: pick one, save the current configuration as a new one, update the
 * selected one, and turn autosave on or off. */
export function RunPresetBar(props: {
  presets: RunPreset[]
  prefs: RunPresetPrefs
  canSave: boolean
  name: string
  onName: (name: string) => void
  onSelect: (id: string) => void
  onSaveNew: () => void
  onUpdate: () => void
  onAutosave: (on: boolean) => void
  nameProblem?: string
}) {
  const { presets, prefs, canSave, name, onName, onSelect, onSaveNew, onUpdate, onAutosave, nameProblem } = props
  const selected = presets.find((p) => p.id === prefs.selectedPreset)
  return (
    <VStack gap={2}>
      <Selector
        label="Preset"
        placeholder="No preset"
        options={[{ value: '', label: 'No preset (this configuration)' }, ...presets.map((p) => ({ value: p.id, label: p.name }))]}
        value={selected ? selected.id : ''}
        onChange={(v: string) => onSelect(v)}
        description="Your saved configurations. Only you see them."
      />
      <Switch
        label="Autosave the selected preset"
        description={selected ? `Changes to this configuration are saved to ${selected.name}.` : 'Pick a preset first.'}
        value={prefs.autosave}
        onChange={onAutosave}
        isDisabled={!selected}
      />
      <HStack gap={2} vAlign="end">
        <TextInput label="Name for a new preset" value={name} onChange={onName} status={nameProblem ? { type: 'error', message: nameProblem } : undefined} />
        <Button label="Save as new preset" onClick={onSaveNew} isDisabled={!canSave || !name.trim()} />
        {selected && !prefs.autosave && <Button label={`Update ${selected.name}`} onClick={onUpdate} isDisabled={!canSave} />}
      </HStack>
    </VStack>
  )
}

/** Privacy and retention: who may see the run, and when it is deleted. */
export function RunPrivacyStep(props: { privacy: RunPrivacy; onChange: (patch: Partial<RunPrivacy>) => void; errors: Record<string, string> }) {
  const { privacy, onChange, errors } = props
  return (
    <FormLayout defaultOptionality="optional">
      <Selector
        label="Who can see this run"
        description="Only you and admins, or the team of operators. Viewers see their own runs only (#3976)."
        options={[
          { value: 'only_me', label: 'Only me (and admins)' },
          { value: 'team', label: 'Team (operators)', description: 'Recorded for the team. Admins already see every account\'s runs; viewers see their own runs only (#3976).' },
          { value: 'link', label: 'Anyone with the link', disabled: true, description: 'Needs unauthenticated access, which the authorization matrix does not allow. Open question for the owner.' },
          { value: 'public', label: 'Public', disabled: true, description: 'Needs unauthenticated access, which the authorization matrix does not allow. Open question for the owner.' },
        ]}
        value={privacy.visibility}
        onChange={(v) => v && onChange({ visibility: v === 'team' ? 'team' : 'only_me' })}
      />
      <NumberInput
        label="Auto-delete after (days)"
        value={privacy.autoDeleteDays}
        onChange={(n) => onChange({ autoDeleteDays: n })}
        isIntegerOnly
        min={0}
        max={365}
        description="0 keeps the run. Otherwise the run record is deleted after this many days."
        status={errors.autoDelete ? { type: 'error', message: errors.autoDelete } : undefined}
      />
      <Button label="Keep the run" onClick={() => onChange({ autoDeleteDays: 0 })} isDisabled={privacy.autoDeleteDays === 0} />
    </FormLayout>
  )
}
