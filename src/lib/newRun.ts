// The address of the run editor (apiary-dashboard#676): /analysis/new, with
// what is safe to name in a link. A captured sample's hash may be there; an
// address to analyze, a file, options and share codes never are, nor are they
// in the history or the browser's storage: the page hands them to its editor.
import {
  defaultStringifySearch,
  useMatch,
  useRouter,
} from '@tanstack/react-router'
import { safeReturnTo } from './returnTo'

const EDITS = ['sample', 'url', 'file', 'browser'] as const

export interface NewRunSearch {
  /** The editor is open, and for what; without it the page asks. */
  edit?: (typeof EDITS)[number]
  /** The captured sample it starts with. */
  hash?: string
  /** The page it was opened from, with its filters. */
  back?: string
}

export function validateNewRun(search: Record<string, unknown>): NewRunSearch {
  const back = safeReturnTo(search.back)
  const hash =
    typeof search.hash === 'string' &&
    /^([0-9a-f]{32}|[0-9a-f]{64})$/i.test(search.hash)
      ? search.hash
      : undefined
  return {
    edit:
      EDITS.find((edit) => edit === search.edit) ??
      (hash ? 'sample' : undefined),
    hash,
    back: back === '/' ? undefined : back,
  }
}

/** The page to go back to: this one as it is filtered, without the old run
 * dialog's `?new=true`. */
export const backTo = (pathname: string, search: object): string =>
  pathname.replace(/\/$/, '') +
  defaultStringifySearch({ ...search, new: undefined })

/** What this page gives the editor it opens. */
export function useNewRunSearch(hash?: string) {
  // This page's own address: the location is already the next one while the
  // router leaves.
  const back = useMatch({
    strict: false,
    select: ({ pathname, search }) => backTo(pathname, search),
  })
  return { edit: 'sample' as const, hash, back }
}

/** The editor's address for a link on this page. */
export function useNewRunHref(hash?: string): string {
  const search = useNewRunSearch(hash)
  return useRouter().buildLocation({ to: '/analysis/new', search }).href
}

/** The page of one comparison (APIARY#4674). */
export const comparisonHref = (id: string) =>
  `/analysis/compare/${encodeURIComponent(id)}`
