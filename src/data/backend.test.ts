import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runForRequest } from './backend'
import { ApiError } from './errors'

const responseStatus = vi.hoisted(() => vi.fn())
const currentStatus = vi.hoisted(() => ({ value: 200 }))
const current = vi.hoisted(() => ({ url: 'http://dashboard.test/events' }))
const resolveUser = vi.hoisted(() =>
  vi.fn(async (): Promise<unknown> => undefined),
)

vi.mock('@tanstack/react-start/server', () => ({
  getRequest: () => new Request(current.url),
  setResponseStatus: responseStatus,
  getResponseStatus: () => currentStatus.value,
}))

vi.mock('#/server/identity', () => ({
  resolveUser,
}))

const blocked = {
  total: 1,
  rows: [{ IP: 'live-source.example', Blocked: true }],
}

beforeEach(() => {
  process.env.BACKEND_URL = 'http://backend-service'
  process.env.SERVICE_TOKEN = 'test-token'
  responseStatus.mockReset()
  currentStatus.value = 200
  current.url = 'http://dashboard.test/events'
  resolveUser.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.BACKEND_URL
  delete process.env.SERVICE_TOKEN
})

describe('request routing', () => {
  it('answers every query through the live adapter', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url)
        return Response.json(blocked)
      }),
    )

    expect(await runForRequest('getBlockedIps', [])).toEqual([
      'live-source.example',
    ])
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]).pathname).toBe('/api/v1/investigate/blocked-ips')
  })

  it('returns the backend ApiError, with its status on the response, when a read cannot connect', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('ECONNREFUSED')
      }),
    )

    const error = await runForRequest('getBlockedIps', []).catch(
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      kind: 'unavailable',
      status: 502,
      backendUnreachable: true,
    })
    expect(responseStatus).toHaveBeenCalledWith(502)
  })

  it('refuses a name that is not a query', async () => {
    await expect(runForRequest('getReplay', [])).rejects.toThrow(
      'unknown query getReplay',
    )
  })
})

describe('refusals in the response status', () => {
  const viewer = {
    name: 'viewer',
    email: 'viewer@example.test',
    roles: ['viewer'],
  }

  it('keeps the 403 when a viewer calls an admin-only query itself', async () => {
    current.url = 'http://dashboard.test/_serverFn/abc'
    resolveUser.mockResolvedValue(viewer)
    await expect(runForRequest('getCredentials', [])).rejects.toMatchObject({
      kind: 'forbidden',
      status: 403,
    })
    expect(responseStatus).toHaveBeenCalledWith(403)
  })

  it("answers a viewer's admin-only page with the page at 200, not a 403 and not the router's 500 (the query refuses, the page is allowed)", async () => {
    current.url = 'http://dashboard.test/credentials'
    resolveUser.mockResolvedValue(viewer)
    await expect(runForRequest('getCredentials', [])).rejects.toMatchObject({
      kind: 'forbidden',
    })
    expect(responseStatus).toHaveBeenCalledWith(200)
    expect(responseStatus).not.toHaveBeenCalledWith(403)
  })

  it('keeps a status an earlier read of the same page render set', async () => {
    current.url = 'http://dashboard.test/credentials'
    currentStatus.value = 502
    resolveUser.mockResolvedValue(viewer)
    await expect(runForRequest('getCredentials', [])).rejects.toBeInstanceOf(
      ApiError,
    )
    expect(responseStatus).not.toHaveBeenCalled()
  })
})
