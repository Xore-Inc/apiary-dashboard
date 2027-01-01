import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '#/data/types'

const resolveUser = vi.fn<(request: Request) => Promise<SessionUser | null>>()
const stream = vi.fn<() => Promise<Response>>()
vi.mock('#/server/identity', () => ({
  resolveUser,
  isAdmin: (user: SessionUser) => user.roles.includes('admin'),
}))
vi.mock('#/data/api', () => ({ streamDocumentPage: stream }))

const { serveDocumentPage } = await import('./api.document-page.$hash.$page')
const HASH = 'a'.repeat(64)
const user = (role: string): SessionUser => ({
  name: role,
  email: `${role}@example.test`,
  roles: [role as SessionUser['roles'][number]],
})
const ask = (hash = HASH, page = '1') =>
  serveDocumentPage(new Request('https://dashboard.example/x'), hash, page)

describe('document page route (APIARY#4726)', () => {
  beforeEach(() => {
    resolveUser.mockReset()
    stream.mockReset()
  })

  it('refuses a stranger and a viewer before the backend is asked', async () => {
    resolveUser.mockResolvedValue(null)
    expect((await ask('x')).status).toBe(401)
    resolveUser.mockResolvedValue(user('viewer'))
    expect((await ask()).status).toBe(403)
    expect(stream).not.toHaveBeenCalled()
  })

  it('asks for a hash and a page number only', async () => {
    resolveUser.mockResolvedValue(user('admin'))
    for (const [hash, page] of [
      ['..', '1'],
      [HASH, '1/../2'],
      [HASH, '-1'],
    ])
      expect((await ask(hash, page)).status).toBe(404)
    expect(stream).not.toHaveBeenCalled()
  })

  it('hands the picture on as a picture, whatever the backend calls it', async () => {
    resolveUser.mockResolvedValue(user('admin'))
    stream.mockResolvedValue(
      new Response('png', { headers: { 'content-type': 'text/html' } }),
    )
    const served = await ask()
    expect(served.headers.get('content-type')).toBe('image/png')
    expect(served.headers.get('x-content-type-options')).toBe('nosniff')
    expect(served.headers.get('cache-control')).toBe('private, no-store')
    expect(await served.text()).toBe('png')
    stream.mockResolvedValue(new Response('reason', { status: 502 }))
    expect((await ask()).status).toBe(502)
  })
})
