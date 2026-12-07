// dash#565: the session probe tells a session the server still knows from one
// it dropped, and never leaks a cookie into its answer.
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { StateCookie } from './session-probe'
import {
  classify,
  cookieHeader,
  probeSession,
  PROBE_PATH,
} from './session-probe'

const SECRET = 'not-a-real-session-id-0123456789'
let server: Server
let base = ''
const known = new Set([SECRET])
let seen: Array<{ path: string; cookie: string }> = []

beforeAll(async () => {
  server = createServer((req, res) => {
    const cookie = req.headers.cookie ?? ''
    seen.push({ path: req.url ?? '', cookie })
    const sid = /__Host-apiary_bff=([^;]+)/.exec(cookie)?.[1]
    if (req.url !== PROBE_PATH) return res.writeHead(500).end()
    if (!sid || !known.has(sid))
      return res
        .writeHead(401, { 'content-type': 'text/plain' })
        .end('unauthorized')
    res.writeHead(404, { 'content-type': 'text/plain' }).end('unknown chart')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
})
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

function state(value: string, extra: object = {}): StateCookie[] {
  return [
    {
      name: '__Host-apiary_bff',
      value,
      domain: '127.0.0.1',
      path: '/',
      expires: Date.now() / 1000 + 3600,
      ...extra,
    },
    { name: 'other', value: 'x', domain: 'elsewhere.example', path: '/' },
  ]
}

describe('session probe (dash#565)', () => {
  it('a session the server knows is valid', async () => {
    seen = []
    expect(await probeSession(base, state(SECRET))).toEqual({ state: 'valid' })
    expect(seen).toHaveLength(1)
    expect(seen[0].cookie).toBe(`__Host-apiary_bff=${SECRET}`) // the other host's cookie is not sent
  })

  it('a session the server dropped is gone although its cookie has not expired', async () => {
    const result = await probeSession(
      base,
      state('dropped-by-a-store-recreate'),
    )
    expect(result.state).toBe('gone')
    expect(JSON.stringify(result)).not.toContain('dropped-by-a-store-recreate')
  })

  it('a state with no cookie for the dashboard is gone without asking', async () => {
    seen = []
    expect(
      (await probeSession(base, state(SECRET, { domain: 'elsewhere.example' })))
        .state,
    ).toBe('gone')
    expect(seen).toHaveLength(0)
  })

  it('an unreachable dashboard is unknown, never valid', async () => {
    const result = await probeSession('http://127.0.0.1:1', state(SECRET), {
      timeoutMs: 2000,
    })
    expect(result.state).toBe('unknown')
    expect(JSON.stringify(result)).not.toContain(SECRET)
  })

  it('classifies the answers', () => {
    expect(classify(404, null)).toEqual({ state: 'valid' })
    expect(classify(401, null).state).toBe('gone')
    expect(classify(307, '/auth/login?return_to=%2F').state).toBe('gone')
    expect(classify(307, 'https://dash.example/auth/login').state).toBe('gone')
    expect(classify(307, '/?range=24h').state).toBe('unknown')
    expect(classify(502, null).state).toBe('unknown')
    expect(classify(200, null).state).toBe('unknown')
  })

  it('builds the cookie header like a browser', () => {
    const url = new URL('https://dash.example/api/chart/x')
    const now = 1000
    expect(
      cookieHeader(
        [
          { name: 'a', value: '1', domain: 'dash.example', path: '/' },
          { name: 'b', value: '2', domain: '.example', path: '/api' },
          { name: 'c', value: '3', domain: 'dash.example', path: '/other' },
          {
            name: 'd',
            value: '4',
            domain: 'dash.example',
            path: '/',
            expires: 999,
          },
          { name: 'e', value: '5', domain: 'evil-dash.example', path: '/' },
        ],
        url,
        now,
      ),
    ).toBe('a=1; b=2')
  })
})
