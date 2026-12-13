// @vitest-environment jsdom
// The page's theme is its own chunk (#578): the first render waits for it,
// and a later change keeps the current theme on screen until the next one
// has loaded, never a blank page.
import { Suspense } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { loadTheme, loadedTheme, useAppTheme } from './appTheme'
import type { Palette } from '#/data/types'

function Probe({ palette }: { palette: Palette }) {
  return <p>{useAppTheme(palette).name}</p>
}
const view = (palette: Palette) => (
  <Suspense fallback={<p>loading</p>}>
    <Probe palette={palette} />
  </Suspense>
)

afterEach(cleanup)

describe('useAppTheme', () => {
  it('waits for the first theme, then renders it', async () => {
    expect(loadedTheme('neutral-sage')).toBeUndefined()
    await act(async () => {
      render(view('sage'))
      await loadTheme('neutral-sage')
    })
    expect(screen.getByText('neutral-sage')).toBeTruthy()
  })

  it('keeps the current theme until the next one has loaded', async () => {
    const { rerender } = render(view('sage'))
    expect(screen.getByText('neutral-sage')).toBeTruthy()
    expect(loadedTheme('neutral-rose')).toBeUndefined()
    await act(async () => {
      rerender(view('rose'))
    })
    // Not loaded yet: still the current theme, never the fallback.
    expect(loadedTheme('neutral-rose')).toBeUndefined()
    expect(screen.queryByText('loading')).toBeNull()
    expect(screen.getByText('neutral-sage')).toBeTruthy()
    await act(() => loadTheme('neutral-rose'))
    expect(screen.getByText('neutral-rose')).toBeTruthy()
  })
})
