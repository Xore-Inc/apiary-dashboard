// One sentence for why an action failed, by failure kind, so every button
// that writes says the same thing the same way.
import { asApiError } from '#/data/errors'

/** The backend's own words from an error's detail: the `error` field of its
 * JSON body when it has one. Anything else (a proxy's 404 page, HTML, a body
 * cut at 200 characters) is returned as it came only with `raw`, else
 * undefined, so a caller falls back to its own sentence. */
export function backendWords(
  detail: string | undefined,
  raw = false,
): string | undefined {
  const text = detail?.trim()
  if (!text) return undefined
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as unknown
      if (
        parsed &&
        typeof parsed === 'object' &&
        'error' in parsed &&
        typeof parsed.error === 'string' &&
        parsed.error.trim()
      )
        return parsed.error.trim()
    } catch {
      // Not JSON (cut short): treated like any other text below.
    }
  }
  return raw && !text.startsWith('<') ? text : undefined
}

/** The words as a sentence: a plain lower-case first word capitalised (never
 * a field name such as `expires_in_days`), and a closing full stop. */
const sentence = (words: string): string => {
  const first = /^[a-z]+(\s|$)/.test(words)
    ? words.charAt(0).toUpperCase() + words.slice(1)
    : words
  return /[.!?]$/.test(first) ? first : `${first}.`
}

export function describeError(error: unknown): string {
  const api = asApiError(error)
  switch (api?.kind) {
    case 'forbidden':
      return 'Admin role required.'
    case 'locked':
      return 'The dashboard is read-only right now. Nothing was changed.'
    case 'expired':
      return 'Your session expired. Sign in again, then retry.'
    case 'overloaded':
      return `The backend is busy. Try again${api.retryAfter ? ` in ${api.retryAfter} s` : ' shortly'}.`
    case 'invalid': {
      // The backend's 400s are often plain text; a page of markup never is.
      const words = backendWords(api.detail, true)
      return words ? sentence(words) : 'The input was refused. Nothing changed.'
    }
    case 'missing': {
      // dash#557: a write on something that is gone or not the caller's,
      // e.g. a non-admin sharing another account's run.
      const words = backendWords(api.detail)
      return `${words ? sentence(words) : 'Not found.'} Nothing changed.`
    }
    case 'unavailable':
      return 'The backend did not answer. Nothing changed; try again.'
    default:
      return error instanceof Error ? error.message : 'The action failed.'
  }
}
