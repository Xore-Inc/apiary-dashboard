// What a write's refusal says (dash#557): the backend's words for a missing
// record, never a script error, and never raw JSON.
import { describe, expect, it } from 'vitest'
import { ApiError } from '#/data/errors'
import { backendWords, describeError } from './actionError'

describe('describeError', () => {
  it("says a run outside the caller's reach is not there, in the backend's words", () => {
    const refusal = new ApiError('missing', 'createRunShare', {
      detail: '{"error":"run not found, or not yours to share"}',
    })
    expect(describeError(refusal)).toBe(
      'Run not found, or not yours to share. Nothing changed.',
    )
  })

  it('keeps the words through the message round trip a server function makes', () => {
    const refusal = new ApiError('missing', 'createRunShare', {
      detail: '{"error":"run not found, or not yours to share"}',
    })
    expect(describeError(new Error(refusal.message))).toBe(
      'Run not found, or not yours to share. Nothing changed.',
    )
  })

  it('has a sentence of its own when the backend gave none', () => {
    expect(describeError(new ApiError('missing', 'revokeRunShare'))).toBe(
      'Not found. Nothing changed.',
    )
  })

  it("reads an invalid input's reason out of the JSON body", () => {
    expect(
      describeError(
        new ApiError('invalid', 'createRunShare', {
          detail: '{"error":"expires_in_days must be between 1 and 30"}',
        }),
      ),
    ).toBe('expires_in_days must be between 1 and 30.')
  })

  it('keeps the role refusal', () => {
    expect(describeError(new ApiError('forbidden', 'createRunShare'))).toBe(
      'Admin role required.',
    )
  })
})

describe('backendWords', () => {
  it('reads the error field; other text only when asked for, and never markup', () => {
    expect(backendWords('{"error":"gone"}')).toBe('gone')
    expect(backendWords('plain words')).toBeUndefined()
    expect(backendWords('plain words', true)).toBe('plain words')
    expect(backendWords('{"error":"cut at 200 char', true)).toBe(
      '{"error":"cut at 200 char',
    )
    expect(
      backendWords('<!DOCTYPE html><title>404</title>', true),
    ).toBeUndefined()
    expect(backendWords('  ')).toBeUndefined()
    expect(backendWords(undefined)).toBeUndefined()
  })

  it("never shows a proxy's 404 page as the reason", () => {
    expect(
      describeError(
        new ApiError('missing', 'revokeRunShare', {
          detail: '404 page not found',
        }),
      ),
    ).toBe('Not found. Nothing changed.')
  })
})
