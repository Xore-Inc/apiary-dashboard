// Requests to the backend don't follow redirects: real listeners, real fetch.
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getRaw, getRunExport, streamRunRecording } from '#/data/api'
import { checkBackendContract } from './backendContract'

const servers: Server[] = []
/** What arrived where the redirect points. */
let followed: string[] = []
/** How often the backend was asked: a call that never got there proves nothing. */
let asked = 0

const listen = async (server: Server) => {
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeEach(async () => {
  followed = []
  asked = 0
  const elsewhere = await listen(
    createServer((req, res) => {
      followed.push(req.url ?? '')
      res.setHeader('content-type', 'application/json')
      res.end('{"api_version":1}')
    }),
  )
  process.env.SERVICE_TOKEN = 'test-token'
  process.env.BACKEND_URL = await listen(
    createServer((req, res) => {
      asked += 1
      req.resume()
      res.writeHead(307, { location: `${elsewhere}${req.url}` }).end()
    }),
  )
})

afterEach(() => {
  for (const server of servers.splice(0)) server.close()
  delete process.env.BACKEND_URL
  delete process.env.SERVICE_TOKEN
})

describe('a redirect from the backend', () => {
  const calls: Array<[string, () => Promise<unknown>]> = [
    [
      'a file read',
      () => getRaw('getArtifactFile', '/api/v1/source-health', undefined),
    ],
    ['a download', () => getRunExport('sandbox', 'w-1', 'iocs.csv', undefined)],
    [
      'a stream',
      () =>
        streamRunRecording(
          'run-1',
          'windows-sandbox',
          null,
          undefined,
          AbortSignal.timeout(3000),
        ),
    ],
  ]
  it.each(calls)('fails %s and is not followed', async (_name, call) => {
    await expect(call()).rejects.toThrow()
    expect(followed).toEqual([])
    expect(asked).toBeGreaterThan(0)
  })

  it('fails the health probe and is not followed', async () => {
    const status = await checkBackendContract()
    expect(status.ok).toBe(false)
    expect(followed).toEqual([])
    expect(asked).toBeGreaterThan(0)
  })
})

describe('the way to the backend', () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return sources(path)
      return /(?<!\.test)\.tsx?$/.test(entry.name) ? [path] : []
    })

  it('is backendFetch alone', () => {
    const offending = [...sources('src'), 'server.ts'].filter((path) => {
      if (path === join('src', 'server', 'backendTls.ts')) return false
      const text = readFileSync(path, 'utf8')
      // A file that knows where the backend is does not call fetch itself.
      const addressesBackend = /backendURL\(|env\.BACKEND(_MOUNTED)?_URL/.test(
        text,
      )
      return (
        text.includes('backendFetchTls') ||
        (addressesBackend && /(?<![\w.])(fetch|fetchImpl)\(/.test(text))
      )
    })
    expect(offending).toEqual([])
  })
})
