import { describe, expect, it } from 'vitest'
import {
  checkLabels,
  checkUrls,
  listOf,
  refusedLine,
  sameDraft,
  urlCapacity,
} from './profileDraft'
import type { ProfileDraft } from './profileDraft'

const DRAFT: ProfileDraft = {
  id: 'p1',
  name: 'Installer',
  description: 'Clicks through',
  actions: {
    clickDialogs: true,
    extraLabels: ['Next', 'Weiter'],
    moveMouse: true,
    scroll: false,
    typeText: false,
    openDocuments: false,
    enableMacros: false,
    browseUrls: ['https://a.example/', 'https://b.example/'],
    reboot: false,
  },
  timing: {
    startDelaySeconds: 0,
    intervalMinMs: 800,
    intervalMaxMs: 2500,
    rebootAfterSeconds: 60,
  },
  analyzersAfter: ['capa', 'ghidra'],
  defaultsFor: ['pe'],
}
const actions = (patch: Partial<ProfileDraft['actions']>): ProfileDraft => ({
  ...DRAFT,
  actions: { ...DRAFT.actions, ...patch },
})

describe('the two lists, line by line (#661)', () => {
  it('keeps every line, in order, repeats and excess included', () => {
    const pasted = 'a\n\n b \nc\nc\nd\ne\nf'
    expect(listOf(pasted)).toEqual(['a', 'b', 'c', 'c', 'd', 'e', 'f'])
  })

  it('says how much room is left, or how much is over', () => {
    expect(urlCapacity('')).toBe('0 of 5 used, 5 left.')
    expect(urlCapacity('a\nb')).toBe('2 of 5 used, 3 left.')
    expect(urlCapacity('a\nb\nc\nd\ne\nf\ng')).toBe('7 of 5: 2 too many.')
  })

  it('has nothing to say about a valid list', () => {
    expect(checkUrls('https://a.example/\nHTTP://b.example/x?y=1')).toBe(
      undefined,
    )
    expect(checkLabels('Next >\nJa, natürlich')).toBe(undefined)
  })

  it('points at each line by its number in the field', () => {
    expect(checkUrls('https://a.example/\n\nftp://b.example/\nc d')).toEqual({
      type: 'error',
      message:
        'Line 3 is not a full http:// or https:// address. Line 4 is not a full http:// or https:// address.',
    })
    const six = Array.from({ length: 6 }, (_, i) => `https://${i}.example/`)
    expect(checkUrls(six.join('\n'))?.message).toBe(
      'Line 6 is over the limit of 5.',
    )
    expect(checkLabels(`OK\n${'é'.repeat(41)}`)?.message).toBe(
      'Line 2 has 41 characters; a label has at most 40.',
    )
  })

  it('warns about a repeat and keeps it', () => {
    expect(checkUrls('https://a.example/\nhttps://a.example/')).toEqual({
      type: 'warning',
      message: 'Line 2 repeats line 1; both are kept.',
    })
  })

  it("finds the line the backend's refusal quotes", () => {
    const urls = 'https://a.example/\n\nhttp://10.0.0.1/'
    expect(
      refusedLine(
        'browse URL "http://10.0.0.1/": 10.0.0.1 is not a public address.',
        urls,
      ),
    ).toBe(3)
    expect(refusedLine('at most 5 URLs to browse', urls)).toBe(undefined)
  })
})

describe('sameDraft (#652)', () => {
  it('ignores surrounding space and the order boxes were ticked in', () => {
    expect(
      sameDraft(
        {
          ...DRAFT,
          name: ' Installer ',
          analyzersAfter: ['ghidra', 'capa'],
        },
        DRAFT,
      ),
    ).toBe(true)
  })

  it.each<[string, ProfileDraft]>([
    ['the name', { ...DRAFT, name: 'Other' }],
    ['a URL only', actions({ browseUrls: ['https://a.example/'] })],
    ['the order of labels', actions({ extraLabels: ['Weiter', 'Next'] })],
    ['a switch', actions({ scroll: true })],
    ['the timing', { ...DRAFT, timing: { ...DRAFT.timing, intervalMinMs: 1 } }],
    ['a default', { ...DRAFT, defaultsFor: [] }],
  ])('sees a change of %s', (_, changed) => {
    expect(sameDraft(changed, DRAFT)).toBe(false)
  })
})
