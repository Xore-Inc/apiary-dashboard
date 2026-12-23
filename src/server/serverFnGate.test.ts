import { describe, expect, it, vi } from 'vitest'
import { asApiError } from '#/data/errors'
import { PUBLIC_QUERIES } from './authorize'
import { gateServerFn, publicAnswer, signInRefusal } from './serverFnGate'

const PUBLIC = ['/_serverFn/open']
const user = {
  name: 'Ada',
  email: 'ada@example.test',
  roles: ['viewer' as const],
}
const nobody = () => Promise.resolve(null)
const signedIn = () => Promise.resolve(user)

const call = (
  method: string,
  headers: Record<string, string> = {},
  body?: string,
) =>
  new Request('http://dash.test/_serverFn/x', {
    method,
    headers: {
      origin: 'http://dash.test',
      'x-csrf-token': '1',
      ...headers,
    },
    body,
  })
const json = { 'content-type': 'application/json' }

const refusal = async (
  request: Request,
  path: string,
  resolveUser: typeof nobody | typeof signedIn = nobody,
) => {
  const gate = await gateServerFn(request, path, PUBLIC, resolveUser)
  return gate.kind === 'refuse'
    ? { status: gate.response.status, body: await gate.response.text() }
    : gate.kind
}

describe('the server function gate', () => {
  it('gives a stranger the same short 401 for every function, without reading the body', async () => {
    const answers = []
    for (const [method, path] of [
      ['POST', '/_serverFn/write'],
      ['GET', '/_serverFn/read'],
      ['POST', '/_serverFn/no-such-function'],
      ['POST', '/_serverFn/'],
      ['GET', '/_serverFn/open'],
    ]) {
      const request = call(
        method,
        json,
        method === 'POST' ? '{not json' : undefined,
      )
      answers.push(await refusal(request, path))
      expect(request.bodyUsed).toBe(false)
    }
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1)
    expect(answers[0]).toEqual({ status: 401, body: 'request: 401 expired' })
  })

  it('reads as "signed out" to the browser', async () => {
    expect(asApiError(new Error(await signInRefusal().text()))?.kind).toBe(
      'expired',
    )
  })

  it('refuses a write from another origin before the session is asked', async () => {
    const resolveUser = vi.fn(signedIn)
    const request = call('POST', { ...json, origin: 'http://evil.test' }, '{}')
    const gate = await gateServerFn(request, PUBLIC[0], PUBLIC, resolveUser)
    expect(gate.kind === 'refuse' && gate.response.status).toBe(403)
    expect(resolveUser).not.toHaveBeenCalled()
  })

  it('lets a signed-in caller through to any function', async () => {
    expect(
      await refusal(call('POST', json, '{}'), '/_serverFn/write', signedIn),
    ).toBe('signed-in')
    expect(await refusal(call('GET'), '/_serverFn/read', signedIn)).toBe(
      'signed-in',
    )
  })

  it('lets a stranger reach a public function by POST with JSON, nothing else', async () => {
    expect(await refusal(call('POST', json, '{}'), PUBLIC[0])).toBe('public')
    expect(
      await refusal(
        call('POST', { 'content-type': 'text/plain' }, '{}'),
        PUBLIC[0],
      ),
    ).toMatchObject({ status: 401 })
  })

  it('has one public query to let through', () => {
    expect([...PUBLIC_QUERIES]).toEqual(['openSharedRun'])
  })
})

describe('what a stranger gets from a public call', () => {
  it('passes an answer through', async () => {
    const result = { response: new Response('{"ok":true}') }
    expect(await publicAnswer(() => Promise.resolve(result))).toBe(result)
  })

  it('reduces a failure to its status, and logs the detail', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const answer = await publicAnswer(() =>
      Promise.resolve({
        response: new Response('Seroval Error (step: 3)', {
          status: 500,
          headers: { 'x-tss-serialized': 'true' },
        }),
      }),
    )
    expect(answer).toBeInstanceOf(Response)
    const response = answer as Response
    expect(response.status).toBe(500)
    expect(response.headers.get('x-tss-serialized')).toBeNull()
    expect(await response.text()).toBe('request failed')
    const thrown = (await publicAnswer(() =>
      Promise.reject(new Error('function not found')),
    )) as Response
    expect(thrown.status).toBe(500)
    expect(await thrown.text()).toBe('request failed')
    warn.mockRestore()
  })
})
