import type { LiveData } from './liveRelay'
import { describe, expect, it } from 'vitest'
import {
  CLOSE_RESTARTING,
  CLOSE_TOO_MANY,
  drainLive,
  livePayloadOf,
  liveWebSocket,
  parseHello,
  sameOrigin,
  tokenFromProtocols,
  upgradeLive,
} from './liveRelay'

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = (o: Record<string, unknown>) => `${b64(o)}.${'s'.repeat(43)}`
const payload = {
  v: 1,
  kind: 'apiary-live',
  run: `run_${'a'.repeat(64)}`,
  route: 'windows-sandbox',
  actor: 'xore',
  mode: 'interact',
  iat: 1,
  exp: 61,
  sess: 600,
  nonce: 'ab'.repeat(16),
}

describe('live view relay (APIARY#4220)', () => {
  it('takes the token from the subprotocol list, and only in its place', () => {
    const t = token(payload)
    expect(tokenFromProtocols(`apiary-live.v1, ${t}`)).toBe(t)
    expect(tokenFromProtocols(t)).toBeNull()
    expect(tokenFromProtocols(`binary, ${t}`)).toBeNull()
    expect(tokenFromProtocols(`apiary-live.v1, ${t}, extra`)).toBeNull()
    expect(tokenFromProtocols('apiary-live.v1, not a token')).toBeNull()
    expect(tokenFromProtocols(null)).toBeNull()
  })
  it('reads the payload without trusting it', () => {
    expect(livePayloadOf(token(payload))).toMatchObject({
      actor: 'xore',
      mode: 'interact',
      exp: 61,
    })
    expect(livePayloadOf(token({ ...payload, actor: 7 }))).toBeNull()
    expect(livePayloadOf('x.y')).toBeNull()
  })
  it('accepts only the page origin', () => {
    const req = (origin?: string) =>
      new Request('http://192.0.2.10:19092/api/live-view', {
        headers: origin ? { origin } : {},
      })
    expect(
      sameOrigin(
        req('https://honeypot.example.test'),
        'https://honeypot.example.test',
      ),
    ).toBe(true)
    expect(
      sameOrigin(
        req('https://evil.example.test'),
        'https://honeypot.example.test',
      ),
    ).toBe(false)
    expect(sameOrigin(req(), 'https://honeypot.example.test')).toBe(false)
    expect(sameOrigin(req('http://192.0.2.10:19092'), undefined)).toBe(true)
  })
  it('reads the bridge answer', () => {
    expect(parseHello('OK view 590')).toEqual({ ok: true, mode: 'view' })
    expect(
      parseHello('ERR not-running this run is not live on its route right now'),
    ).toEqual({
      ok: false,
      reason: 'not-running: this run is not live on its route right now',
    })
  })
})

describe('one viewer too many (dash#814)', () => {
  it('takes the socket to say why, and holds no place for it', async () => {
    const ask = async () => {
      let data: LiveData | undefined
      await upgradeLive(
        new Request('http://192.0.2.10:19092/api/live-view', {
          headers: {
            upgrade: 'websocket',
            origin: 'http://192.0.2.10:19092',
            'sec-websocket-protocol': `apiary-live.v1, ${token(payload)}`,
          },
        }),
        { upgrade: (_, options) => ((data = options.data), true) },
        async () => ({ ok: true, session: 'one-sign-in' }),
      )
      return data!
    }
    const handlers = liveWebSocket('/nowhere')
    const socket = (data: LiveData) => {
      const closed: [number?, string?][] = []
      return {
        data,
        closed,
        send: () => 0,
        close: (code?: number, reason?: string) => closed.push([code, reason]),
      }
    }
    const [first, second, third] = [
      socket(await ask()),
      socket(await ask()),
      socket(await ask()),
    ]
    expect(first.data.turnedAway).toBeUndefined()
    expect(second.data.turnedAway).toBeUndefined()
    handlers.open(third)
    expect(third.closed).toEqual([[CLOSE_TOO_MANY, third.data.turnedAway]])
    expect(third.data.turnedAway).toMatch(/already have 2 live views open/)
    // Its end frees nothing: the sign-in is still full.
    handlers.close(third)
    expect((await ask()).turnedAway).toBeDefined()
    // A view that ends makes room.
    handlers.close(first)
    expect((await ask()).turnedAway).toBeUndefined()
  })
})

describe('live view relay while the server stops (APIARY#4324)', () => {
  it('closes with 1012 semantics and refuses new live views once draining', async () => {
    expect(CLOSE_RESTARTING).toBe(1012)
    expect(drainLive()).toBe(0)
    const request = new Request('http://192.0.2.10:19092/api/live-view', {
      headers: {
        upgrade: 'websocket',
        origin: 'http://192.0.2.10:19092',
        'sec-websocket-protocol': `apiary-live.v1, ${token(payload)}`,
      },
    })
    let upgraded = false
    const answer = await upgradeLive(
      request,
      { upgrade: () => ((upgraded = true), true) },
      async () => ({ ok: true, session: 's1' }),
    )
    expect(answer?.status).toBe(503)
    expect(upgraded).toBe(false)
  })
})
