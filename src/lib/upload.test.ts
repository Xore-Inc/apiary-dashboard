import { afterEach, describe, expect, it, vi } from 'vitest'
import { uploadTool } from './upload'

const tool = { sha256: 'a'.repeat(64), name: 'a.bin', size: 1, kind: 'other' }
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status })

/** Runs one upload per outcome and returns the submission each one named. */
async function submissions(
  file: File,
  outcomes: Array<Response | Error>,
): Promise<string[]> {
  const named: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const next = outcomes[named.length]
    named.push(
      new URL(url, 'https://dashboard.example').searchParams.get(
        'submission',
      ) ?? '',
    )
    if (next instanceof Error) throw next
    return next
  })
  for (const _ of outcomes) await uploadTool(file).catch(() => null)
  return named
}

describe('the submission an upload names (APIARY#4698)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('stays the same until the file was answered, then is a new one', async () => {
    const [cut, gateway, limited, taken, again] = await submissions(
      new File(['x'], 'a.bin'),
      [
        new TypeError('network'),
        answer(503, {}),
        answer(429, {}),
        answer(200, { tool }),
        answer(200, { tool }),
      ],
    )
    expect(cut).toMatch(/^[0-9a-f-]{36}$/)
    expect([gateway, limited, taken]).toEqual([cut, cut, cut])
    expect(again).not.toBe(cut)
  })

  it('is a new one after a refusal and for another file', async () => {
    const outcomes = () => [answer(413, {}), answer(200, { tool })]
    const first = await submissions(new File(['x'], 'a.bin'), outcomes())
    const other = await submissions(new File(['x'], 'a.bin'), outcomes())
    expect(new Set([...first, ...other]).size).toBe(4)
  })
})
