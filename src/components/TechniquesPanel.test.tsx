// @vitest-environment jsdom
// A technique's id and its name share one narrow cell on a phone, and the id
// was cut to a character. In the new look the name may move under the id.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HStack } from '@astryxdesign/core/Stack'
import { TechniquesPanel } from './DetailBlocks'

const chosen = vi.hoisted(() => ({ palette: undefined as string | undefined }))
vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePreferences: () => (chosen.palette ? chosen : undefined),
}))

afterEach(() => {
  chosen.palette = undefined
  cleanup()
})

const techniques = [
  {
    id: 'T0000.001',
    name: 'An example technique',
    tactic: 'Execution',
    events: 3,
  },
]

// The box that holds the id and the name. Whether it may wrap is in its
// classes (jsdom does not evaluate them): a stack that wraps is the measure.
const pair = () =>
  [...screen.getByText('An example technique').parentElement!.classList].sort()
const stack = (wrap?: 'wrap') => {
  const { container, unmount } = render(
    <HStack gap={2} vAlign="center" wrap={wrap}>
      <span>a</span>
    </HStack>,
  )
  const found = [...(container.firstElementChild as HTMLElement).classList]
  unmount()
  return found.sort()
}

describe('TechniquesPanel', () => {
  it('keeps id and name on one line in the palettes of today', () => {
    const [oneLine, wrapping] = [stack(), stack('wrap')]
    expect(oneLine).not.toEqual(wrapping)
    render(<TechniquesPanel techniques={techniques} />)
    expect(pair()).toEqual(oneLine)
  })

  it('lets the name move under the id in the new look', () => {
    const wrapping = stack('wrap')
    chosen.palette = 'verbatim'
    render(<TechniquesPanel techniques={techniques} />)
    expect(pair()).toEqual(wrapping)
    expect(screen.getByRole('link', { name: 'T0000.001' })).toBeTruthy()
  })
})
