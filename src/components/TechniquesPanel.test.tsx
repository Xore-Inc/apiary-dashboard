// @vitest-environment jsdom
// A technique's id and its name share one narrow cell on a phone, and the id
// was cut to a character: the name may move under the id.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HStack } from '@astryxdesign/core/Stack'
import { TechniquesPanel } from './DetailBlocks'

afterEach(cleanup)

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
  it('lets the name move under the id', () => {
    const [oneLine, wrapping] = [stack(), stack('wrap')]
    expect(oneLine).not.toEqual(wrapping)
    render(<TechniquesPanel techniques={techniques} />)
    expect(pair()).toEqual(wrapping)
    expect(screen.getByRole('link', { name: 'T0000.001' })).toBeTruthy()
  })
})
