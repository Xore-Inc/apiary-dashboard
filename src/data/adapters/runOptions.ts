/**
 * Wire <-> page mapping for run options and presets (APIARY #4102). The page
 * shape is camelCase; the backend's run_options.rs and run_presets.rs are
 * snake_case. Nothing here decides what a route supports: that is the
 * backend's capability list, passed through as it arrives.
 */
import type {
  AutomationProfile,
  AutomationProfiles,
  RouteRunSpec,
  RunChoice,
  RunPreset,
  RunPresetPrefs,
  RunPrivacy,
  SandboxRunOptions,
  SharedRunView,
  RunShareAccess,
} from '#/data/types'
import { runState } from '#/data/runState'
import type {
  SharedRunViewWire,
  RunShareAccessWire,
  RouteRunSpecWire,
  RunChoiceWire,
  RunPresetPrefsWire,
  RunPresetWire,
  RunPrivacyWire,
  SandboxRunOptionsWire,
  AutomationProfileWire,
  AutomationProfilesWire,
} from '#/data/contracts/evidence'

const choiceOf = (wire: RunChoiceWire): RunChoice => ({
  id: wire.id,
  label: wire.label,
  supported: wire.supported,
  reason: wire.reason,
})

export function runSpecOf(wire: RouteRunSpecWire): RouteRunSpec {
  return {
    route: wire.route,
    durationDefaultSeconds: wire.duration_default_seconds,
    durationMaxSeconds: wire.duration_max_seconds,
    durationMinSeconds: wire.duration_min_seconds,
    capabilities: Object.fromEntries(
      wire.capabilities.map((c) => [
        c.option,
        { supported: c.supported, reason: c.reason },
      ]),
    ),
    startLocations: wire.start_locations.map(choiceOf),
    workingDirectories: (wire.working_directories ?? []).map(choiceOf),
    interactivity: wire.interactivity.map(choiceOf),
    locales: wire.locales.map(choiceOf),
    commandLinePeOnly: wire.command_line_pe_only,
    networkModes: (wire.network_modes ?? []).map(choiceOf),
    torCountries: (wire.tor_countries ?? []).map(choiceOf),
    guestImages: (wire.guest_images ?? []).map(choiceOf),
    targets: wire.targets ?? ['file'],
    browsers: (wire.browsers ?? []).map(choiceOf),
    softwareSets: (wire.software_sets ?? []).map(choiceOf),
    control: {
      modes: (wire.control?.control_modes ?? []).map(choiceOf),
      extendMaxSeconds: wire.control?.extend_max_seconds ?? 0,
      idleFallbackDefaultSeconds:
        wire.control?.idle_fallback_default_seconds ?? 120,
      rebootReason: wire.control?.reboot_reason ?? '',
      // APIARY#4370: CAPE keeps its own timer, and its own human module is the automation.
      fixedEndReason: wire.control?.fixed_end_reason ?? '',
      automationReason: wire.control?.automation_reason ?? '',
    },
    inventory: Object.fromEntries(
      Object.entries(wire.inventory ?? {}).map(([image, inv]) => [
        image,
        {
          image: inv.image,
          generatedAt: inv.generated_at,
          os: inv.os,
          osVersion: inv.os_version,
          arch: inv.arch,
          locales: inv.locales,
          softwareSets: inv.software_sets,
          browsers: inv.browsers,
          applications: inv.applications,
          hotfixes: inv.hotfixes,
        },
      ]),
    ),
  }
}

export function sandboxRunOptionsOf(
  wire: SandboxRunOptionsWire,
): SandboxRunOptions {
  return {
    durationSeconds: wire.duration_seconds,
    startLocation: wire.start_location,
    startSubfolder: wire.start_subfolder ?? '',
    workingDirectory: wire.working_directory ?? '',
    changeExtension: wire.change_extension,
    hideSource: wire.hide_source,
    commandLine: wire.command_line,
    browser: wire.browser,
    autoConfirmUac: wire.auto_confirm_uac,
    elevate: wire.elevate,
    softwareSet: wire.software_set,
    locale: wire.locale,
    interactivity: wire.interactivity,
    networkMode: wire.network_mode || 'isolated',
    tlsIntercept: wire.tls_intercept ?? false,
    torExitCountry: wire.tor_exit_country || 'any',
    guestImage: wire.guest_image || 'default',
    liveVideo: wire.live_video ?? false,
    controlMode: wire.control_mode || 'automatic',
    extendMaxSeconds: wire.extend_max_seconds ?? 0,
    idleFallbackSeconds: wire.idle_fallback_seconds ?? 0,
    automationProfile: wire.automation_profile ?? '',
  }
}

export function wireSandboxRunOptions(
  options: SandboxRunOptions,
): SandboxRunOptionsWire {
  return {
    duration_seconds: options.durationSeconds,
    start_location: options.startLocation,
    // APIARY#4673: sent only when set; a backend from before refuses the fields.
    ...(options.startSubfolder
      ? { start_subfolder: options.startSubfolder }
      : {}),
    ...(options.workingDirectory
      ? { working_directory: options.workingDirectory }
      : {}),
    change_extension: options.changeExtension,
    hide_source: options.hideSource,
    command_line: options.commandLine,
    browser: options.browser,
    auto_confirm_uac: options.autoConfirmUac,
    elevate: options.elevate,
    software_set: options.softwareSet,
    locale: options.locale,
    interactivity: options.interactivity,
    network_mode: options.networkMode,
    tls_intercept: options.tlsIntercept,
    tor_exit_country: options.torExitCountry,
    // Sent only when it names an image: routes with one image take it blank, and a backend from before APIARY#4227 refuses the field.
    ...(options.guestImage && options.guestImage !== 'default'
      ? { guest_image: options.guestImage }
      : {}),
    // Sent only when on: a backend from before APIARY#4220 refuses the field.
    ...(options.liveVideo ? { live_video: true } : {}),
    // APIARY#4338: sent only when they say something; a backend from before refuses the fields.
    ...(options.controlMode && options.controlMode !== 'automatic'
      ? {
          control_mode: options.controlMode,
          extend_max_seconds: options.extendMaxSeconds,
          idle_fallback_seconds: options.idleFallbackSeconds,
        }
      : {}),
    ...(options.automationProfile
      ? { automation_profile: options.automationProfile }
      : {}),
  }
}

/** APIARY#4338: a profile from the backend's answer. */
export function automationProfileOf(
  wire: AutomationProfileWire,
): AutomationProfile {
  return {
    id: wire.id,
    owner: wire.owner,
    name: wire.name,
    description: wire.description,
    builtin: wire.builtin,
    editable: wire.editable === true,
    actions: {
      clickDialogs: wire.actions.click_dialogs,
      extraLabels: wire.actions.extra_labels ?? [],
      moveMouse: wire.actions.move_mouse,
      scroll: wire.actions.scroll,
      typeText: wire.actions.type_text,
      openDocuments: wire.actions.open_documents,
      enableMacros: wire.actions.enable_macros,
      browseUrls: wire.actions.browse_urls ?? [],
      reboot: wire.actions.reboot === true,
    },
    timing: {
      startDelaySeconds: wire.timing.start_delay_seconds,
      intervalMinMs: wire.timing.interval_min_ms,
      intervalMaxMs: wire.timing.interval_max_ms,
      rebootAfterSeconds: wire.timing.reboot_after_seconds ?? 60,
    },
    analyzersAfter: wire.analyzers_after ?? [],
    defaultsFor: wire.defaults_for ?? [],
    updatedAt: wire.updated_at,
  }
}

export function automationProfilesOf(
  wire: AutomationProfilesWire,
): AutomationProfiles {
  return {
    profiles: wire.profiles.map(automationProfileOf),
    defaults: wire.defaults ?? {},
    types: wire.types ?? [],
    analyzersAfter: wire.analyzers_after ?? [],
    rebootReason: wire.reboot_reason ?? '',
    rebootRoutes: wire.reboot_routes ?? [],
    rebootUnsupported: wire.reboot_unsupported ?? '',
  }
}

/** The body a profile save sends. */
export function automationProfileBody(
  p: Pick<
    AutomationProfile,
    | 'name'
    | 'description'
    | 'actions'
    | 'timing'
    | 'analyzersAfter'
    | 'defaultsFor'
  >,
) {
  return {
    name: p.name,
    description: p.description,
    actions: {
      click_dialogs: p.actions.clickDialogs,
      extra_labels: p.actions.extraLabels,
      move_mouse: p.actions.moveMouse,
      scroll: p.actions.scroll,
      type_text: p.actions.typeText,
      open_documents: p.actions.openDocuments,
      enable_macros: p.actions.enableMacros,
      browse_urls: p.actions.browseUrls,
      reboot: p.actions.reboot,
    },
    timing: {
      start_delay_seconds: p.timing.startDelaySeconds,
      interval_min_ms: p.timing.intervalMinMs,
      interval_max_ms: p.timing.intervalMaxMs,
      reboot_after_seconds: p.timing.rebootAfterSeconds,
    },
    analyzers_after: p.analyzersAfter,
    defaults_for: p.defaultsFor,
  }
}

export function runPrivacyOf(wire: RunPrivacyWire): RunPrivacy {
  return {
    visibility:
      wire.visibility === 'team'
        ? 'team'
        : wire.visibility === 'link'
          ? 'link'
          : 'only_me',
    autoDeleteDays: wire.auto_delete_days,
  }
}

export function wireRunPrivacy(privacy: RunPrivacy): RunPrivacyWire {
  // A preset stores the visibility, not links: links are made per run (APIARY#4228).
  const links = privacy.visibility === 'link' ? (privacy.shareLinks ?? []) : []
  return {
    visibility: privacy.visibility,
    auto_delete_days: privacy.autoDeleteDays,
    ...(links.length
      ? {
          share_links: links.map((l) => ({
            label: l.label,
            expires_in_days: l.expiresInDays,
          })),
        }
      : {}),
  }
}

export function runPresetOf(wire: RunPresetWire): RunPreset {
  return {
    id: wire.id,
    name: wire.name,
    routeOptions: Object.fromEntries(
      Object.entries(wire.route_options).map(([route, options]) => [
        route,
        sandboxRunOptionsOf(options),
      ]),
    ),
    analyzers: wire.analyzers ?? [],
    privacy: runPrivacyOf(wire.privacy),
    updatedAt: wire.updated_at,
  }
}

/** A link's counts, lock state and access log, from the backend's answer. */
export function runShareAccessOf(wire: RunShareAccessWire): RunShareAccess {
  return {
    shareId: wire.share_id,
    views: wire.views,
    lastAccessAt: wire.last_access_at,
    failedAttempts: wire.failed_attempts,
    lockedAt: wire.locked_at,
    hasCode: wire.has_code,
    entries: wire.entries.map((e) => ({
      at: e.at,
      via: e.via === 'user' ? 'user' : 'code',
      user: e.user,
      outcome:
        e.outcome === 'ok'
          ? 'ok'
          : e.outcome === 'locked'
            ? 'locked'
            : 'bad_code',
      client: e.client,
      userAgent: e.user_agent,
    })),
  }
}

/** The redacted report a share link shows, from the backend's view. */
export function sharedRunViewOf(wire: SharedRunViewWire): SharedRunView {
  return {
    run: {
      id: wire.run.id,
      payloadSha256: wire.run.payload_sha256,
      state: runState(wire.run.state),
      createdAt: wire.run.created_at,
      updatedAt: wire.run.updated_at,
      tags: wire.run.tags ?? [],
      children: wire.run.children.map((c) => ({
        analyzerId: c.analyzer_id,
        displayName: c.display_name,
        state: runState(c.state),
        summary: c.summary,
      })),
    },
    share: { id: wire.share.id, expiresAt: wire.share.expires_at },
  }
}

export function runPresetPrefsOf(wire: RunPresetPrefsWire): RunPresetPrefs {
  return { autosave: wire.autosave, selectedPreset: wire.selected_preset }
}

/** The body the save call sends: name, the picked analyzers, each route's options, and privacy. */
export function runPresetBody(input: {
  name: string
  routeOptions: Record<string, SandboxRunOptions>
  analyzers: string[]
  privacy: RunPrivacy
}) {
  return {
    name: input.name,
    analyzers: input.analyzers,
    route_options: Object.fromEntries(
      Object.entries(input.routeOptions).map(([route, options]) => [
        route,
        wireSandboxRunOptions(options),
      ]),
    ),
    privacy: wireRunPrivacy(input.privacy),
  }
}
