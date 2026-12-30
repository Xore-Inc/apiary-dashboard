// @vitest-environment jsdom
// apiary-dashboard#963: what was not compared never reads as "in order".
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { UploadComparisonWire } from '#/data/contracts/operations'
import { UploadReceipts } from './UploadReceipts'

const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useHydrated: () => true,
}))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  uploadReceiptsQuery: () => ({
    queryKey: ['getUploadReceipts'],
    queryFn: () => read(),
    retry: false,
  }),
}))

const none = { count: 0, oldest_age_seconds: null }
const side = (over: object = {}): UploadComparisonWire => ({
  available: true,
  complete: true,
  receipts: 105,
  objects: 91,
  pending_receipts: none,
  missing_objects: none,
  unreferenced_objects: none,
  abandoned_temporary_files: none,
  uploads_in_progress: none,
  ...over,
})

beforeEach(() => {
  session.isAdmin = true
  read.mockReset()
})
afterEach(cleanup)

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UploadReceipts />
    </QueryClientProvider>,
  )
const cells = async (name: string) =>
  within(await screen.findByRole('table', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(1)
        .map((cell) => cell.textContent),
    )

it('keeps samples and tools, and every kind of difference, apart', async () => {
  read.mockResolvedValue({
    samples: side({
      missing_objects: { count: 1, oldest_age_seconds: 7200 },
      uploads_in_progress: { count: 2, oldest_age_seconds: 60 },
    }),
    tools: side({
      pending_receipts: { count: 3, oldest_age_seconds: 2246400 },
    }),
  })
  show()
  const zero = ['0', 'None']
  const samples = await cells('Uploaded samples')
  expect(samples[0]).toEqual(zero)
  expect(samples[1][0]).toBe('1')
  expect(samples[1][1]).toMatch(/^2 ?h/)
  expect(samples.slice(2, 4)).toEqual([zero, zero])
  expect(samples[4][0]).toBe('2')
  const tools = await cells('Uploaded tools')
  expect(tools[0][0]).toBe('3')
  expect(tools[0][1]).toMatch(/^26 ?d/)
  expect(tools.slice(1)).toEqual([zero, zero, zero, zero])
  expect(screen.getByText(/nothing is deleted/)).toBeTruthy()
  expect(screen.queryByText('Not every receipt was read')).toBeNull()
})

it('gives no counts for a folder that was not read, and qualifies partial ones', async () => {
  read.mockResolvedValue({
    samples: { available: false },
    tools: side({ complete: false }),
  })
  show()
  expect(await cells('Uploaded tools')).toHaveLength(5)
  expect(screen.getByText('Not every receipt was read')).toBeTruthy()
  expect(screen.getByText('Folder not readable')).toBeTruthy()
  expect(screen.queryByRole('table', { name: 'Uploaded samples' })).toBeNull()
})

it('says that nothing was compared, and keeps old counts named as old', async () => {
  read.mockRejectedValueOnce(new Error('down'))
  show()
  expect(await screen.findByText('Uploads were not compared')).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()

  read.mockResolvedValueOnce({ samples: side(), tools: side() })
  fireEvent.click(screen.getByRole('button', { name: 'Compare again' }))
  expect(await cells('Uploaded samples')).toHaveLength(5)
  expect(screen.queryByText('Uploads were not compared')).toBeNull()

  read.mockRejectedValueOnce(new Error('down'))
  fireEvent.click(screen.getByRole('button', { name: 'Compare again' }))
  expect(await screen.findByText(/last successful read/)).toBeTruthy()
  expect(await cells('Uploaded samples')).toHaveLength(5)
})

it('asks for nothing and shows nothing to a viewer', () => {
  session.isAdmin = false
  const { container } = show()
  expect(container.textContent).toBe('')
  expect(read).not.toHaveBeenCalled()
})
