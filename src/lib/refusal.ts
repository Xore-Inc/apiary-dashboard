// A search the backend refuses for the text typed (APIARY#5291): accounts that
// can only view search whole words and values, and a search can be too long or
// the backend too busy with them. The backend words the reason; a page shows it
// at the field, with the text left in it, instead of failing as a whole.
import { asApiError } from '#/data/errors'

/** The answer of a refused search: the backend's sentence, and nothing else. */
export type Refused = { refused: string }

export const isRefused = (answer: unknown): answer is Refused =>
  typeof answer === 'object' && answer !== null && 'refused' in answer

/** `read`, or the backend's refusal of the typed `text`. Only a refusal that
 * says why, of a read that carried a text, is an answer; every other failure
 * stays a failure. */
export async function orRefused<T>(
  text: string | undefined,
  read: Promise<T>,
): Promise<T | Refused> {
  try {
    return await read
  } catch (error) {
    const api = asApiError(error)
    if (
      text?.trim() &&
      api?.detail &&
      (api.kind === 'forbidden' ||
        api.kind === 'overloaded' ||
        api.kind === 'invalid')
    )
      return { refused: api.detail }
    throw error
  }
}

/** The backend's words as a sentence of their own: a capital and a stop. */
export const sentence = (words: string) =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}${/[.!]$/.test(words) ? '' : '.'}`

/** The field's status for a refused answer, else none. */
export const refusalStatus = (answer: unknown) =>
  isRefused(answer)
    ? { type: 'error' as const, message: sentence(answer.refused) }
    : undefined

/** The empty state under a refused search: the sentence stands at the field. */
export const NOT_RUN = {
  title: 'This search was not run',
  description: 'Change the text and search again.',
}

/** What a viewer is told at a search field before typing. */
export const WHOLE_WORDS_HINT =
  'Your role searches whole words and whole values, without * or ?.'
