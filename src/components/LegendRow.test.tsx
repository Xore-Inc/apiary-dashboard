// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { LegendRow, columnsThatFit } from './LegendRow'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** The row as the browser would measure it at `width`. */
const at = (width: number) =>
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)

const row = (legend?: string) =>
  render(
    <LegendRow
      first={<p>line and fields</p>}
      legend={legend ? <p>{legend}</p> : undefined}
      rest={[<p key="a">decoy</p>, <p key="b">origin</p>]}
    />,
  )

const order = () =>
  [...document.querySelectorAll('p')].map((node) => node.textContent)

describe('columnsThatFit', () => {
  it('counts columns as the grid does: the gaps between them need room too', () => {
    expect(columnsThatFit(340, 16, 340)).toBe(1)
    expect(columnsThatFit(695, 16, 340)).toBe(1)
    expect(columnsThatFit(696, 16, 340)).toBe(2)
    expect(columnsThatFit(1051, 16, 340)).toBe(2)
    expect(columnsThatFit(1052, 16, 340)).toBe(3)
    expect(columnsThatFit(120, 16, 340)).toBe(1)
  })
})

describe('LegendRow', () => {
  it('is the three cards in their order when there is no legend', () => {
    at(1132)
    row()
    expect(order()).toEqual(['line and fields', 'decoy', 'origin'])
  })

  it('keeps the other cards in their places and sets the legend under them, beside the line, when the cards stand side by side', () => {
    at(1132)
    row('part by part')
    expect(order()).toEqual([
      'line and fields',
      'decoy',
      'origin',
      'part by part',
    ])
    // The legend shares a cell with the two cards, not with the line: it is
    // no part of the first card's height above the fields.
    const legend = screen.getByText('part by part')
    const decoy = screen.getByText('decoy')
    const line = screen.getByText('line and fields')
    const cell = legend.parentElement?.parentElement
    expect(cell?.contains(decoy)).toBe(true)
    expect(cell?.contains(line)).toBe(false)
  })

  it('sets the legend after all three cards in one column, so no recorded field stands lower for it', () => {
    at(342)
    row('part by part')
    expect(order()).toEqual([
      'line and fields',
      'decoy',
      'origin',
      'part by part',
    ])
  })

  it('waits with the legend until the row has been measured', () => {
    at(0)
    row('part by part')
    expect(order()).toEqual(['line and fields', 'decoy', 'origin'])
  })
})
