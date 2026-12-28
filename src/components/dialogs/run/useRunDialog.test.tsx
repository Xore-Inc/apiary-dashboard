// @vitest-environment jsdom
// What the editor may submit while its own reads and writes are still moving
// (#678, #679, #680, #682).
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyRunSpec } from '#/lib/runOptions'
import { useRunEditor } from './useRunDialog'

const read = vi.hoisted(() => (key: string) => () => ({
  queryKey: [key],
  queryFn: () => Promise.resolve(null),
}))
const catalog = vi.hoisted(() => vi.fn<() => Promise<unknown>>())
vi.mock('#/data/resources', () => ({
  analyzerCatalogQuery: (hash: string, url?: string) => ({
    queryKey: ['catalog', hash, url ?? ''],
    queryFn: () => catalog(),
  }),
  payloadAnalysisQuery: () => ({
    queryKey: ['payload'],
    queryFn: () => payload(),
  }),
  runComparisonCheckQuery: (config: unknown) => ({
    queryKey: ['check', config],
    queryFn: () => check(config),
  }),
  runPresetsQuery: read('presets'),
  runTargetsQuery: read('targets'),
  workbenchRecipesQuery: read('recipes'),
}))
const payload = vi.hoisted(() => vi.fn<() => Promise<unknown>>())
const check = vi.hoisted(() => vi.fn<(config: unknown) => Promise<unknown>>())
const startComparison = vi.hoisted(() =>
  vi.fn<(vars: unknown) => Promise<unknown>>(),
)
const savePreset = vi.hoisted(() =>
  vi.fn<(vars: unknown) => Promise<unknown>>(),
)
vi.mock('#/data/writes', () => ({
  queuePayloadActionWrite: () => ({ mutationFn: vi.fn() }),
  saveRunPresetWrite: () => ({
    write: savePreset,
    invalidates: [],
    reloadRoutes: false,
  }),
  setRunPresetPrefsWrite: () => ({
    write: vi.fn(),
    invalidates: [],
    reloadRoutes: false,
  }),
  startAnalysisRunWrite: () => ({ mutationFn: vi.fn() }),
  startRunComparisonWrite: () => ({
    write: startComparison,
    invalidates: [],
    reloadRoutes: false,
  }),
}))

const uploadTool = vi.hoisted(() => vi.fn<(file: File) => Promise<unknown>>())
vi.mock('#/lib/upload', () => ({ uploadTool, uploadSample: vi.fn() }))

beforeEach(() => {
  catalog.mockResolvedValue(null)
  payload.mockResolvedValue(null)
  check.mockReset()
  startComparison.mockReset()
})
afterEach(() => {
  cleanup()
  uploadTool.mockReset()
})

const stored = (file: File) =>
  Promise.resolve({ sha256: file.name, name: file.name, size: 1, kind: 'exe' })
const tool = (name: string) => new File(['x'], name)

const editor = (init: Parameters<typeof useRunEditor>[0]) => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const name = crypto.randomUUID()
  return renderHook(() => useRunEditor(init, name), { wrapper }).result
}

describe('useRunEditor', () => {
  it('keeps a browser for a URL run once any option was changed', async () => {
    catalog.mockResolvedValue({
      classification: {
        code: 'url',
        category: 'url',
        dynamic: true,
        platform: 'Windows',
      },
      analyzers: [
        {
          id: 'sandbox',
          wireId: 'windows-sandbox',
          label: 'Windows sandbox',
          available: true,
          applicable: true,
          runSpec: emptyRunSpec('windows-sandbox'),
        },
      ],
    })
    const d = editor({ url: 'https://a.example.test/' })
    await waitFor(() => expect(d.current.picks).toEqual(['windows']))
    expect(d.current.shared?.browser).toBe('default')
    act(() => d.current.setPrivacy({ autoDeleteDays: 7 }))
    expect(d.current.shared?.browser).toBe('default')
    act(() => d.current.setRun({ durationSeconds: 90 }))
    expect(d.current.valueOf('windows-sandbox')).toMatchObject({
      browser: 'default',
      durationSeconds: 90,
    })
  })

  it('never submits a subfolder or working directory with a URL (APIARY#4673)', async () => {
    catalog.mockResolvedValue({
      classification: {
        code: 'pe',
        category: 'pe',
        dynamic: true,
        platform: 'Windows',
      },
      analyzers: [
        {
          id: 'sandbox',
          wireId: 'windows-sandbox',
          label: 'Windows sandbox',
          available: true,
          applicable: true,
          runSpec: {
            ...emptyRunSpec('windows-sandbox'),
            targets: ['file', 'url'],
          },
        },
      ],
    })
    const d = editor({ hash: 'a'.repeat(64) })
    await waitFor(() => expect(d.current.picks).toEqual(['windows']))
    const set = { startSubfolder: 'My Tool', workingDirectory: 'temp' }
    act(() => d.current.setRun(set))
    expect(d.current.shared).toMatchObject(set)
    act(() => d.current.patch({ kind: 'url', url: 'https://a.example.test/' }))
    await waitFor(() => expect(d.current.url).toBe('https://a.example.test/'))
    expect(d.current.valueOf('windows-sandbox')).toMatchObject({
      startSubfolder: '',
      workingDirectory: '',
    })
  })

  it('saves a preset without the routes that open addresses only', async () => {
    const analyzer = (route: string, targets: string[]) => ({
      id: 'sandbox',
      wireId: route,
      label: route,
      available: true,
      applicable: true,
      runSpec: { ...emptyRunSpec(route), targets },
    })
    catalog.mockResolvedValue({
      classification: { code: 'pe', category: 'pe', dynamic: true },
      analyzers: [
        analyzer('windows-sandbox', ['file', 'url']),
        analyzer('browser-check', ['url']),
      ],
    })
    savePreset.mockResolvedValue({ id: 'p1' })
    const d = editor({ hash: 'a'.repeat(64) })
    await waitFor(() => expect(Object.keys(d.current.specs)).toHaveLength(2))
    act(() => d.current.patch({ presetName: 'mine' }))
    await act(() => d.current.saveNewPreset())
    const [body] = savePreset.mock.calls[0][0] as [
      { name: string; routeOptions: Record<string, unknown> },
    ]
    expect(body.name).toBe('mine')
    expect(Object.keys(body.routeOptions)).toEqual(['windows-sandbox'])
  })

  it('blocks the run until the address in the box has settled (#679)', async () => {
    const d = editor({ url: 'https://a.example.test/' })
    await waitFor(() => expect(d.current.url).toBe('https://a.example.test/'))
    act(() => d.current.patch({ url: 'https://b.example.test/' }))
    expect(d.current.url).toBe('https://a.example.test/')
    expect(d.current.blockers[0]).toBe('Checking the address.')
    await waitFor(() => expect(d.current.url).toBe('https://b.example.test/'))
  })

  it('blocks the run until the last tool has arrived (#682)', async () => {
    const d = editor({ hash: 'a'.repeat(64) })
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
    const d = editor({ hash: 'a'.repeat(64) })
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
    const d = editor({ hash: 'a'.repeat(64) })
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

  describe('two setups of one sample (APIARY#4674)', () => {
    const ok = { ok: true, reasons: [], differences: [], left_out: [] }
    const comparing = async () => {
      payload.mockResolvedValue({ payload: { sha256: 'a'.repeat(64) } })
      catalog.mockResolvedValue({
        classification: {
          code: 'pe',
          category: 'executable',
          dynamic: true,
          platform: 'Windows',
        },
        analyzers: [
          {
            id: 'sandbox',
            wireId: 'windows-sandbox',
            label: 'Windows sandbox',
            available: true,
            applicable: true,
            runSpec: emptyRunSpec('windows-sandbox'),
            defaultOptions: {
              timeoutSeconds: 300,
              maxQueueAgeSeconds: 900,
              retryLimit: 0,
            },
            optionSchema: {
              timeoutMinSeconds: 10,
              timeoutMaxSeconds: 900,
              queueAgeMinSeconds: 10,
              queueAgeMaxSeconds: 900,
              retryLimitMax: 3,
            },
          },
        ],
      })
      const d = editor({ hash: 'a'.repeat(64) })
      await waitFor(() => expect(d.current.picks).toEqual(['windows']))
      await waitFor(() => expect(d.current.blockers).toEqual([]))
      act(() => d.current.setRun({ durationSeconds: 60 }))
      act(() => d.current.compare())
      return d
    }
    const durations = (config: unknown) =>
      (
        config as {
          variants: Array<{
            runOptions: Record<string, { durationSeconds: number }>
          }>
        }
      ).variants.map((v) => v.runOptions['windows-sandbox'].durationSeconds)

    it('changes B only, and shows each setup with its own options', async () => {
      check.mockResolvedValue(ok)
      const d = await comparing()
      act(() => d.current.setRun({ durationSeconds: 120 }))
      expect(d.current.shared?.durationSeconds).toBe(120)
      act(() => d.current.editVariant(0))
      expect(d.current.shared?.durationSeconds).toBe(60)
      act(() => d.current.setRun({ durationSeconds: 90 }))
      act(() => d.current.editVariant(1))
      expect(d.current.shared?.durationSeconds).toBe(120)
      await waitFor(() => expect(d.current.blockers).toEqual([]))
      expect(durations(check.mock.calls.at(-1)![0])).toEqual([90, 120])
    })

    it('cannot be queued before the backend has agreed to exactly these setups', async () => {
      check.mockResolvedValue({
        ...ok,
        ok: false,
        reasons: ['Both are equal.'],
      })
      const d = await comparing()
      expect(d.current.blockers).toEqual(['Checking both variants.'])
      await waitFor(() =>
        expect(d.current.blockers).toEqual(['Both are equal.']),
      )
      check.mockResolvedValue(ok)
      act(() => d.current.setRun({ durationSeconds: 120 }))
      expect(d.current.blockers).toEqual(['Checking both variants.'])
      await waitFor(() => expect(d.current.blockers).toEqual([]))
    })

    it('sends the same id again after an answer that got lost, and another for other setups', async () => {
      check.mockResolvedValue(ok)
      const d = await comparing()
      act(() => d.current.setRun({ durationSeconds: 120 }))
      await waitFor(() => expect(d.current.blockers).toEqual([]))
      startComparison.mockRejectedValueOnce(new Error('timed out'))
      startComparison.mockResolvedValue({
        comparison: { id: 'cmp_1', name: 'n' },
        reused: true,
      })
      await act(() => d.current.queue().catch(() => undefined))
      const queued = await act(() => d.current.queue())
      expect(queued.comparison).toEqual({ id: 'cmp_1', name: 'n' })
      act(() => d.current.setRun({ durationSeconds: 150 }))
      await act(() => d.current.queue())
      const ids = startComparison.mock.calls.map(
        ([vars]) => (vars as [{ operationId: string }])[0].operationId,
      )
      expect(ids[0].length).toBeGreaterThanOrEqual(16)
      expect(ids[1]).toBe(ids[0])
      expect(ids[2]).not.toBe(ids[0])
    })
  })
})
