/**
 * Wire <-> page mapping for run options and presets (APIARY #4102). The page
 * shape is camelCase; the backend's run_options.rs and run_presets.rs are
 * snake_case. Nothing here decides what a route supports: that is the
 * backend's capability list, passed through as it arrives.
 */
import type { RouteRunSpec, RunChoice, RunPreset, RunPresetPrefs, RunPrivacy, SandboxRunOptions } from '#/data/types'
import type {
  RouteRunSpecWire,
  RunChoiceWire,
  RunPresetPrefsWire,
  RunPresetWire,
  RunPrivacyWire,
  SandboxRunOptionsWire,
} from '#/data/contracts/evidence'

const choiceOf = (wire: RunChoiceWire): RunChoice => ({ id: wire.id, label: wire.label, supported: wire.supported, reason: wire.reason })

export function runSpecOf(wire: RouteRunSpecWire): RouteRunSpec {
  return {
    route: wire.route,
    durationDefaultSeconds: wire.duration_default_seconds,
    durationMaxSeconds: wire.duration_max_seconds,
    durationMinSeconds: wire.duration_min_seconds,
    capabilities: Object.fromEntries(wire.capabilities.map((c) => [c.option, { supported: c.supported, reason: c.reason }])),
    startLocations: wire.start_locations.map(choiceOf),
    interactivity: wire.interactivity.map(choiceOf),
    locales: wire.locales.map(choiceOf),
    commandLinePeOnly: wire.command_line_pe_only,
  }
}

export function sandboxRunOptionsOf(wire: SandboxRunOptionsWire): SandboxRunOptions {
  return {
    durationSeconds: wire.duration_seconds,
    startLocation: wire.start_location,
    changeExtension: wire.change_extension,
    hideSource: wire.hide_source,
    commandLine: wire.command_line,
    browser: wire.browser,
    autoConfirmUac: wire.auto_confirm_uac,
    elevate: wire.elevate,
    softwareSet: wire.software_set,
    locale: wire.locale,
    interactivity: wire.interactivity,
  }
}

export function wireSandboxRunOptions(options: SandboxRunOptions): SandboxRunOptionsWire {
  return {
    duration_seconds: options.durationSeconds,
    start_location: options.startLocation,
    change_extension: options.changeExtension,
    hide_source: options.hideSource,
    command_line: options.commandLine,
    browser: options.browser,
    auto_confirm_uac: options.autoConfirmUac,
    elevate: options.elevate,
    software_set: options.softwareSet,
    locale: options.locale,
    interactivity: options.interactivity,
  }
}

export function runPrivacyOf(wire: RunPrivacyWire): RunPrivacy {
  return { visibility: wire.visibility === 'team' ? 'team' : 'only_me', autoDeleteDays: wire.auto_delete_days }
}

export function wireRunPrivacy(privacy: RunPrivacy): RunPrivacyWire {
  return { visibility: privacy.visibility, auto_delete_days: privacy.autoDeleteDays }
}

export function runPresetOf(wire: RunPresetWire): RunPreset {
  return {
    id: wire.id,
    name: wire.name,
    routeOptions: Object.fromEntries(Object.entries(wire.route_options).map(([route, options]) => [route, sandboxRunOptionsOf(options)])),
    privacy: runPrivacyOf(wire.privacy),
    updatedAt: wire.updated_at,
  }
}

export function runPresetPrefsOf(wire: RunPresetPrefsWire): RunPresetPrefs {
  return { autosave: wire.autosave, selectedPreset: wire.selected_preset }
}

/** The body the save call sends: name, each route's options, and privacy. */
export function runPresetBody(input: { name: string; routeOptions: Record<string, SandboxRunOptions>; privacy: RunPrivacy }) {
  return {
    name: input.name,
    route_options: Object.fromEntries(Object.entries(input.routeOptions).map(([route, options]) => [route, wireSandboxRunOptions(options)])),
    privacy: wireRunPrivacy(input.privacy),
  }
}
