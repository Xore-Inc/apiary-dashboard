// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
      legend={
        legend
          ? {
              title: 'The line, part by part',
              count: 10,
              body: <p>{legend}</p>,
            }
          : undefined
      }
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
    // Open, under a heading of its own; no button to open it.
    expect(
      screen.getByRole('heading', { name: 'The line, part by part' }),
    ).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    let cell: Element | null = legend
    while (cell && !cell.contains(decoy)) cell = cell.parentElement
    expect(cell).not.toBeNull()
    expect(cell?.contains(line)).toBe(false)
  })

  it('is one closed row after the first card in one column, which says what it holds and opens on a tap', async () => {
    at(342)
    row('part by part')
    // Closed (the page hides the part it controls; the live check looks at
    // that in a browser): the cards stand as they always have.
    const trigger = screen.getByRole('button', {
      name: 'The line, part by part · 10',
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    // It stands between the first card and the next.
    const line = screen.getByText('line and fields')
    const decoy = screen.getByText('decoy')
    expect(
      line.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      trigger.compareDocumentPosition(decoy) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    // The opened part is the one the button says it controls.
    const controlled = document.getElementById(
      trigger.getAttribute('aria-controls') ?? '',
    )
    expect(controlled?.contains(screen.getByText('part by part'))).toBe(true)
  })

  it('waits with the legend until the row has been measured', () => {
    at(0)
    row('part by part')
    expect(order()).toEqual(['line and fields', 'decoy', 'origin'])
  })
})
