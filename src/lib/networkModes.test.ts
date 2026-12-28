import { describe, expect, it } from 'vitest'
import {
  NETWORK_MODES,
  hasNetworkModes,
  networkModeLabel,
  networkModeOptions,
  networkProblems,
  networkSummary,
  torCountryOptions,
  withNetworkMode,
} from './networkModes'
import type { RouteRunSpec, SandboxRunOptions } from '#/data/types'

const choice = (id: string, supported: boolean, reason = '') => ({
  id,
  label: id.toUpperCase(),
  supported,
  reason,
})
const spec: Pick<RouteRunSpec, 'networkModes' | 'torCountries'> = {
  networkModes: [
    choice('isolated', true),
    choice('fakenet', true),
    choice('mitm', false, 'the isolation probe has not passed'),
    choice('tor', false, 'no provider configured'),
    choice('guarded', true),
    choice('proxy', false, 'no proxy configured'),
  ],
  torCountries: [
    choice('any', true),
    choice('de', true),
    choice('ru', false, 'no exit nodes'),
  ],
}
const own: SandboxRunOptions = {
  durationSeconds: 120,
  startLocation: '',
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
  interactivity: 'default',
  networkMode: 'isolated',
  tlsIntercept: false,
  torExitCountry: 'any',
  guestImage: 'default',
  liveVideo: false,
  controlMode: 'automatic',
  extendMaxSeconds: 0,
  idleFallbackSeconds: 0,
  automationProfile: '',
}

describe('networkModeOptions', () => {
  it('lists all six modes in order, disabled with the host reason when unsupported', () => {
    const options = networkModeOptions(spec)
    expect(options.map((o) => o.value)).toEqual(NETWORK_MODES.map((m) => m.id))
    expect(options.filter((o) => o.disabled).map((o) => o.value)).toEqual([
      'mitm',
      'tor',
      'proxy',
    ])
    expect(options.find((o) => o.value === 'tor')?.description).toBe(
      'no provider configured',
    )
    expect(options.find((o) => o.value === 'guarded')?.disabled).toBe(false)
  })

  it('disables a mode the backend did not list, and says so', () => {
    const options = networkModeOptions({
      networkModes: [choice('isolated', true)],
    })
    expect(options.find((o) => o.value === 'tor')).toMatchObject({
      disabled: true,
      description: 'The backend does not list this for this route.',
    })
  })

  it('shows the picker only when the backend lists modes', () => {
    expect(hasNetworkModes(spec)).toBe(true)
    expect(hasNetworkModes({ networkModes: [] })).toBe(false)
  })
})

describe('torCountryOptions', () => {
  it('disables unsupported countries with their reason and always offers any', () => {
    expect(
      torCountryOptions(spec).map((o) => [o.value, o.disabled, o.description]),
    ).toEqual([
      ['any', false, undefined],
      ['de', false, undefined],
      ['ru', true, 'no exit nodes'],
    ])
    expect(torCountryOptions({ torCountries: [] })[0]).toMatchObject({
      value: 'any',
      disabled: false,
    })
  })
})

describe('withNetworkMode', () => {
  it('keeps the TLS switch only for guarded and the exit country only for tor', () => {
    const guarded = withNetworkMode({ ...own, tlsIntercept: true }, 'guarded')
    expect(guarded).toMatchObject({
      networkMode: 'guarded',
      tlsIntercept: true,
    })
    expect(withNetworkMode(guarded, 'fakenet').tlsIntercept).toBe(false)
    expect(
      withNetworkMode({ ...own, torExitCountry: 'de' }, 'tor').torExitCountry,
    ).toBe('de')
    expect(
      withNetworkMode(
        { ...own, networkMode: 'tor', torExitCountry: 'de' },
        'guarded',
      ).torExitCountry,
    ).toBe('any')
  })
})

describe('networkProblems', () => {
  it('is empty for the supported default and refuses an unsupported mode with its reason', () => {
    expect(networkProblems(own, spec)).toEqual({})
    expect(networkProblems({ ...own, networkMode: 'tor' }, spec)).toEqual({
      networkMode: 'no provider configured',
    })
    expect(
      networkProblems({ ...own, networkMode: 'unknown' }, spec).networkMode,
    ).toBeDefined()
  })

  it('refuses TLS interception outside guarded and an unsupported exit country', () => {
    expect(
      networkProblems(
        { ...own, networkMode: 'fakenet', tlsIntercept: true },
        spec,
      ).tlsIntercept,
    ).toBeDefined()
    expect(
      networkProblems(
        { ...own, networkMode: 'guarded', tlsIntercept: true },
        spec,
      ),
    ).toEqual({})
    const tor = {
      ...spec,
      networkModes: spec.networkModes.map((c) =>
        c.id === 'tor' ? { ...c, supported: true } : c,
      ),
    }
    expect(
      networkProblems(
        { ...own, networkMode: 'tor', torExitCountry: 'ru' },
        tor,
      ),
    ).toEqual({ torExitCountry: 'no exit nodes' })
    expect(
      networkProblems(
        { ...own, networkMode: 'tor', torExitCountry: 'de' },
        tor,
      ),
    ).toEqual({})
  })

  it('has nothing to say when the backend lists no modes', () => {
    expect(
      networkProblems(
        { ...own, networkMode: 'tor' },
        { networkModes: [], torCountries: [] },
      ),
    ).toEqual({})
  })
})

describe('labels', () => {
  it('uses the backend label, then the page label, then the id', () => {
    expect(networkModeLabel('tor', spec)).toBe('TOR')
    expect(networkModeLabel('guarded')).toBe('Guarded internet')
    expect(networkModeLabel('newmode')).toBe('newmode')
    expect(networkModeLabel('')).toBe('Isolated')
  })

  it('summarizes the mode with what is on top of it', () => {
    expect(
      networkSummary({ ...own, networkMode: 'guarded', tlsIntercept: true }),
    ).toBe('Guarded internet, decrypting HTTPS')
    expect(
      networkSummary({ ...own, networkMode: 'tor', torExitCountry: 'de' }),
    ).toBe('Tor, exit DE')
    expect(networkSummary(own)).toBe('Isolated')
  })
})
