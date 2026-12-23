// The first row of an event's page: the card with the recorded line and its
// fields, and the two cards beside it. A reading never pushes a recorded
// field down, so a line read in several numbered parts gets its sentences as
// a legend of their own: in the free room beside the line where the cards
// stand side by side, and after the three cards where they stand in one
// column.
import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Grid, GridSpan } from '@astryxdesign/core/Grid'
import { VStack } from '@astryxdesign/core/Stack'

/** The least width of a card in this row. */
const CARD_WIDTH = 340

/** How many columns of at least `minWidth` fit `width`, as the Grid's own
 * `{ minWidth, repeat: 'fit' }` counts them. */
export const columnsThatFit = (
  width: number,
  gap: number,
  minWidth: number,
): number => Math.max(1, Math.floor((width + gap) / (minWidth + gap)))

/** The row. Without a legend it is the three cards in a grid, as it has
 * always been. */
export function LegendRow({
  first,
  legend,
  rest,
}: {
  first: ReactNode
  legend?: ReactNode
  rest: [ReactNode, ReactNode]
}) {
  const ref = useRef<HTMLDivElement>(null)
  // 0 until the row has been measured: the legend waits for that, so that it
  // appears in its place and nothing moves for it.
  const [columns, setColumns] = useState(0)
  const wanted = legend !== undefined && legend !== null && legend !== false
  useLayoutEffect(() => {
    const el = ref.current
    if (!wanted || !el) return
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 0
      setColumns(
        el.clientWidth > 0
          ? columnsThatFit(el.clientWidth, gap, CARD_WIDTH)
          : 0,
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [wanted])
  const [second, third] = rest
  const grid = { minWidth: CARD_WIDTH, repeat: 'fit' } as const
  // One column (or not measured yet): the cards as they have always been,
  // and the legend after them, so that no recorded field stands lower for it.
  if (!wanted || columns <= 1)
    return (
      <Grid ref={ref} columns={grid} gap={4}>
        {first}
        {second}
        {third}
        {columns === 1 && legend}
      </Grid>
    )
  // Side by side: the other cards keep their places, and the legend takes
  // the room under them, beside the line.
  return (
    <Grid ref={ref} columns={grid} gap={4}>
      {first}
      <GridSpan columns={columns === 2 ? 1 : 2}>
        <VStack gap={4}>
          {columns === 2 ? (
            <>
              {second}
              {third}
            </>
          ) : (
            <Grid columns={2} gap={4}>
              {second}
              {third}
            </Grid>
          )}
          {legend}
        </VStack>
      </GridSpan>
    </Grid>
  )
}
