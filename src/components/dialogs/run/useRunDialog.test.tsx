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

afterEach(cleanup)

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

  it('blocks the run while tools are still uploading (#682)', () => {
    const d = dialog({ hash: 'a'.repeat(64) })
    act(() => d.current.patch({ toolsBusy: true }))
    expect(d.current.blockers).toContain('Uploading the tools.')
  })
})
