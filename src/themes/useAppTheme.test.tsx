// @vitest-environment jsdom
// Each version of the theme is its own chunk (#578): the first render waits
// for it, and a change of the contrast preference keeps the current version
// on screen until the next one has loaded, never a blank page.
import { Suspense } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { loadTheme, loadedTheme, useAppTheme } from './appTheme'

function Probe({ highContrast }: { highContrast: boolean }) {
  return <p>{useAppTheme(highContrast).name}</p>
}
const view = (highContrast: boolean) => (
  <Suspense fallback={<p>loading</p>}>
    <Probe highContrast={highContrast} />
  </Suspense>
)

afterEach(cleanup)

describe('useAppTheme', () => {
  it('waits for the first theme, then renders it', async () => {
    expect(loadedTheme('verbatim')).toBeUndefined()
    await act(async () => {
      render(view(false))
      await loadTheme('verbatim')
    })
    expect(screen.getByText('verbatim')).toBeTruthy()
  })

  it('keeps the current theme until the next one has loaded', async () => {
    const { rerender } = render(view(false))
    expect(screen.getByText('verbatim')).toBeTruthy()
    expect(loadedTheme('verbatim-hc')).toBeUndefined()
    await act(async () => {
      rerender(view(true))
    })
    // Not loaded yet: still the current theme, never the fallback.
    expect(loadedTheme('verbatim-hc')).toBeUndefined()
    expect(screen.queryByText('loading')).toBeNull()
    expect(screen.getByText('verbatim')).toBeTruthy()
    await act(() => loadTheme('verbatim-hc'))
    expect(screen.getByText('verbatim-hc')).toBeTruthy()
  })
})
