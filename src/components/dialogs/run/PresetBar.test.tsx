// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PresetBar } from './PresetBar'
import type { RunEditorState } from './useRunDialog'

afterEach(cleanup)

it('says why a preset was refused and keeps the page', async () => {
  const preset = { id: 'p1', name: 'mine' }
  const updatePreset = vi.fn(() =>
    Promise.reject(new Error('That name is taken.')),
  )
  const d = {
    state: { presetName: '' },
    presets: [preset],
    selectedPreset: preset,
    prefs: { autosave: false, selectedPreset: 'p1' },
    updatePreset,
  } as unknown as RunEditorState
  render(<PresetBar d={d} />)
  fireEvent.click(screen.getByRole('button', { name: 'Update mine' }))
  expect(await screen.findByText('Preset not saved')).toBeTruthy()
  expect(screen.getByText(/That name is taken/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Update mine' })).toBeTruthy()
})
