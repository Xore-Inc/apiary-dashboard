// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { RunEditorState } from './useRunDialog'
import { TargetBlock } from './TargetBlock'

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('#/lib/session', () => ({ useSearchHint: () => '' }))
vi.mock('#/data/writes', () => ({ createArchiveSelectionWrite: () => ({}) }))
vi.mock('#/lib/mutation', () => ({
  useDataMutation: () => ({ isPending: false, mutateAsync: vi.fn() }),
}))
vi.mock('./useRunDialog', () => ({ FILE_LIMIT_BYTES: 1, validUrl: () => true }))

const uploaded = (kind: string) =>
  ({
    state: {
      kind: 'file',
      file: new File(['x'], 'a.bin'),
      fileState: 'hashed',
      uploadState: 'done',
      upload: {
        sha256: 'a'.repeat(64),
        size: 1,
        name: 'a.bin',
        kind,
        isNew: true,
        email: null,
      },
    },
    listing: {},
    patch: vi.fn(),
    payload: null,
  }) as unknown as RunEditorState

afterEach(cleanup)

it('offers the members of a ZIP right after its upload (#673)', () => {
  render(<TargetBlock d={uploaded('zip')} />)
  expect(
    screen.getByRole('button', { name: 'Choose members first' }),
  ).toBeTruthy()
  cleanup()
  render(<TargetBlock d={uploaded('shell')} />)
  expect(
    screen.queryByRole('button', { name: 'Choose members first' }),
  ).toBeNull()
})
