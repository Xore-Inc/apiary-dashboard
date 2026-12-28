/**
 * Run-option helpers shared by the analysis-run dialog (APIARY #4102): the
 * defaults a route's own spec gives, the capability lookup, and the same
 * command-line rules the backend applies. Nothing here decides what a route
 * supports; that is the backend's capability list.
 */
import type { RouteRunSpec, SandboxRunOptions } from '#/data/types'
import { DEFAULT_NETWORK_MODE, DEFAULT_TOR_COUNTRY } from '#/lib/networkModes'
import type { RunOptionRoute } from '#/lib/runPlan'

/** The backend's defaults for a route, read from its own spec: the first
 * start location and interaction mode, and the spec's default duration. */
export function defaultRunOptions(spec: RouteRunSpec): SandboxRunOptions {
  return {
    durationSeconds: spec.durationDefaultSeconds,
    startLocation: spec.startLocations[0]?.id ?? '',
    startSubfolder: '',
    workingDirectory: '',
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
    guestImage: spec.guestImages[0]?.id ?? 'default',
    liveVideo: false,
    controlMode: 'automatic',
    extendMaxSeconds: Math.min(300, spec.control.extendMaxSeconds),
    idleFallbackSeconds: spec.control.idleFallbackDefaultSeconds,
    automationProfile: '',
  }
}

/** A spec with nothing listed, for a route the backend has not answered for yet. */
export const emptyRunSpec = (route: string): RouteRunSpec => ({
  route,
  durationDefaultSeconds: 120,
  durationMaxSeconds: 120,
  durationMinSeconds: 30,
  capabilities: {},
  startLocations: [],
  workingDirectories: [],
  interactivity: [],
  locales: [],
  commandLinePeOnly: false,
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
})

/** Whether a route honours an option, and why not when it does not. */
export function capability(
  spec: RouteRunSpec,
  option: string,
): { supported: boolean; reason: string } {
  return (
    spec.capabilities[option] ?? {
      supported: false,
      reason: 'The backend does not list this option for this route.',
    }
  )
}

/** Command lines a run can start from. Values, not promises: the backend
 * checks each one again (run_options.rs `split_command_line`). */
export const COMMAND_LINE_PRESETS: Record<
  RunOptionRoute,
  Array<{ value: string; label: string }>
> = {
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
  'windows-sandbox': [
    { value: '', label: 'No arguments' },
    { value: '/S', label: 'Silent install (/S)' },
    { value: '/quiet', label: 'Quiet (/quiet)' },
  ],
  'browser-check': [{ value: '', label: 'No arguments' }],
}

/** The same rules the backend applies, for the message under the field. */
export function commandLineProblem(
  value: string,
  route: RunOptionRoute,
): string | undefined {
  if (value.trim() === '') return undefined
  if (value.length > 512) return 'Keep the command line to 512 characters.'
  if ([...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    return 'The command line may not contain control characters.'
  if (value.includes('\\'))
    return 'Use forward slashes; backslashes are refused.'
  if (route === 'cape' && value.includes(','))
    return 'CAPE splits its options on commas; remove the comma.'
  let quote: string | null = null
  for (const c of value) {
    if (quote) {
      if (c === quote) quote = null
    } else if (c === '"' || c === "'") quote = c
  }
  if (quote) return 'Close the quote.'
  return undefined
}

/** Whether the dialog's Live video switch can be turned on (APIARY#4220): a
 * sandbox analyzer is picked and every picked route lists `live_video`. */
export function liveVideoGate(spec: RouteRunSpec | undefined): {
  isDisabled: boolean
  reason: string
} {
  if (!spec)
    return {
      isDisabled: true,
      reason:
        'Pick a sandbox analyzer: live video streams and records its guest.',
    }
  const cap = capability(spec, 'live_video')
  return cap.supported
    ? { isDisabled: false, reason: '' }
    : { isDisabled: true, reason: cap.reason }
}

/** The interaction choices with analyst control (`live`) held back until
 * live video is on: the backend refuses `live` without it. */
export function interactivityChoices(
  spec: RouteRunSpec,
  liveVideo: boolean,
): Array<{
  value: string
  label: string
  disabled: boolean
  description?: string
}> {
  return spec.interactivity.map((c) => {
    const needsVideo = c.id === 'live' && !liveVideo
    const disabled = !c.supported || needsVideo
    return {
      value: c.id,
      label: c.label,
      disabled,
      description: !c.supported
        ? c.reason
        : needsVideo
          ? 'Turn on Live video first.'
          : undefined,
    }
  })
}
