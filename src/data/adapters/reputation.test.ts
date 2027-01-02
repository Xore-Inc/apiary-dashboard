import { describe, expect, it } from 'vitest'
import vectors from '../../../contracts/backend/dns-name-vectors.json'
import { reputation } from './entities'

// APIARY#4735: the cases the backend's exports and lookup run, through what the
// dashboard shows for the lookup's answer to each of them.
describe('reputation of a recorded name', () => {
  it.each(vectors.names)('shows the answer or the reason for %j', (name) => {
    const asked = name.input.trim()
    const skipped = name.kind !== 'host'
    const shown = reputation({
      checked_at: '2026-01-01T00:00:00Z',
      rows: {},
      not_asked: skipped
        ? [
            {
              value: asked,
              kind: name.kind as 'dns_name' | 'address' | 'malformed',
              reason: name.reason ?? '',
            },
          ]
        : [],
    })
    // A host the backend asked has no row here, so nothing is shown for it.
    expect(new Map(Object.entries(shown)).get(asked)?.notAsked).toBe(
      skipped ? (name.reason ?? undefined) : undefined,
    )
  })
})
