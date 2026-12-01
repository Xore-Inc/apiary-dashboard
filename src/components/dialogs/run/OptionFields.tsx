/**
 * The sandbox option controls, one group per place they sit in the dialog
 * (addenda 3 and 4). They read the scoped capability list of the chosen
 * dynamic analyzers (`lib/runPlan.ts scopedSpec`): an option is disabled only
 * where a chosen route cannot honour it, with that route's own reason shown
 * beside it. Nothing here decides support on its own.
 */
import { FileInput } from '@astryxdesign/core/FileInput'
import { Grid } from '@astryxdesign/core/Grid'
import { Selector } from '@astryxdesign/core/Selector'
import { Slider } from '@astryxdesign/core/Slider'
import { VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from "@astryxdesign/core/Text"
import { TextInput } from '@astryxdesign/core/TextInput'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { useState } from 'react'
import { COMMAND_LINE_PRESETS, capability } from '#/lib/runOptions'
import { DEFAULT_NETWORK_MODE, DEFAULT_TOR_COUNTRY, hasNetworkModes, NETWORK_MODES, torCountryApplies, torCountryOptions, tlsInterceptApplies, withNetworkMode } from '#/lib/networkModes'
import { TRACKING } from '#/lib/runPlan'
import type { RunOptionRoute } from '#/lib/runPlan'
import type { RouteRunSpec, SandboxRunOptions } from '#/data/types'
import type { RunDialog } from './useRunDialog'

const seconds = (n: number) => (n >= 120 && n % 60 === 0 ? `${n / 60} min` : `${n} s`)

type Scope = { spec: RouteRunSpec; own: SandboxRunOptions; set: (patch: Partial<SandboxRunOptions>) => void; problems: Record<string, string>; routeId: string }

/** The scope the controls share, or none when no sandbox analyzer is picked. */
export function scopeOf(d: RunDialog): Scope | undefined {
  if (!d.scoped || !d.shared) return undefined
  return { spec: d.scoped, own: d.shared, set: d.setRun, problems: d.fieldProblems, routeId: d.routes[0] ?? 'linux-sandbox' }
}

const gate = (spec: RouteRunSpec, option: string) => {
  const cap = capability(spec, option)
  return { isDisabled: !cap.supported, disabledMessage: cap.reason || undefined, reason: cap.supported ? '' : cap.reason }
}
const note = (supported: string, g: { reason: string }) => (g.reason ? g.reason : supported)

export function StartFields({ s }: { s: Scope }) {
  const start = gate(s.spec, 'start_location')
  const browser = gate(s.spec, 'browser')
  return (
    <Grid columns={{ minWidth: 200 }} gap={3}>
      <Selector
        label="Start location"
        description={note('Where the sample is placed and runs from.', start)}
        options={s.spec.startLocations.map((c) => ({ value: c.id, label: c.label, disabled: !c.supported, description: c.supported ? undefined : c.reason }))}
        value={s.own.startLocation}
        onChange={(v) => v && s.set({ startLocation: v })}
        isDisabled={start.isDisabled}
        disabledMessage={start.disabledMessage}
      />
      <Selector
        label="Browser"
        description={note('The browser a URL opens in.', browser)}
        options={[
          { value: 'none', label: 'None' },
          { value: 'edge', label: 'Microsoft Edge', disabled: true },
          { value: 'ie', label: 'Internet Explorer', disabled: true },
          { value: 'chrome', label: 'Google Chrome', disabled: true },
          { value: 'firefox', label: 'Firefox', disabled: true },
        ]}
        value={s.own.browser}
        onChange={(v) => v && s.set({ browser: v })}
        isDisabled={browser.isDisabled}
        disabledMessage={browser.disabledMessage ?? `Arrives with URL mode (${TRACKING.url}).`}
      />
    </Grid>
  )
}

export function ExtensionFields({ s }: { s: Scope }) {
  const ext = gate(s.spec, 'change_extension')
  const hide = gate(s.spec, 'hide_source')
  return (
    <VStack gap={3}>
      <Switch label="Change extension to valid" description={note('Gives the sample the extension its type needs, so the runner picks the matching handler.', ext)} value={s.own.changeExtension} onChange={(v) => s.set({ changeExtension: v })} isDisabled={ext.isDisabled} disabledMessage={ext.disabledMessage} />
      <Switch label="Hide source" description={note('Leaves the capture name and source out of the run record and export.', hide)} value={s.own.hideSource} onChange={(v) => s.set({ hideSource: v })} isDisabled={hide.isDisabled} disabledMessage={hide.disabledMessage} />
    </VStack>
  )
}

export function CommandLineFields({ s, routeKey }: { s: Scope; routeKey: RunOptionRoute }) {
  const cl = gate(s.spec, 'command_line')
  const presets = COMMAND_LINE_PRESETS[routeKey]
  return (
    <VStack gap={3}>
      <TextInput
        label="Command line"
        description={note(s.spec.commandLinePeOnly ? 'Arguments for a PE executable. No commas, no backslashes.' : 'Arguments for the sample. No shell: quotes group words.', cl)}
        value={s.own.commandLine}
        onChange={(v) => s.set({ commandLine: v })}
        status={s.problems.commandLine ? { type: 'error', message: s.problems.commandLine } : undefined}
        isDisabled={cl.isDisabled}
        disabledMessage={cl.disabledMessage}
      />
      <Selector
        label="Command line preset"
        placeholder="Pick a preset"
        options={presets.map((p) => ({ value: p.value, label: p.label }))}
        value={presets.some((p) => p.value === s.own.commandLine) ? s.own.commandLine : undefined}
        onChange={(v: string) => s.set({ commandLine: v })}
        isDisabled={cl.isDisabled}
        disabledMessage={cl.disabledMessage}
      />
    </VStack>
  )
}

export function DurationField({ s }: { s: Scope }) {
  const g = gate(s.spec, 'duration')
  const { durationMinSeconds: min, durationMaxSeconds: max } = s.spec
  const step = 5
  const marks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const value = Math.min(max, Math.max(min, Math.round((min + (max - min) * f) / step) * step))
    return { value, label: seconds(value) }
  })
  return (
    <Slider
      label="Duration"
      description={note(`Default ${seconds(s.spec.durationDefaultSeconds)}; up to ${seconds(max)} on this route.`, g)}
      value={Math.min(max, Math.max(min, s.own.durationSeconds))}
      onChange={(v: number) => s.set({ durationSeconds: v })}
      min={min}
      max={max}
      step={step}
      marks={marks}
      formatValue={seconds}
      valueDisplay="text"
      isDisabled={g.isDisabled}
      disabledMessage={g.disabledMessage}
    />
  )
}

export function PrivilegeFields({ s }: { s: Scope }) {
  const uac = gate(s.spec, 'auto_confirm_uac')
  const elevate = gate(s.spec, 'elevate')
  return (
    <VStack gap={3}>
      <Switch label="Auto-confirm UAC" description={note('Answers elevation prompts automatically.', uac)} value={s.own.autoConfirmUac} onChange={(v) => s.set({ autoConfirmUac: v })} isDisabled={uac.isDisabled} disabledMessage={uac.disabledMessage} />
      <Switch label="Elevate privileges" description={note('Runs the sample with administrator or root rights.', elevate)} value={s.own.elevate} onChange={(v) => s.set({ elevate: v })} isDisabled={elevate.isDisabled} disabledMessage={elevate.disabledMessage} />
    </VStack>
  )
}

export function SoftwareFields({ s }: { s: Scope }) {
  const software = gate(s.spec, 'software_set')
  const locale = gate(s.spec, 'locale')
  return (
    <Grid columns={{ minWidth: 200 }} gap={3}>
      <Selector
        label="Software set"
        description={note('The applications installed in the guest.', software)}
        options={[{ value: 'default', label: 'Default image' }]}
        value={s.own.softwareSet}
        onChange={(v) => v && s.set({ softwareSet: v })}
        isDisabled={software.isDisabled}
        disabledMessage={software.disabledMessage}
      />
      <Selector
        label="Locale"
        description={note('The guest language and region.', locale)}
        options={s.spec.locales.map((c) => ({ value: c.id, label: c.label, disabled: !c.supported, description: c.supported ? undefined : c.reason }))}
        value={s.own.locale}
        onChange={(v) => v && s.set({ locale: v })}
        isDisabled={locale.isDisabled}
        disabledMessage={locale.disabledMessage}
      />
    </Grid>
  )
}

export function InteractivityField({ s }: { s: Scope }) {
  const g = gate(s.spec, 'interactivity')
  return (
    <Selector
      label="Interaction"
      description={note('Whether the guest drives the sample with automated interaction.', g)}
      options={s.spec.interactivity.map((c) => ({ value: c.id, label: c.label, disabled: !c.supported, description: c.supported ? undefined : c.reason }))}
      value={s.own.interactivity}
      onChange={(v) => v && s.set({ interactivity: v })}
      isDisabled={g.isDisabled}
      disabledMessage={g.disabledMessage}
    />
  )
}

/** Network: a connected switch, then the mode (every one the host can run is selectable), the HTTPS decryption switch for guarded internet, and the Tor exit country. */
export function NetworkPanel({ s }: { s: Scope }) {
  if (!hasNetworkModes(s.spec)) return null
  const live = new Map(s.spec.networkModes.map((c) => [c.id, c]))
  const connected = ['guarded', 'tor', 'proxy', 'mitm'].includes(s.own.networkMode)
  const firstConnected = ['guarded', 'tor', 'mitm'].find((id) => live.get(id)?.supported)
  const mode = s.own.networkMode || DEFAULT_NETWORK_MODE
  return (
    <VStack gap={3}>
      <Switch
        label="Connected to the network"
        description={connected ? 'The sample reaches the network through the mode below.' : 'Off keeps the sample isolated, with no real network.'}
        value={connected}
        onChange={(on) => s.set(withNetworkMode(s.own, on ? (firstConnected ?? 'guarded') : DEFAULT_NETWORK_MODE))}
        isDisabled={!firstConnected && !connected}
        disabledMessage="No connected mode is available on this host."
      />
      <RadioList label="Network mode" value={mode} onChange={(v) => s.set(withNetworkMode(s.own, v))} status={s.problems.networkMode ? { type: 'error', message: s.problems.networkMode } : undefined}>
        {NETWORK_MODES.map((m) => {
          const c = live.get(m.id)
          const supported = c?.supported ?? false
          return <RadioListItem key={m.id} value={m.id} label={c?.label || m.label} description={supported ? m.description : m.id === 'proxy' ? `${c?.reason || 'No provider configured.'} (#4162)` : c?.reason || 'The backend does not list this for this route.'} isDisabled={!supported} />
        })}
      </RadioList>
      <Switch
        label="Decrypt HTTPS (MITM)"
        description={tlsInterceptApplies(mode) ? 'Records the decrypted requests and responses, and keeps the TLS session keys for the PCAP.' : 'Available with the guarded internet mode only.'}
        value={s.own.tlsIntercept}
        onChange={(v) => s.set({ tlsIntercept: v })}
        isDisabled={!tlsInterceptApplies(mode)}
        disabledMessage="Choose Guarded internet to decrypt HTTPS."
      />
      {torCountryApplies(mode) && (
        <Selector
          label="Tor exit country"
          description="Where the traffic leaves the Tor network."
          options={torCountryOptions(s.spec)}
          value={s.own.torExitCountry || DEFAULT_TOR_COUNTRY}
          onChange={(v) => v && s.set({ torExitCountry: v })}
          status={s.problems.torExitCountry ? { type: 'error', message: s.problems.torExitCountry } : undefined}
        />
      )}
    </VStack>
  )
}

/** Applications / Hot fixes / Tools collection of the selected image (addendum 4). The catalogue carries no image inventory and no route takes extra files yet, so each tab says so. */
export function ImageTabs() {
  const [tab, setTab] = useState<'apps' | 'fixes' | 'tools'>('apps')
  return (
    <VStack gap={3}>
      <TabList value={tab} onChange={(v) => setTab(v as typeof tab)} role="tablist" size="sm" hasDivider>
        <Tab value="apps" label="Applications" panelId="run-image-panel" />
        <Tab value="fixes" label="Hot fixes" panelId="run-image-panel" />
        <Tab value="tools" label="Tools collection" panelId="run-image-panel" />
      </TabList>
      <VStack gap={3} id="run-image-panel" role="tabpanel">
        {tab === 'apps' && <EmptyState title="Image inventory not recorded yet" description={`The applications preinstalled in the image are listed here once golden builds record them (${TRACKING.imageMetadata}).`} />}
        {tab === 'fixes' && <EmptyState title="Hot fixes not recorded yet" description={`Installed hot fixes are listed here once golden builds record them (${TRACKING.imageMetadata}).`} />}
        {tab === 'tools' && (
          <VStack gap={2}>
            <FileInput label="Upload files" value={null} onChange={() => undefined} isMultiple isDisabled disabledMessage={`Extra files placed into the VM before the run arrive with ${TRACKING.tools}.`} placeholder="Files placed into the VM before the run" />
            <Text type="supporting">{`No route accepts extra files yet (${TRACKING.tools}).`}</Text>
          </VStack>
        )}
      </VStack>
    </VStack>
  )
}

