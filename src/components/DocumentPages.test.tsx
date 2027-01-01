// @vitest-environment jsdom
// APIARY#4726: every page keeps its number, and only the page on show is loaded.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DocumentPagesWire } from '#/data/contracts/evidence'
import { DocumentPages } from './DocumentPages'

const HASH = 'a'.repeat(64)
const read = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('#/lib/session', () => ({ useIsAdmin: () => session.isAdmin }))
vi.mock('#/data/resources', async (original) => ({
  ...(await original<object>()),
  documentPagesQuery: (hash: string) => ({
    queryKey: ['getDocumentPages', hash],
    queryFn: () => read(hash),
    retry: false,
  }),
}))

const drawn: DocumentPagesWire = {
  state: 'partial',
  label: 'Not everything is shown',
  note: '1 of 2 pages are shown.',
  pages_total: 2,
  pages: [
    {
      page: 1,
      state: 'rendered',
      label: 'Shown',
      text: 'Page 1 of 2',
      has_picture: true,
      width: 700,
      height: 1400,
    },
    {
      page: 2,
      state: 'failed',
      label: 'Could not be drawn',
      text: 'Page 2 of 2 could not be drawn',
      has_picture: false,
      width: null,
      height: null,
    },
  ],
  renderer: 'poppler 25.12.0',
  rendered_at: '2027-01-01T22:00:00Z',
}

beforeEach(() => {
  session.isAdmin = true
  read.mockReset()
})
afterEach(cleanup)

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DocumentPages hash={HASH} />
    </QueryClientProvider>,
  )

it('loads the picture of the page on show only, and names a page without one', async () => {
  read.mockResolvedValue(drawn)
  show()
  const picture = await screen.findByRole('img', { name: 'Page 1 of 2' })
  expect(picture.getAttribute('src')).toMatch(
    new RegExp(`/api/document-page/${HASH}/1$`),
  )
  expect(document.querySelectorAll('img')).toHaveLength(1)
  expect(screen.getByText('1 of 2 pages are shown.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /next/i }))
  expect(
    (await screen.findAllByText(/Page 2 of 2 could not be drawn/)).length,
  ).toBeGreaterThan(0)
  expect(document.querySelectorAll('img')).toHaveLength(0)
})

it('says when a picture did not load', async () => {
  read.mockResolvedValue(drawn)
  show()
  fireEvent.error(await screen.findByRole('img', { name: 'Page 1 of 2' }))
  expect(screen.getByText('The picture did not load')).toBeTruthy()
})

it('gives the reason when there are no pictures', async () => {
  read.mockResolvedValue({
    ...drawn,
    state: 'encrypted',
    label: 'Needs a password',
    note: 'The document opens only with a password.',
    pages: [],
  })
  show()
  expect(await screen.findByText('Needs a password')).toBeTruthy()
  expect(document.querySelectorAll('img')).toHaveLength(0)
})

it('is not there for other files, for a file that is gone, or for a viewer', async () => {
  for (const answer of [{ ...drawn, state: 'unsupported' }, null]) {
    read.mockResolvedValue(answer)
    const { container, unmount } = show()
    await waitFor(() => expect(read).toHaveBeenCalled())
    await new Promise((done) => setTimeout(done, 20))
    expect(container.textContent).toBe('')
    unmount()
    read.mockReset()
  }
  session.isAdmin = false
  const { container } = show()
  expect(container.textContent).toBe('')
  expect(read).not.toHaveBeenCalled()
})
