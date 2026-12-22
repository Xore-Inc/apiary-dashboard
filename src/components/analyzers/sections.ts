// The sections the Sandbox and Ghidra tabs list in the top bar. Their own
// module (#578 PR 6): the payload routes' tab lists and search validation
// read them at route definition, which is in the entry every page loads, and
// importing them from the result components pulled those components (and the
// run report code under them) into it.

/** The sections of the Sandbox tab; File forensics only for Windows runs. */
export const SANDBOX_SECTIONS = [
  { id: 'verdict', label: 'Verdict' },
  { id: 'behavior', label: 'Behavior' },
  { id: 'network', label: 'Network' },
  { id: 'file', label: 'File forensics' },
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'raw', label: 'Raw' },
] as const
export type SandboxSection = (typeof SANDBOX_SECTIONS)[number]['id']

/** The sections of the Ghidra tab, as the top bar lists them. */
export const GHIDRA_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'code', label: 'Code' },
  { id: 'data', label: 'Data' },
  { id: 'deepdive', label: 'Deep dive' },
  { id: 'raw', label: 'Raw' },
] as const
export type GhidraSection = (typeof GHIDRA_SECTIONS)[number]['id']

/** The sections of the RevDeck tab (#450). */
export const REVDECK_SECTIONS = [
  { id: 'verdict', label: 'Verdict' },
  { id: 'steps', label: 'Steps' },
  { id: 'conversation', label: 'Conversation' },
] as const
export type RevDeckSection = (typeof REVDECK_SECTIONS)[number]['id']

/** The sections of the Static tab (#450). */
export const STATIC_SECTIONS = [
  { id: 'findings', label: 'Findings' },
  { id: 'bytes', label: 'Bytes' },
  { id: 'strings', label: 'Strings' },
] as const
export type StaticSection = (typeof STATIC_SECTIONS)[number]['id']

/** A link to a page of the strings, from before the tab had sections. */
export const impliedStaticSection = (
  search: Record<string, unknown>,
): StaticSection | undefined => (search.strings_page ? 'strings' : undefined)

/** Where the backend's regions are shown. A region not named here is a
 * finding, so a new one is never left out. */
const REGION_SECTION: Record<string, StaticSection | undefined> = {
  file: 'bytes',
  preview: 'bytes',
  structure: 'bytes',
  embedded: 'bytes',
  crypto: 'bytes',
  ghidra: 'bytes',
  strings: 'strings',
  floss: 'strings',
}
export const staticSectionOf = (regionId: string): StaticSection =>
  REGION_SECTION[regionId] ?? 'findings'
