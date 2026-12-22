// @vitest-environment jsdom
// What the dialog may submit while its own reads and writes are still moving
// (#678, #679, #680, #682).
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRunDialog } from './useRunDialog'

const read = vi.hoisted(() => (key: string) => () => ({
  queryKey: [key],
  queryFn: () => Promise.resolve(null),
}))
vi.mock('#/data/resources', () => ({
  analyzerCatalogQuery: (hash: string, url?: string) => ({
    queryKey: ['catalog', hash, url ?? ''],
    queryFn: () => Promise.resolve(null),
  }),
  payloadAnalysisQuery: read('payload'),
  runPresetsQuery: read('presets'),
  runTargetsQuery: read('targets'),
  workbenchRecipesQuery: read('recipes'),
}))
vi.mock('#/data/writes', () => ({
  queuePayloadActionWrite: () => ({ mutationFn: vi.fn() }),
  saveRunPresetWrite: () => ({ mutationFn: vi.fn() }),
  setRunPresetPrefsWrite: () => ({ mutationFn: vi.fn() }),
  startAnalysisRunWrite: () => ({ mutationFn: vi.fn() }),
}))

const uploadTool = vi.hoisted(() => vi.fn<(file: File) => Promise<unknown>>())
vi.mock('#/lib/upload', () => ({ uploadTool, uploadSample: vi.fn() }))

afterEach(() => {
  cleanup()
  uploadTool.mockReset()
})

const stored = (file: File) =>
  Promise.resolve({ sha256: file.name, name: file.name, size: 1, kind: 'exe' })
const tool = (name: string) => new File(['x'], name)

const dialog = (init: Parameters<typeof useRunDialog>[0]) => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useRunDialog(init, true), { wrapper }).result
}

describe('useRunDialog', () => {
  it('blocks the run until the address in the box has settled (#679)', async () => {
    const d = dialog({ url: 'https://a.example.test/' })
    await waitFor(() => expect(d.current.url).toBe('https://a.example.test/'))
    act(() => d.current.patch({ url: 'https://b.example.test/' }))
    expect(d.current.url).toBe('https://a.example.test/')
    expect(d.current.blockers[0]).toBe('Checking the address.')
    await waitFor(() => expect(d.current.url).toBe('https://b.example.test/'))
  })

  it('keeps a publication confirmation to the sample it was given for (#680)', () => {
    const d = dialog({ hash: 'a'.repeat(64) })
    act(() =>
      d.current.patch({ confirmPublish: true, confirmedHash: d.current.hash }),
    )
    expect(d.current.publishConfirmed).toBe(true)
    act(() => d.current.patch({ hash: 'b'.repeat(64) }))
    expect(d.current.publishConfirmed).toBe(false)
  })

  it('blocks the run until the last tool has arrived (#682)', async () => {
    const d = dialog({ hash: 'a'.repeat(64) })
    let finish = () => {}
    uploadTool.mockImplementationOnce(stored).mockImplementationOnce(
      (file) =>
        new Promise((resolve) => {
          finish = () => resolve(stored(file))
        }),
    )
    act(() => void d.current.addTools([tool('a.exe'), tool('b.exe')]))
    await waitFor(() => expect(uploadTool).toHaveBeenCalledTimes(2))
    expect(d.current.blockers).toContain('Uploading the tools.')
    await act(async () => finish())
    expect(d.current.state.tools.map((t) => t.name)).toEqual(['a.exe', 'b.exe'])
    expect(d.current.blockers).not.toContain('Uploading the tools.')
  })

  const notAdded = (name: string) =>
    `${name} was not added. Retry or remove it under Tools collection.`

  it('blocks the run after a failed upload until it is retried or removed (#682)', async () => {
    const d = dialog({ hash: 'a'.repeat(64) })
    uploadTool.mockImplementation(stored)
    uploadTool.mockRejectedValueOnce(new Error('Upload refused (502).'))
    await act(() => d.current.addTools([tool('a.exe'), tool('b.exe')]))
    expect(d.current.state.tools.map((t) => t.name)).toEqual(['b.exe'])
    expect(d.current.blockers).toContain(notAdded('a.exe'))

    await act(() => d.current.retryTool(d.current.state.toolsFailed[0]))
    expect(d.current.state.tools.map((t) => t.name)).toEqual(['b.exe', 'a.exe'])
    expect(d.current.blockers).not.toContain(notAdded('a.exe'))

    uploadTool.mockRejectedValueOnce(new Error('Upload refused (502).'))
    await act(() => d.current.addTools([tool('c.exe')]))
    expect(d.current.blockers).toContain(notAdded('c.exe'))
    act(() => d.current.dropFailedTool(d.current.state.toolsFailed[0].id))
    expect(d.current.blockers).not.toContain(notAdded('c.exe'))
  })

  it('names files with an equal name or past the limit instead of dropping them (#682)', async () => {
    const d = dialog({ hash: 'a'.repeat(64) })
    uploadTool.mockImplementation(stored)
    await act(() => d.current.addTools([tool('a.exe'), tool('A.EXE')]))
    expect(uploadTool).toHaveBeenCalledTimes(1)
    expect(d.current.state.tools.map((t) => t.name)).toEqual(['a.exe'])
    expect(d.current.blockers).toContain(notAdded('A.EXE'))
    act(() => d.current.dropFailedTool(d.current.state.toolsFailed[0].id))

    const more = Array.from({ length: 10 }, (_, i) => tool(`${i}.exe`))
    await act(() => d.current.addTools(more))
    expect(d.current.state.tools).toHaveLength(10)
    expect(d.current.state.toolsFailed.map((f) => f.file.name)).toEqual([
      '9.exe',
    ])
  })
})
