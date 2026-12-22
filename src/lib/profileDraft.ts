// The automation-profile editor's draft: its two text lists line by line
// (#661), and whether it differs from what it was opened with (#652). The
// backend stays the judge of a profile; what is said here only points at the
// line before it is sent. Nothing is dropped or cut: every line goes along.
import type { InputStatus } from '@astryxdesign/core/Field'
import type { AutomationProfile } from '#/data/types'

export type ProfileDraft = Pick<
  AutomationProfile,
  | 'name'
  | 'description'
  | 'actions'
  | 'timing'
  | 'analyzersAfter'
  | 'defaultsFor'
> & { id?: string }

/** The backend's limits (automation_profiles.rs). */
const MAX_URLS = 5
const MAX_LABELS = 20
const MAX_LABEL_CHARS = 40

type Line = { number: number; text: string }

/** The lines that hold something, with their number in the field. */
function linesOf(text: string): Line[] {
  const found: Line[] = []
  for (const [index, raw] of text.split('\n').entries())
    if (raw.trim()) found.push({ number: index + 1, text: raw.trim() })
  return found
}

export const listOf = (text: string) => linesOf(text).map((line) => line.text)

/** How much of the limit is used, for the field's description. */
export function capacity(text: string, max: number): string {
  const used = linesOf(text).length
  return used > max
    ? `${used} of ${max}: ${used - max} too many.`
    : `${used} of ${max} used, ${max - used} left.`
}

/** What is wrong with the list, each problem on its line; undefined when
 * there is nothing to say. A repeat is a warning: it is kept and sent. */
function check(
  text: string,
  max: number,
  problemOf: (value: string) => string | undefined,
): InputStatus | undefined {
  const errors: string[] = []
  const warnings: string[] = []
  const first = new Map<string, number>()
  for (const [index, line] of linesOf(text).entries()) {
    const problem = problemOf(line.text)
    if (problem) errors.push(`Line ${line.number} ${problem}.`)
    if (index >= max)
      errors.push(`Line ${line.number} is over the limit of ${max}.`)
    const earlier = first.get(line.text)
    if (earlier === undefined) first.set(line.text, line.number)
    else
      warnings.push(
        `Line ${line.number} repeats line ${earlier}; both are kept.`,
      )
  }
  const all = [...errors, ...warnings]
  return all.length
    ? { type: errors.length ? 'error' : 'warning', message: all.join(' ') }
    : undefined
}

export const urlCapacity = (text: string) => capacity(text, MAX_URLS)
export const labelCapacity = (text: string) => capacity(text, MAX_LABELS)

export const checkUrls = (text: string) =>
  check(text, MAX_URLS, (url) => {
    if (/^https?:\/\/[^\s/]/i.test(url))
      return /\s/.test(url) ? 'has a space in it' : undefined
    return 'is not a full http:// or https:// address'
  })

export const checkLabels = (text: string) =>
  check(text, MAX_LABELS, (label) => {
    const length = [...label].length
    return length > MAX_LABEL_CHARS
      ? `has ${length} characters; a label has at most ${MAX_LABEL_CHARS}`
      : undefined
  })

/** Which line of the URL list the backend's refusal is about, when it quotes
 * one (`browse URL "…": why`). */
export function refusedLine(message: string, urls: string): number | undefined {
  if (!/^browse URL "/i.test(message)) return undefined
  for (const line of linesOf(urls))
    if (message.includes(`"${line.text}"`)) return line.number
  return undefined
}

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i])
const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value) => b.includes(value))

/** Whether two drafts would save the same profile: surrounding space and
 * blank lines do not count, the order of URLs and labels does, the order in
 * which boxes were ticked does not. */
export function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
  const rest = (draft: ProfileDraft) =>
    JSON.stringify([
      draft.name.trim(),
      draft.description.trim(),
      Object.entries({ ...draft.actions, extraLabels: 0, browseUrls: 0 }),
      Object.entries(draft.timing),
    ])
  return (
    rest(a) === rest(b) &&
    sameList(a.actions.extraLabels, b.actions.extraLabels) &&
    sameList(a.actions.browseUrls, b.actions.browseUrls) &&
    sameSet(a.analyzersAfter, b.analyzersAfter) &&
    sameSet(a.defaultsFor, b.defaultsFor)
  )
}
