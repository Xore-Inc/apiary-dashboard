// A viewer's refused search (APIARY#5291) is an answer the page shows at its
// field; every other failure stays a failure.
import { describe, expect, it } from 'vitest'
import { ApiError } from '#/data/errors'
import { toSemanticSearch } from '#/data/adapters/monitor'
import { isRefused, orRefused, refusalStatus, sentence } from './refusal'

const WORDS =
  'searching for parts of words needs administrator rights; type whole words or whole values, without * or ?'

const failing = (error: unknown) => Promise.reject(error)

describe('orRefused', () => {
  it.each(['forbidden', 'overloaded', 'invalid'] as const)(
    'answers a %s refusal of a typed text with its sentence',
    async (kind) => {
      const error = new ApiError(kind, 'searchAll', { detail: WORDS })
      await expect(orRefused('wge*', failing(error))).resolves.toEqual({
        refused: WORDS,
      })
    },
  )

  it('reads the refusal of a server function, which arrives as a message', async () => {
    const thrown = new ApiError('forbidden', 'searchAll', { detail: WORDS })
    await expect(
      orRefused('wge*', failing(new Error(thrown.message))),
    ).resolves.toEqual({ refused: WORDS })
  })

  it('keeps every other failure a failure', async () => {
    const cases: [string | undefined, ApiError][] = [
      // Nothing was typed: a role refusal of the page itself.
      ['', new ApiError('forbidden', 'getAlerts', { detail: WORDS })],
      [undefined, new ApiError('forbidden', 'getAlerts', { detail: WORDS })],
      // No words to show.
      ['x', new ApiError('overloaded', 'searchAll', { retryAfter: 5 })],
      // The backend did not answer.
      ['x', new ApiError('unavailable', 'searchAll', { detail: 'upstream' })],
      ['x', new ApiError('expired', 'searchAll', { detail: 'no session' })],
    ]
    for (const [text, error] of cases)
      await expect(orRefused(text, failing(error))).rejects.toBe(error)
  })

  it('passes an answer on unchanged, as today’s backend gives it', async () => {
    const answer = { rows: [], total: 0 }
    await expect(orRefused('wge*', Promise.resolve(answer))).resolves.toBe(
      answer,
    )
    expect(isRefused(answer)).toBe(false)
    expect(refusalStatus(answer)).toBeUndefined()
  })

  it('shows the words as a sentence', () => {
    expect(sentence(WORDS)).toBe(
      'Searching for parts of words needs administrator rights; type whole words or whole values, without * or ?.',
    )
    expect(refusalStatus({ refused: 'too many searches are running' })).toEqual(
      { type: 'error', message: 'Too many searches are running.' },
    )
  })
})

describe('a viewer’s semantic hits', () => {
  it('keep no score where the backend sends none', () => {
    const result = toSemanticSearch({
      available: true,
      hits: [{ analysis_id: 'a', severity: 'low', summary: 's' }],
    } as never)
    expect(result.available && result.hits[0].score).toBeUndefined()
  })
})
