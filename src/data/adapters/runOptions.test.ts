import { describe, expect, it } from 'vitest'
import {
  runPresetBody,
  runPresetOf,
  runSpecOf,
  sandboxRunOptionsOf,
  wireSandboxRunOptions,
} from './runOptions'
import type {
  RouteRunSpecWire,
  SandboxRunOptionsWire,
} from '#/data/contracts/evidence'

const base: SandboxRunOptionsWire = {
  duration_seconds: 120,
  start_location: 'desktop',
  change_extension: false,
  hide_source: false,
  command_line: '',
  browser: 'none',
  auto_confirm_uac: false,
  elevate: false,
  software_set: 'default',
  locale: 'default',
  interactivity: 'default',
}

describe('subfolder and working directory (APIARY#4673)', () => {
  it('are sent only when set, and read as empty when the backend leaves them out', () => {
    const plain = sandboxRunOptionsOf(base)
    expect(plain).toMatchObject({ startSubfolder: '', workingDirectory: '' })
    expect(wireSandboxRunOptions(plain)).not.toHaveProperty('start_subfolder')
    expect(wireSandboxRunOptions(plain)).not.toHaveProperty('working_directory')
    const set = { start_subfolder: 'My Tool/bin', working_directory: 'temp' }
    expect(
      wireSandboxRunOptions(sandboxRunOptionsOf({ ...base, ...set })),
    ).toMatchObject(set)
  })
})

const spec: RouteRunSpecWire = {
  route: 'linux-sandbox',
  duration_default_seconds: 120,
  duration_max_seconds: 300,
  duration_min_seconds: 30,
  capabilities: [],
  start_locations: [],
  interactivity: [],
  locales: [],
  command_line_pe_only: false,
  network_modes: [
    { id: 'isolated', label: 'Isolated', supported: true, reason: '' },
    {
      id: 'tor',
      label: 'Tor',
      supported: false,
      reason: 'no provider configured',
    },
  ],
  tor_countries: [
    { id: 'any', label: 'Any country', supported: true, reason: '' },
    {
      id: 'de',
      label: 'Germany',
      supported: false,
      reason: 'no exit in this country',
    },
  ],
}

describe('run options network fields', () => {
  it('reads the three network fields off the wire', () => {
    expect(
      sandboxRunOptionsOf({
        ...base,
        network_mode: 'guarded',
        tls_intercept: true,
        tor_exit_country: 'any',
      }),
    ).toMatchObject({
      networkMode: 'guarded',
      tlsIntercept: true,
      torExitCountry: 'any',
    })
  })

  it('reads blanks and absent fields as isolated, no interception and any country', () => {
    expect(
      sandboxRunOptionsOf({ ...base, network_mode: '', tor_exit_country: '' }),
    ).toMatchObject({
      networkMode: 'isolated',
      tlsIntercept: false,
      torExitCountry: 'any',
    })
    expect(sandboxRunOptionsOf(base)).toMatchObject({
      networkMode: 'isolated',
      tlsIntercept: false,
      torExitCountry: 'any',
    })
  })

  it('sends the three fields back as snake_case', () => {
    const wire = wireSandboxRunOptions({
      ...sandboxRunOptionsOf(base),
      networkMode: 'tor',
      tlsIntercept: false,
      torExitCountry: 'de',
    })
    expect(wire).toMatchObject({
      network_mode: 'tor',
      tls_intercept: false,
      tor_exit_country: 'de',
    })
  })

  it('keeps the network fields through a preset in both directions', () => {
    const preset = runPresetOf({
      id: 'p',
      owner: 'o',
      name: 'n',
      route_options: {
        'linux-sandbox': {
          ...base,
          network_mode: 'guarded',
          tls_intercept: true,
        },
      },
      privacy: { visibility: 'only_me', auto_delete_days: 0 },
      created_at: '',
      updated_at: '',
    })
    expect(preset.routeOptions['linux-sandbox']).toMatchObject({
      networkMode: 'guarded',
      tlsIntercept: true,
    })
    const body = runPresetBody({
      name: 'n',
      routeOptions: preset.routeOptions,
      analyzers: preset.analyzers,
      privacy: preset.privacy,
    })
    expect(body.route_options['linux-sandbox']).toMatchObject({
      network_mode: 'guarded',
      tls_intercept: true,
      tor_exit_country: 'any',
    })
  })

  it('passes the live mode and country lists with their reasons, and tolerates a backend without them', () => {
    const parsed = runSpecOf(spec)
    expect(parsed.networkModes).toEqual([
      { id: 'isolated', label: 'Isolated', supported: true, reason: '' },
      {
        id: 'tor',
        label: 'Tor',
        supported: false,
        reason: 'no provider configured',
      },
    ])
    expect(parsed.torCountries[1]).toEqual({
      id: 'de',
      label: 'Germany',
      supported: false,
      reason: 'no exit in this country',
    })
    const { network_modes: _m, tor_countries: _c, ...old } = spec
    expect(runSpecOf(old)).toMatchObject({ networkModes: [], torCountries: [] })
  })
})

describe('run presets and analyzers (#4102 addendum 6)', () => {
  const wire = {
    id: 'p',
    owner: 'o',
    name: 'n',
    route_options: {},
    privacy: { visibility: 'only_me', auto_delete_days: 0 },
    created_at: '',
    updated_at: '',
  }

  it('reads the stored analyzers and sends them back', () => {
    const preset = runPresetOf({
      ...wire,
      analyzers: ['deterministic', 'cape', 'github'],
    })
    expect(preset.analyzers).toEqual(['deterministic', 'cape', 'github'])
    expect(
      runPresetBody({
        name: 'n',
        routeOptions: {},
        analyzers: preset.analyzers,
        privacy: preset.privacy,
      }).analyzers,
    ).toEqual(['deterministic', 'cape', 'github'])
  })

  it('reads a preset saved before analyzers were stored as an empty list', () => {
    expect(runPresetOf(wire).analyzers).toEqual([])
  })
})

describe('guest image (APIARY#4227)', () => {
  it('reads the route images and the chosen image off the wire', () => {
    const images = [
      { id: 'win11', label: 'Windows 11', supported: true, reason: '' },
      {
        id: 'win10',
        label: 'Windows 10',
        supported: false,
        reason: 'golden image win10-sandbox.qcow2 is not built',
      },
    ]
    expect(
      runSpecOf({ ...spec, route: 'windows-sandbox', guest_images: images })
        .guestImages,
    ).toEqual(images)
    expect(runSpecOf(spec).guestImages).toEqual([])
    expect(
      sandboxRunOptionsOf({ ...base, guest_image: 'server2025' }).guestImage,
    ).toBe('server2025')
    expect(sandboxRunOptionsOf(base).guestImage).toBe('default')
  })

  it('sends the image only when it names one', () => {
    const options = sandboxRunOptionsOf(base)
    expect(wireSandboxRunOptions(options)).not.toHaveProperty('guest_image')
    expect(
      wireSandboxRunOptions({ ...options, guestImage: 'win10' }).guest_image,
    ).toBe('win10')
  })
})
