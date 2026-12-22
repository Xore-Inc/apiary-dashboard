import { describe, expect, it } from 'vitest'
import { STATIC_SECTIONS, impliedStaticSection } from './analyzers/sections'
import { entityTabs } from './ViewTabs'

const tabs = () => [
  { id: 'overview', label: 'Overview' },
  { id: 'breakdown', label: 'Breakdown' },
]
const model = (pathname: string, aliases?: Record<string, string>) =>
  entityTabs({
    label: 'Source IP views',
    basePath: (params) => `/sources/${params.ip}`,
    tabs,
    aliases,
  })({ params: { ip: '203.0.113.42' }, pathname, search: {}, data: undefined })

describe('entityTabs aliases (#299)', () => {
  it('selects the tab a folded old path redirects to, as the client does after the redirect', () => {
    expect(
      model('/sources/203.0.113.42/alerts', { alerts: 'breakdown' }).value,
    ).toBe('breakdown')
  })

  it('without an alias an unknown path still falls back to the first tab', () => {
    expect(model('/sources/203.0.113.42/alerts').value).toBe('overview')
    expect(
      model('/sources/203.0.113.42/breakdown', { alerts: 'breakdown' }).value,
    ).toBe('breakdown')
  })
})

describe('sections an older address implies (#450)', () => {
  const section = (search: Record<string, unknown>) =>
    entityTabs({
      label: 'Payload views',
      basePath: (params) => `/payloads/${params.hash}`,
      tabs: () => [
        { id: 'overview', label: 'Overview' },
        {
          id: 'static',
          label: 'Static',
          sections: STATIC_SECTIONS,
          impliedSection: impliedStaticSection,
        },
      ],
    })({
      params: { hash: 'a' },
      pathname: '/payloads/a/static',
      search,
      data: undefined,
    }).section

  it('opens a strings page from before the sections on Strings', () => {
    expect(section({ strings_page: 2 })).toBe('strings')
    expect(section({ strings_page: 2, section: 'bytes' })).toBe('bytes')
    expect(section({})).toBe('findings')
  })
})
