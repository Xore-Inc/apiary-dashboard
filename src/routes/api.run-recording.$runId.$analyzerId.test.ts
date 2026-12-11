import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '#/data/types'

const resolveUser = vi.fn<(request: Request) => Promise<SessionUser | null>>()
vi.mock('#/server/identity', () => ({
  resolveUser,
  isAdmin: (user: SessionUser) => user.roles.includes('admin'),
}))

const { serveRunRecording } =
  await import('./api.run-recording.$runId.$analyzerId')
const request = () =>
  new Request('https://dashboard.example/api/run-recording/x/y')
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

describe('run recording route (APIARY#4220)', () => {
  beforeEach(() => resolveUser.mockReset())

  it('asks who is asking before it reads the path: a stranger gets 401 for any path', async () => {
    resolveUser.mockResolvedValue(null)
    expect(
      (await serveRunRecording(request(), 'live-check', 'live-check')).status,
    ).toBe(401)
    expect(
      (
        await serveRunRecording(
          request(),
          `run_${'a'.repeat(64)}`,
          'linux-sandbox',
        )
      ).status,
    ).toBe(401)
  })

  it('refuses a viewer 403 for any path', async () => {
    resolveUser.mockResolvedValue(viewer)
    expect(
      (await serveRunRecording(request(), 'live-check', 'live-check')).status,
    ).toBe(403)
  })

  it('answers an admin 404 for a path that names no run recording', async () => {
    resolveUser.mockResolvedValue(admin)
    expect(
      (await serveRunRecording(request(), 'live-check', 'linux-sandbox'))
        .status,
    ).toBe(404)
    expect(
      (await serveRunRecording(request(), `run_${'a'.repeat(64)}`, 'ghidra'))
        .status,
    ).toBe(404)
  })
})
