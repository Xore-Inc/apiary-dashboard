import { describe, expect, it } from 'vitest'
import {
  accountLinks,
  eventToolLinks,
  flowToolLinks,
  virusTotalLink,
} from './toolLinks'

const links = {
  kibana: 'https://kibana.example.test/',
  evebox: 'https://evebox.example.test',
  arkime: 'https://arkime.example.test',
}
const event = {
  srcIp: '198.51.100.7',
  timestamp: '2026-09-24T12:00:00.000Z',
  communityId: '1:ab+c/d=',
}

describe('eventToolLinks', () => {
  it('pivots on the flow, encoded whole', () => {
    const [evebox, kibana, arkime] = eventToolLinks(event, links)
    expect(evebox.href).toBe(
      'https://evebox.example.test/#/inbox?q=community_id%3A%221%3Aab%2Bc%2Fd%3D%22',
    )
    expect(kibana.href).toContain(
      'https://kibana.example.test/app/discover#/?_g=',
    )
    expect(decodeURIComponent(kibana.href)).toContain(
      "from:'2026-09-24T11:55:00.000Z',to:'2026-09-24T12:05:00.000Z'",
    )
    expect(decodeURIComponent(arkime.href)).toContain(
      'expression=communityId == "1:ab+c/d="',
    )
  })

  it('falls back to the source address', () => {
    const [evebox, , arkime] = eventToolLinks(
      { ...event, communityId: undefined },
      links,
    )
    expect(evebox.href).toBe(
      'https://evebox.example.test/#/inbox?q=198.51.100.7',
    )
    expect(decodeURIComponent(arkime.href)).toContain(
      'expression=ip == 198.51.100.7',
    )
  })

  // #572: Arkime reads `date=-1` as everything it keeps, and a Community ID
  // repeats when the same tuple is used again on another day.
  const arkimeOf = (patch: Partial<typeof event>) =>
    new URL(
      eventToolLinks({ ...event, ...patch }, { arkime: links.arkime })[0].href,
    )

  it('bounds a flow pivot to the time of the event', () => {
    const at = Date.parse(event.timestamp) / 1000
    const url = arkimeOf({})
    expect(url.searchParams.get('startTime')).toBe(String(at - 300))
    expect(url.searchParams.get('stopTime')).toBe(String(at + 300))
    expect(url.searchParams.get('date')).toBeNull()
    expect(url.searchParams.get('expression')).toBe(
      'communityId == "1:ab+c/d="',
    )
    // The same flow id on another day opens another window.
    expect(
      arkimeOf({ timestamp: '2026-09-25T12:00:00.000Z' }).searchParams.get(
        'startTime',
      ),
    ).toBe(String(at + 86_400 - 300))
    // An offset is a way of writing the same instant.
    expect(arkimeOf({ timestamp: '2026-09-24T14:00:00+02:00' }).href).toBe(
      url.href,
    )
  })

  it.each(['', 'not a time'])(
    'keeps the other links when the time is "%s"',
    (timestamp) => {
      const out = eventToolLinks({ ...event, timestamp }, links)
      expect(out.map((l) => l.tool)).toEqual(['EveBox', 'Arkime'])
      expect(out[1].href).toContain('date=-1')
      expect(out[1].purpose).toMatch(/all days/)
      expect(
        eventToolLinks({ ...event, timestamp }, { kibana: links.kibana }),
      ).toEqual([])
    },
  )

  it('says that a source search covers every day', () => {
    const [arkime] = eventToolLinks(
      { ...event, communityId: undefined },
      { arkime: links.arkime },
    )
    expect(arkime.href).toContain('date=-1')
    expect(arkime.purpose).toMatch(/all days/)
  })

  it('has nothing to look for without a flow and a source', () => {
    expect(
      eventToolLinks({ ...event, communityId: undefined, srcIp: '' }, links),
    ).toEqual([])
  })

  it('leaves out tools that are not deployed', () => {
    expect(
      eventToolLinks(event, {
        evebox: 'https://evebox.example',
        arkime: 'not a url',
      }),
    ).toEqual([])
  })
})

describe('flowToolLinks', () => {
  const flow = {
    communityId: '1:ab+c/d=',
    first: '2026-09-24T12:00:00Z',
    last: '2026-09-24T12:01:00Z',
  }

  it('covers the span of the flow, with a margin', () => {
    const [arkime, pcap] = flowToolLinks(flow, links)
    const from = Date.parse(flow.first) / 1000 - 300
    const to = Date.parse(flow.last) / 1000 + 300
    for (const link of [arkime, pcap])
      expect(link.href).toContain(`?startTime=${from}&stopTime=${to}&`)
  })

  it('offers no packet download without a time', () => {
    const out = flowToolLinks({ ...flow, first: '', last: '' }, links)
    expect(out.map((l) => l.tool)).toEqual(['Arkime', 'EveBox'])
    expect(out[0].purpose).toMatch(/all days/)
  })
})

it('links a file to VirusTotal', () => {
  expect(virusTotalLink('ab12').href).toBe(
    'https://www.virustotal.com/gui/file/ab12',
  )
})

it('builds the account console pages', () => {
  expect(
    accountLinks('https://sso.example.test/realms/apiary/account')?.security,
  ).toBe('https://sso.example.test/realms/apiary/account/#/security/signingin')
  expect(accountLinks(undefined)).toBeUndefined()
})
