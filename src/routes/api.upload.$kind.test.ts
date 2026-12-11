import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '#/data/types'

const resolveUser = vi.fn<(request: Request) => Promise<SessionUser | null>>()
vi.mock('#/server/identity', () => ({
  resolveUser,
  isAdmin: (user: SessionUser) => user.roles.includes('admin'),
}))

const { refuseMethod, serveUpload } = await import('./api.upload.$kind')
const get = () => new Request('https://dashboard.example/api/upload/sample')
const viewer: SessionUser = {
  name: 'Viewer',
  email: 'v@example.test',
  roles: ['viewer'],
}
const admin: SessionUser = {
  name: 'Admin',
  email: 'a@example.test',
  roles: ['admin'],
}

describe('upload route, methods other than POST (APIARY#4323)', () => {
  beforeEach(() => resolveUser.mockReset())

  it('answers a stranger 401, a viewer 403 and an admin 405 with Allow: POST', async () => {
    resolveUser.mockResolvedValue(null)
    expect((await refuseMethod(get())).status).toBe(401)
    resolveUser.mockResolvedValue(viewer)
    expect((await refuseMethod(get())).status).toBe(403)
    resolveUser.mockResolvedValue(admin)
    const answer = await refuseMethod(get())
    expect(answer.status).toBe(405)
    expect(answer.headers.get('allow')).toBe('POST')
  })

  it('still refuses a POST from another site before it reads the session', async () => {
    resolveUser.mockResolvedValue(admin)
    const post = new Request('https://dashboard.example/api/upload/sample', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site', 'x-apiary-upload': '1' },
      body: 'x',
    })
    expect((await serveUpload(post, 'sample')).status).toBe(403)
    expect(resolveUser).not.toHaveBeenCalled()
  })
})
