// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { SessionUser } from '#/data/types'
import { returnAction, useSessionOnReturn } from './sessionReturn'

const reauth = vi.hoisted(() => vi.fn())
vi.mock('#/lib/reauth', () => ({ beginReauth: reauth }))
const read = vi.hoisted(() => vi.fn())
vi.mock('#/data/resources', () => ({
  sessionUserQuery: () => ({ queryKey: ['session'], queryFn: read }),
}))

const viewer: SessionUser = {
  name: 'A',
  email: 'a@example.test',
  roles: ['viewer'],
  account: 'a',
}

afterEach(() => {
  cleanup()
  reauth.mockClear()
  read.mockReset()
  vi.useRealTimers()
})

describe('returnAction', () => {
  it('stays for the same account and roles, whatever else changed', () => {
    expect(returnAction(viewer, { ...viewer, name: 'B' })).toBe('stay')
  })

  it('starts over for another account or other roles', () => {
    expect(returnAction(viewer, { ...viewer, account: 'b' })).toBe('start-over')
    expect(returnAction(viewer, { ...viewer, roles: ['admin'] })).toBe(
      'start-over',
    )
  })

  it('goes to sign-in when nobody is signed in', () => {
    expect(returnAction(viewer, null)).toBe('sign-in')
  })
})

describe('useSessionOnReturn', () => {
  const mount = () => {
    const client = new QueryClient()
    renderHook(() => useSessionOnReturn(viewer), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    })
  }

  it('asks once for a return, and sends a signed-out tab to sign-in', async () => {
    read.mockResolvedValue(null)
    mount()
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    await vi.waitFor(() => expect(reauth).toHaveBeenCalledTimes(1))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('leaves the tab alone when the read fails', async () => {
    read.mockRejectedValue(new Error('down'))
    mount()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(reauth).not.toHaveBeenCalled()
  })
})
