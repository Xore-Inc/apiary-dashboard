/**
 * Per-run network modes (APIARY #4102 phase 3). The mode ids and their order
 * are the backend's; which of them a host can use right now is the route
 * spec's live `network_modes` list. Nothing here decides support: a mode the
 * list marks unsupported, or omits, is shown disabled with the reason.
 */
import type { RouteRunSpec, RunChoice, SandboxRunOptions } from '#/data/types'

export type NetworkModeId =
  | 'isolated'
  | 'fakenet'
  | 'mitm'
  | 'tor'
  | 'guarded'
  | 'proxy'

/** The six modes, in the order the dialog lists them, with the text for each. */
export const NETWORK_MODES: ReadonlyArray<{
  id: NetworkModeId
  label: string
  description: string
}> = [
  {
    id: 'isolated',
    label: 'Isolated',
    description: 'No network leaves the sandbox. The default.',
  },
  {
    id: 'fakenet',
    label: 'Simulated internet',
    description:
      'The sandbox sees a simulated internet; nothing leaves the host.',
  },
  {
    id: 'mitm',
    label: 'Intercepted traffic',
    description:
      'Traffic is routed through the intercepting proxy and recorded.',
  },
  {
    id: 'tor',
    label: 'Tor',
    description: 'Traffic leaves through the Tor network.',
  },
  {
    id: 'guarded',
    label: 'Guarded internet',
    description: 'Real internet through the gateway, with its egress guard.',
  },
  {
    id: 'proxy',
    label: 'Proxy',
    description: 'Traffic leaves through the configured proxy.',
  },
]

export const DEFAULT_NETWORK_MODE: NetworkModeId = 'isolated'
export const DEFAULT_TOR_COUNTRY = 'any'

const NOT_LISTED = 'The backend does not list this for this route.'

/** The text for a mode id the page does not know, so a newer backend's mode still reads. */
export function networkModeLabel(
  id: string,
  spec?: Pick<RouteRunSpec, 'networkModes'>,
): string {
  const wire = id
    ? spec?.networkModes.find((c) => c.id === id)?.label
    : undefined
  return (
    wire ||
    NETWORK_MODES.find((m) => m.id === id)?.label ||
    id ||
    NETWORK_MODES[0].label
  )
}

/** One picker entry: the six modes, each with the host's live support. A list
 * that is empty means the backend predates network modes, so the picker is
 * not shown at all (see `hasNetworkModes`). */
export function networkModeOptions(
  spec: Pick<RouteRunSpec, 'networkModes'>,
): Array<{
  value: string
  label: string
  disabled: boolean
  description: string
}> {
  const listed = new Map(spec.networkModes.map((c) => [c.id, c]))
  const known = NETWORK_MODES.map((m) => {
    const live = listed.get(m.id)
    const supported = live?.supported ?? false
    return {
      value: m.id,
      label: live?.label || m.label,
      disabled: !supported,
      description: supported ? m.description : live?.reason || NOT_LISTED,
    }
  })
  const extra = spec.networkModes
    .filter((c) => !NETWORK_MODES.some((m) => m.id === c.id))
    .map((c) => ({
      value: c.id,
      label: c.label,
      disabled: !c.supported,
      description: c.supported ? '' : c.reason,
    }))
  return [...known, ...extra]
}

export const hasNetworkModes = (
  spec: Pick<RouteRunSpec, 'networkModes'>,
): boolean => spec.networkModes.length > 0

export function torCountryOptions(
  spec: Pick<RouteRunSpec, 'torCountries'>,
): Array<{
  value: string
  label: string
  disabled: boolean
  description?: string
}> {
  const list: RunChoice[] = spec.torCountries.some(
    (c) => c.id === DEFAULT_TOR_COUNTRY,
  )
    ? spec.torCountries
    : [
        {
          id: DEFAULT_TOR_COUNTRY,
          label: 'Any country',
          supported: true,
          reason: '',
        },
        ...spec.torCountries,
      ]
  return list.map((c) => ({
    value: c.id,
    label: c.label,
    disabled: !c.supported,
    description: c.supported ? undefined : c.reason,
  }))
}

/** The MITM toggle applies to the guarded mode only. */
export const tlsInterceptApplies = (mode: string): boolean => mode === 'guarded'
export const torCountryApplies = (mode: string): boolean => mode === 'tor'

/** The options a patch to the mode leaves valid: the TLS switch and the exit
 * country only mean something in their own mode, so a change of mode resets them. */
export function withNetworkMode(
  own: SandboxRunOptions,
  mode: string,
): SandboxRunOptions {
  return {
    ...own,
    networkMode: mode,
    tlsIntercept: tlsInterceptApplies(mode) ? own.tlsIntercept : false,
    torExitCountry: torCountryApplies(mode)
      ? own.torExitCountry
      : DEFAULT_TOR_COUNTRY,
  }
}

/** Why the picked network settings cannot be queued, keyed by field, from the host's live list. */
export function networkProblems(
  own: SandboxRunOptions,
  spec: Pick<RouteRunSpec, 'networkModes' | 'torCountries'>,
): Record<string, string> {
  if (!hasNetworkModes(spec)) return {}
  const problems: Record<string, string> = {}
  const mode = own.networkMode || DEFAULT_NETWORK_MODE
  const live = spec.networkModes.find((c) => c.id === mode)
  if (!live) problems.networkMode = NOT_LISTED
  else if (!live.supported)
    problems.networkMode =
      live.reason || 'This mode is not available on this host.'
  if (own.tlsIntercept && !tlsInterceptApplies(mode))
    problems.tlsIntercept = 'Decrypting HTTPS needs the guarded internet mode.'
  if (
    torCountryApplies(mode) &&
    own.torExitCountry &&
    own.torExitCountry !== DEFAULT_TOR_COUNTRY
  ) {
    const country = spec.torCountries.find((c) => c.id === own.torExitCountry)
    if (!country) problems.torExitCountry = NOT_LISTED
    else if (!country.supported)
      problems.torExitCountry =
        country.reason || 'This exit country is not available.'
  }
  return problems
}

/** One line for the review step and the report: the mode, plus what is on top of it. */
export function networkSummary(
  own: Pick<
    SandboxRunOptions,
    'networkMode' | 'tlsIntercept' | 'torExitCountry'
  >,
  spec?: Pick<RouteRunSpec, 'networkModes'>,
): string {
  const parts = [networkModeLabel(own.networkMode, spec)]
  if (own.networkMode === 'guarded' && own.tlsIntercept)
    parts.push('decrypting HTTPS')
  if (own.networkMode === 'tor')
    parts.push(
      `exit ${own.torExitCountry && own.torExitCountry !== DEFAULT_TOR_COUNTRY ? own.torExitCountry.toUpperCase() : 'any country'}`,
    )
  return parts.join(', ')
}
