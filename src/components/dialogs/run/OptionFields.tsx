/**
 * The sandbox option controls, one group per place they sit in the editor
 * (addenda 3 and 4). They read the scoped capability list of the chosen
 * dynamic analyzers (`lib/runPlan.ts scopedSpec`): an option is disabled only
 * where a chosen route cannot honour it, with that route's own reason shown
 * beside it. Nothing here decides support on its own.
 */
import { FileInput } from '@astryxdesign/core/FileInput'
import { Grid } from '@astryxdesign/core/Grid'
import { Selector } from '@astryxdesign/core/Selector'
import { Slider } from '@astryxdesign/core/Slider'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { useState } from 'react'
import { ActionLink } from '#/components/ActionLink'
import { automationProfilesQuery, runPlacementQuery } from '#/data/resources'
import { usePageQuery } from '#/lib/query'
import { backendWords } from '#/lib/actionError'
import { isRefused, refusalStatus } from '#/lib/refusal'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
import {
  COMMAND_LINE_PRESETS,
  capability,
  interactivityChoices,
  liveVideoGate,
} from '#/lib/runOptions'
import {
  DEFAULT_NETWORK_MODE,
  DEFAULT_TOR_COUNTRY,
  hasNetworkModes,
  NETWORK_MODES,
  torCountryApplies,
  torCountryOptions,
  tlsInterceptApplies,
  withNetworkMode,
} from '#/lib/networkModes'
import type { RunOptionRoute } from '#/lib/runPlan'
import type {
  ImageInventory,
  RouteRunSpec,
  SandboxRunOptions,
} from '#/data/types'
import { formatBytes } from '#/lib/format'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea'
import { Table } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'

import { MAX_TOOLS, TOOL_LIMIT_BYTES } from './useRunDialog'
import type { RunEditorState } from './useRunDialog'

type AppRow = { id: string; name: string; version: string; publisher: string }
type FixRow = { key: string; id: string; description: string }
const APP_COLUMNS: TableColumn<AppRow>[] = [
  { key: 'name', header: 'Application' },
  { key: 'version', header: 'Version' },
  { key: 'publisher', header: 'Publisher' },
]
const FIX_COLUMNS: TableColumn<FixRow>[] = [
  { key: 'id', header: 'Update' },
  { key: 'description', header: 'Kind' },
]

const seconds = (n: number) =>
  n >= 120 && n % 60 === 0 ? `${n / 60} min` : `${n} s`

type Scope = {
  spec: RouteRunSpec
  own: SandboxRunOptions
  set: (patch: Partial<SandboxRunOptions>) => void
  problems: Record<string, string>
  routeId: string
  urlRun: boolean
}

/** The scope the controls share, or none when no sandbox analyzer is picked. */
export function scopeOf(d: RunEditorState): Scope | undefined {
  if (!d.scoped || !d.shared) return undefined
  return {
    spec: d.scoped,
    own: d.shared,
    set: d.setRun,
    problems: d.fieldProblems,
    routeId: d.routes[0] ?? 'linux-sandbox',
    urlRun: Boolean(d.url),
  }
}

const gate = (spec: RouteRunSpec, option: string) => {
  const cap = capability(spec, option)
  return {
    isDisabled: !cap.supported,
    disabledMessage: cap.reason || undefined,
    reason: cap.supported ? '' : cap.reason,
  }
}
/** An option that applies to one kind of target only, said where it sits. */
const FILE_ONLY = {
  isDisabled: true,
  disabledMessage:
    'Applies to a file; a URL run opens the link in the browser.',
  reason: 'Applies to a file; a URL run opens the link in the browser.',
}
const URL_ONLY = {
  isDisabled: true,
  disabledMessage: 'Applies to a URL run: pick a URL as the target.',
  reason: 'Applies to a URL run: pick a URL as the target.',
}

/** The inventory of the image the run uses (APIARY#4224), when the host reported one. */
export const inventoryOf = (s: Scope): ImageInventory | undefined =>
  s.spec.inventory[s.own.guestImage] ?? Object.values(s.spec.inventory).at(0)
const note = (supported: string, g: { reason: string }) =>
  g.reason ? g.reason : supported

export function StartFields({ s }: { s: Scope }) {
  const start = s.urlRun
    ? {
        isDisabled: true,
        disabledMessage: 'A URL run saves downloads to Downloads.',
        reason: 'A URL run saves downloads to Downloads.',
      }
    : gate(s.spec, 'start_location')
  const browser = s.urlRun ? gate(s.spec, 'browser') : URL_ONLY
  // APIARY#4221: only browsers the chosen image has (its build-time inventory).
  const installed = new Set((inventoryOf(s)?.browsers ?? []).map((b) => b.id))
  const browserOptions = [
    {
      value: 'default',
      label: 'Image default',
      description: 'The first browser the image has.',
    },
    ...s.spec.browsers.map((c) => {
      const has = installed.has(c.id)
      return {
        value: c.id,
        label: c.label,
        disabled: !c.supported || !has,
        description: !c.supported
          ? c.reason
          : has
            ? undefined
            : 'Not installed on this guest image.',
      }
    }),
  ]
  return (
    <VStack gap={3}>
      <Grid columns={{ minWidth: 200 }} gap={3}>
        <Selector
          label="Start location"
          description={note('Where the sample is placed and runs from.', start)}
          options={s.spec.startLocations.map((c) => ({
            value: c.id,
            label: c.label,
            disabled: !c.supported,
            description: c.supported ? undefined : c.reason,
          }))}
          value={s.own.startLocation}
          onChange={(v) => v && s.set({ startLocation: v })}
          isDisabled={start.isDisabled}
          disabledMessage={start.disabledMessage}
        />
        <Selector
          label="Browser"
          description={note(
            'The browser the link opens in, from what the guest image has installed.',
            browser,
          )}
          options={browserOptions}
          value={
            s.urlRun
              ? s.own.browser === 'none'
                ? 'default'
                : s.own.browser
              : undefined
          }
          placeholder="None"
          onChange={(v) => v && s.set({ browser: v })}
          isDisabled={browser.isDisabled}
          disabledMessage={browser.disabledMessage}
        />
      </Grid>
      <LayoutFields s={s} />
    </VStack>
  )
}

/** APIARY#4673: a folder below the start location, the folder the sample is
 * started in, and where that puts it. The backend checks both and words any
 * refusal. A held value stays editable where a route cannot take it, so it can
 * always be cleared. */
function LayoutFields({ s }: { s: Scope }) {
  const sub = s.urlRun ? FILE_ONLY : gate(s.spec, 'start_subfolder')
  const cwd = s.urlRun ? FILE_ONLY : gate(s.spec, 'working_directory')
  const { startLocation, startSubfolder, workingDirectory } = s.own
  const settled = useDebouncedValue(startSubfolder, 300)
  const asks = !sub.isDisabled
  const preview = useQuery({
    ...runPlacementQuery(s.routeId, startLocation, settled, workingDirectory),
    enabled: asks,
    placeholderData: keepPreviousData,
  })
  const answer = asks ? preview.data : undefined
  const why = isRefused(answer) ? backendWords(answer.refused, true) : undefined
  const refused = refusalStatus(why ? { refused: why } : undefined)
  const held = (value: string, g: { reason: string }) =>
    value && g.reason
      ? { type: 'warning' as const, message: g.reason }
      : undefined
  return (
    <VStack gap={2}>
      <Grid columns={{ minWidth: 200 }} gap={3}>
        <TextInput
          label="Subfolder"
          description={note(
            'A folder below the start location, made if it is missing.',
            sub,
          )}
          value={startSubfolder}
          onChange={(v) => s.set({ startSubfolder: v })}
          status={
            held(startSubfolder, sub) ?? (startSubfolder ? refused : undefined)
          }
          isDisabled={sub.isDisabled && !startSubfolder}
          disabledMessage={sub.disabledMessage}
        />
        <Selector
          label="Working directory"
          description={note('The folder the sample is started in.', cwd)}
          options={(s.spec.workingDirectories.length
            ? s.spec.workingDirectories
            : [
                {
                  id: '',
                  label: 'Where the sample lies',
                  supported: true,
                  reason: '',
                },
              ]
          ).map((c) => ({
            value: c.id,
            label: c.label,
            // Going back to the default is always possible.
            disabled: c.id !== '' && !c.supported,
            description: c.id === '' || c.supported ? undefined : c.reason,
          }))}
          value={workingDirectory}
          onChange={(v) => s.set({ workingDirectory: v })}
          status={
            held(workingDirectory, cwd) ??
            (startSubfolder ? undefined : refused)
          }
          isDisabled={cwd.isDisabled && !workingDirectory}
          disabledMessage={cwd.disabledMessage}
        />
      </Grid>
      {asks && preview.isPending && <Skeleton height={20} />}
      {asks && preview.isError && (
        <Text type="supporting">
          Where the sample would be placed could not be loaded.
        </Text>
      )}
      {answer && !isRefused(answer) && (
        <Text type="supporting">{`The sample is placed in ${answer.sampleFolder} and started in ${answer.workingDirectory}.`}</Text>
      )}
    </VStack>
  )
}

/** The browser alone, for the Browser-only check (no start location there). */
export function BrowserField({ s }: { s: Scope }) {
  const browser = gate(s.spec, 'browser')
  const installed = new Set((inventoryOf(s)?.browsers ?? []).map((b) => b.id))
  return (
    <Selector
      label="Browser"
      description={note(
        'The browser the link opens in, from what the guest image has installed.',
        browser,
      )}
      options={[
        {
          value: 'default',
          label: 'Image default',
          description: 'The first browser the image has.',
        },
        ...s.spec.browsers.map((c) => ({
          value: c.id,
          label: c.label,
          disabled: !c.supported || !installed.has(c.id),
          description: !c.supported
            ? c.reason
            : installed.has(c.id)
              ? undefined
              : 'Not installed on this guest image.',
        })),
      ]}
      value={s.own.browser === 'none' ? 'default' : s.own.browser}
      onChange={(v) => v && s.set({ browser: v })}
      isDisabled={browser.isDisabled}
      disabledMessage={browser.disabledMessage}
    />
  )
}

export function ExtensionFields({ s }: { s: Scope }) {
  const ext = s.urlRun ? FILE_ONLY : gate(s.spec, 'change_extension')
  const hide = s.urlRun ? FILE_ONLY : gate(s.spec, 'hide_source')
  return (
    <VStack gap={3}>
      <Switch
        label="Change extension to valid"
        description={note(
          'Gives the sample the extension its type needs, so the runner picks the matching handler.',
          ext,
        )}
        value={s.own.changeExtension}
        onChange={(v) => s.set({ changeExtension: v })}
        isDisabled={ext.isDisabled}
        disabledMessage={ext.disabledMessage}
      />
      <Switch
        label="Hide source"
        description={note(
          'Leaves the capture name and source out of the run record and export.',
          hide,
        )}
        value={s.own.hideSource}
        onChange={(v) => s.set({ hideSource: v })}
        isDisabled={hide.isDisabled}
        disabledMessage={hide.disabledMessage}
      />
    </VStack>
  )
}

export function CommandLineFields({
  s,
  routeKey,
}: {
  s: Scope
  routeKey: RunOptionRoute
}) {
  const cl = s.urlRun ? FILE_ONLY : gate(s.spec, 'command_line')
  const presets = COMMAND_LINE_PRESETS[routeKey]
  return (
    <VStack gap={3}>
      <TextInput
        label="Command line"
        description={note(
          s.spec.commandLinePeOnly
            ? 'Arguments for a PE executable. No commas, no backslashes.'
            : 'Arguments for the sample. No shell: quotes group words.',
          cl,
        )}
        value={s.own.commandLine}
        onChange={(v) => s.set({ commandLine: v })}
        status={
          s.problems.commandLine
            ? { type: 'error', message: s.problems.commandLine }
            : undefined
        }
        isDisabled={cl.isDisabled}
        disabledMessage={cl.disabledMessage}
      />
      <Selector
        label="Command line preset"
        placeholder="Pick a preset"
        options={presets.map((p) => ({ value: p.value, label: p.label }))}
        value={
          presets.some((p) => p.value === s.own.commandLine)
            ? s.own.commandLine
            : undefined
        }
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
    const value = Math.min(
      max,
      Math.max(min, Math.round((min + (max - min) * f) / step) * step),
    )
    return { value, label: seconds(value) }
  })
  return (
    <Slider
      label="Duration"
      description={note(
        `Default ${seconds(s.spec.durationDefaultSeconds)}; up to ${seconds(max)} on this route.`,
        g,
      )}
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
  const elevate = s.urlRun
    ? {
        isDisabled: true,
        disabledMessage: 'The browser runs as the signed-in user.',
        reason: 'The browser runs as the signed-in user.',
      }
    : gate(s.spec, 'elevate')
  return (
    <VStack gap={3}>
      <Switch
        label="Auto-confirm UAC"
        description={note('Answers elevation prompts automatically.', uac)}
        value={s.own.autoConfirmUac}
        onChange={(v) => s.set({ autoConfirmUac: v })}
        isDisabled={uac.isDisabled}
        disabledMessage={uac.disabledMessage}
      />
      <Switch
        label="Elevate privileges"
        description={note(
          'Runs the sample with administrator or root rights.',
          elevate,
        )}
        value={s.own.elevate}
        onChange={(v) => s.set({ elevate: v })}
        isDisabled={elevate.isDisabled}
        disabledMessage={elevate.disabledMessage}
      />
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
        options={
          s.spec.softwareSets.length
            ? s.spec.softwareSets.map((c) => ({
                value: c.id,
                label: c.label,
                disabled: !c.supported,
                description: c.supported ? undefined : c.reason,
              }))
            : [
                {
                  value: 'default',
                  label: 'Image default',
                  disabled: false,
                  description: undefined,
                },
              ]
        }
        value={s.own.softwareSet}
        onChange={(v) => v && s.set({ softwareSet: v })}
        isDisabled={software.isDisabled}
        disabledMessage={software.disabledMessage}
      />
      <Selector
        label="Locale"
        description={note('The guest language and region.', locale)}
        options={s.spec.locales.map((c) => ({
          value: c.id,
          label: c.label,
          disabled: !c.supported,
          description: c.supported ? undefined : c.reason,
        }))}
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
      description={note(
        'Whether the guest drives the sample with automated interaction, or the analyst does in the live view.',
        g,
      )}
      options={interactivityChoices(s.spec, s.own.liveVideo)}
      value={s.own.interactivity}
      onChange={(v) => v && s.set({ interactivity: v })}
      isDisabled={g.isDisabled}
      disabledMessage={g.disabledMessage}
    />
  )
}

const PROFILE_TYPE_LABEL: Record<string, string> = {
  pe: 'PE',
  elf: 'ELF',
  document: 'document',
  url: 'URL',
  email: 'email',
}

/** APIARY#4338: who drives a live run (automatic, manual, hybrid), the most
 * time the analyst may add, when an idle analyst hands over, and the automation
 * profile (what the automated user does). Manual and hybrid need live video;
 * the analyst-control choice follows from the mode. `compact` (Simple,
 * APIARY#4370): the two choices only, and manual or hybrid switch live video on
 * themselves (Simple has no live video switch); the time sliders stay in Pro. */
export function ControlFields({
  s,
  compact = false,
}: {
  s: Scope
  compact?: boolean
}) {
  const profiles = usePageQuery(automationProfilesQuery())
  const control = s.spec.control
  const modes = control.modes.length
    ? control.modes
    : [{ id: 'automatic', label: 'Automatic', supported: true, reason: '' }]
  const manualish =
    s.own.controlMode === 'manual' || s.own.controlMode === 'hybrid'
  const videoGate = liveVideoGate(s.spec)
  const autoVideo = compact && !videoGate.isDisabled
  const needsVideo = !s.own.liveVideo && !autoVideo
  const chosen = profiles?.profiles.find(
    (p) => p.id === s.own.automationProfile,
  )
  const rebootNote = chosen?.actions.reboot
    ? control.rebootReason
      ? `This profile reboots the guest; this route skips it. ${control.rebootReason}`
      : `This profile reboots the guest once, ${chosen.timing.rebootAfterSeconds} s after the sample starts; the run resumes after the boot (120 s are added for it).`
    : ''
  const extendMax = control.extendMaxSeconds
  const defaultsText = profiles
    ? Object.entries(profiles.defaults)
        .map(
          ([ty, id]) =>
            `${PROFILE_TYPE_LABEL[ty] ?? ty}: ${profiles.profiles.find((p) => p.id === id)?.name ?? id}`,
        )
        .join(' · ')
    : ''
  return (
    <VStack gap={3}>
      <Selector
        label="Who drives"
        // Simple shows it under its own "Who drives" heading (impeccable critique, APIARY#4370): the label stays for screen readers.
        isLabelHidden={compact}
        description={
          needsVideo
            ? compact
              ? `Manual and hybrid need live video, which this route cannot record now${videoGate.reason ? `: ${videoGate.reason}` : '.'}`
              : 'Manual and hybrid need live video (switch it on above).'
            : `Automatic: the automation drives. Manual: you drive, the automation takes over when you go idle. Hybrid: the automation drives until you take control.${autoVideo ? ' Manual and hybrid record live video.' : ''}`
        }
        options={modes.map((m) => ({
          value: m.id,
          label: m.label,
          disabled: !m.supported || (m.id !== 'automatic' && needsVideo),
          description: m.supported ? undefined : m.reason,
        }))}
        value={s.own.controlMode || 'automatic'}
        onChange={(v) =>
          v &&
          s.set({
            controlMode: v,
            ...(v !== 'automatic'
              ? {
                  interactivity: s.spec.interactivity.some(
                    (c) => c.id === 'live' && c.supported,
                  )
                    ? 'live'
                    : s.own.interactivity,
                  ...(autoVideo ? { liveVideo: true } : {}),
                }
              : {}),
          })
        }
      />
      {manualish && !compact && (
        <Grid columns={{ minWidth: 220 }} gap={3}>
          <Slider
            label="Add time up to"
            description={`The session can be extended by this much in the live view (at most ${seconds(extendMax)} here).`}
            value={Math.min(extendMax, s.own.extendMaxSeconds)}
            onChange={(v: number) => s.set({ extendMaxSeconds: v })}
            min={0}
            max={Math.max(60, extendMax)}
            step={30}
            formatValue={seconds}
            valueDisplay="text"
            isDisabled={extendMax === 0}
          />
          <Slider
            label="Idle hand-over after"
            description="Without your input for this long, the automation takes over."
            value={
              s.own.idleFallbackSeconds || control.idleFallbackDefaultSeconds
            }
            onChange={(v: number) => s.set({ idleFallbackSeconds: v })}
            min={30}
            max={900}
            step={15}
            formatValue={seconds}
            valueDisplay="text"
          />
        </Grid>
      )}
      <Selector
        label="Automation profile"
        description={
          profiles
            ? `What the automated user does. Defaults by type: ${defaultsText || 'none'}.`
            : 'Loading the profiles…'
        }
        options={[
          { value: '', label: 'Guest default (no profile)' },
          { value: 'auto', label: "The payload type's default" },
          ...(profiles?.profiles ?? []).map((p) => ({
            value: p.id,
            label: p.builtin ? `${p.name} (built-in)` : p.name,
            description: p.description || undefined,
          })),
        ]}
        value={s.own.automationProfile}
        onChange={(v) => s.set({ automationProfile: v })}
      />
      {rebootNote && <Text type="supporting">{rebootNote}</Text>}
      {control.automationReason && (
        <Text type="supporting">{control.automationReason}</Text>
      )}
      {manualish && control.fixedEndReason && (
        <Text type="supporting">{control.fixedEndReason}</Text>
      )}
      <ActionLink href="/automation-profiles">
        Manage automation profiles
      </ActionLink>
    </VStack>
  )
}

/** Network: a connected switch, then the mode (every one the host can run is selectable), the HTTPS decryption switch for guarded internet, and the Tor exit country. */
export function NetworkPanel({ s }: { s: Scope }) {
  if (!hasNetworkModes(s.spec)) return null
  const live = new Map(s.spec.networkModes.map((c) => [c.id, c]))
  const connected = ['guarded', 'tor', 'proxy', 'mitm'].includes(
    s.own.networkMode,
  )
  const firstConnected = ['guarded', 'tor', 'mitm'].find(
    (id) => live.get(id)?.supported,
  )
  const mode = s.own.networkMode || DEFAULT_NETWORK_MODE
  return (
    <VStack gap={3}>
      <Switch
        label="Connected to the network"
        description={
          connected
            ? 'The sample reaches the network through the mode below.'
            : 'Off keeps the sample isolated, with no real network.'
        }
        value={connected}
        onChange={(on) =>
          s.set(
            withNetworkMode(
              s.own,
              on ? (firstConnected ?? 'guarded') : DEFAULT_NETWORK_MODE,
            ),
          )
        }
        isDisabled={!firstConnected && !connected}
        disabledMessage="No connected mode is available on this host."
      />
      <RadioList
        label="Network mode"
        value={mode}
        onChange={(v) => s.set(withNetworkMode(s.own, v))}
        status={
          s.problems.networkMode
            ? { type: 'error', message: s.problems.networkMode }
            : undefined
        }
      >
        {NETWORK_MODES.map((m) => {
          const c = live.get(m.id)
          const supported = c?.supported ?? false
          return (
            <RadioListItem
              key={m.id}
              value={m.id}
              label={c?.label || m.label}
              description={
                supported
                  ? m.description
                  : m.id === 'proxy'
                    ? `${c?.reason || 'No provider configured.'} (#4162)`
                    : c?.reason ||
                      'The backend does not list this for this route.'
              }
              isDisabled={!supported}
            />
          )
        })}
      </RadioList>
      <Switch
        label="Decrypt HTTPS (MITM)"
        description={
          tlsInterceptApplies(mode)
            ? 'Records the decrypted requests and responses, and keeps the TLS session keys for the PCAP.'
            : 'Available with the guarded internet mode only.'
        }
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
          status={
            s.problems.torExitCountry
              ? { type: 'error', message: s.problems.torExitCountry }
              : undefined
          }
        />
      )}
    </VStack>
  )
}

/** Applications / Hot fixes / Tools collection of the selected image
 * (addendum 4). The first two come from the image's build-time inventory
 * (APIARY#4224); the tools collection is uploaded here and placed into the
 * guest before the run (APIARY#4223), where the chosen routes take it. */
export function ImageTabs({ d, s }: { d: RunEditorState; s: Scope }) {
  const [tab, setTab] = useState<'apps' | 'fixes' | 'tools'>('apps')
  const inventory = inventoryOf(s)
  const tools = s.urlRun ? URL_ONLY : gate(s.spec, 'tools_upload')
  const full = d.state.tools.length >= MAX_TOOLS
  return (
    <VStack gap={3}>
      <TabList
        value={tab}
        onChange={(v) => setTab(v as typeof tab)}
        role="tablist"
        size="sm"
        hasDivider
      >
        <Tab
          value="apps"
          label={`Applications${inventory ? ` (${inventory.applications.length})` : ''}`}
          panelId="run-image-panel"
        />
        <Tab
          value="fixes"
          label={`Hot fixes${inventory ? ` (${inventory.hotfixes.length})` : ''}`}
          panelId="run-image-panel"
        />
        <Tab
          value="tools"
          label={`Tools collection${d.state.tools.length ? ` (${d.state.tools.length})` : ''}`}
          panelId="run-image-panel"
        />
      </TabList>
      <VStack gap={3} id="run-image-panel" role="tabpanel">
        {tab !== 'tools' && inventory && (
          <Text type="supporting">{`${inventory.os} ${inventory.osVersion} (${inventory.arch}), languages ${inventory.locales.join(', ') || 'not reported'}; read from the image when it was built (${inventory.generatedAt.slice(0, 10)}).`}</Text>
        )}
        {tab === 'apps' &&
          (inventory ? (
            <ScrollableArea
              label="Applications installed in the guest image"
              height={inventory.applications.length > 8 ? 320 : undefined}
            >
              <Table
                data={inventory.applications.map((a, i) => ({
                  id: `${i}`,
                  name: a.name,
                  version: a.version || '—',
                  publisher: a.publisher || '—',
                }))}
                columns={APP_COLUMNS}
                idKey="id"
                density="compact"
                textOverflow="wrap"
              />
            </ScrollableArea>
          ) : (
            <EmptyState
              title="No inventory for this image"
              description="The host has not reported what this guest image contains (sandbox/image-inventory.py runs when an image is built)."
            />
          ))}
        {tab === 'fixes' &&
          (inventory ? (
            inventory.hotfixes.length ? (
              <Table
                data={inventory.hotfixes.map((h, i) => ({
                  key: `${i}`,
                  id: h.id,
                  description: h.description,
                }))}
                columns={FIX_COLUMNS}
                idKey="key"
                density="compact"
              />
            ) : (
              <EmptyState
                title="No hot fixes"
                description="This image lists no installed update packages (a Linux image has none)."
              />
            )
          ) : (
            <EmptyState
              title="No inventory for this image"
              description="The host has not reported what this guest image contains."
            />
          ))}
        {tab === 'tools' && (
          <VStack gap={2}>
            <FileInput
              label="Upload files"
              value={null}
              onChange={(f) =>
                void d.addTools(Array.isArray(f) ? f : f ? [f] : [])
              }
              isMultiple
              maxSize={TOOL_LIMIT_BYTES}
              isDisabled={tools.isDisabled || full || d.state.toolsBusy}
              disabledMessage={
                full ? `At most ${MAX_TOOLS} files.` : tools.disabledMessage
              }
              placeholder="Files placed into the guest before the run"
              description={note(
                `Up to ${MAX_TOOLS} files, ${formatBytes(TOOL_LIMIT_BYTES)} each, 64 MiB in all. They land in C:\\Analysis\\Tools (Windows) or /opt/honeypot/tools (Linux), apart from the sample.`,
                tools,
              )}
            />
            {d.state.toolsFailed.map((failed) => (
              <Banner
                key={failed.id}
                status="error"
                title={`${failed.file.name} was not added`}
                description={failed.why}
                endContent={
                  <HStack gap={2}>
                    <Button
                      label={`Retry ${failed.file.name}`}
                      size="sm"
                      isDisabled={d.state.toolsBusy}
                      onClick={() => void d.retryTool(failed)}
                    />
                    <Button
                      label={`Remove ${failed.file.name}`}
                      size="sm"
                      variant="ghost"
                      onClick={() => d.dropFailedTool(failed.id)}
                    />
                  </HStack>
                }
              />
            ))}
            {d.state.tools.map((t) => (
              <HStack key={`${t.sha256}-${t.name}`} gap={2} vAlign="center">
                <Text type="body">{t.name}</Text>
                <Text type="supporting">{`${formatBytes(t.size)} · ${t.kind} · ${t.sha256.slice(0, 12)}…`}</Text>
                <Button
                  label={`Remove ${t.name}`}
                  size="sm"
                  variant="ghost"
                  onClick={() => d.removeTool(t.sha256, t.name)}
                />
              </HStack>
            ))}
          </VStack>
        )}
      </VStack>
    </VStack>
  )
}
