// The first row of an event's page: the card with the recorded line and its
// fields, and the two cards beside it. A reading never pushes recorded
// content down, so a line read in several numbered parts gets its sentences
// as a legend of their own: open, in the free room beside the line, where the
// cards stand side by side; and where they stand in one column, as one closed
// row after the first card that says what it holds and opens on a tap. The
// numbers on the line stay either way.
import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible'
import { Grid, GridSpan } from '@astryxdesign/core/Grid'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Panel } from './DashboardBlocks'

/** The least width of a card in this row. */
const CARD_WIDTH = 340

/** How many columns of at least `minWidth` fit `width`, as the Grid's own
 * `{ minWidth, repeat: 'fit' }` counts them. */
export const columnsThatFit = (
  width: number,
  gap: number,
  minWidth: number,
): number => Math.max(1, Math.floor((width + gap) / (minWidth + gap)))

/** The sentences about a line, to stand beside it. */
export type Legend = {
  title: string
  /** How many sentences it holds: said on the closed row. */
  count: number
  body: ReactNode
}

/** The row. Without a legend it is the three cards in a grid, as it has
 * always been. */
export function LegendRow({
  first,
  legend,
  rest,
}: {
  first: ReactNode
  legend?: Legend
  rest: [ReactNode, ReactNode]
}) {
  const ref = useRef<HTMLDivElement>(null)
  // 0 until the row has been measured: the legend waits for that, so that it
  // appears in its place and nothing moves for it.
  const [columns, setColumns] = useState(0)
  const wanted = legend !== undefined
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
  // One column (or not measured yet): the cards as they have always been.
  // Open, the legend would stand before recorded content and push it down by
  // its whole height, so here it is one closed row after the card whose line
  // it reads.
  if (!legend || columns <= 1)
    return (
      <Grid ref={ref} columns={grid} gap={4}>
        {first}
        {legend && columns === 1 && (
          // A group of one, closed: the group gives the row a height a finger
          // can hit.
          <CollapsibleGroup
            density="spacious"
            defaultValue={[]}
            type="multiple"
          >
            <Collapsible
              value="legend"
              trigger={
                <Text type="label">{`${legend.title} · ${legend.count}`}</Text>
              }
            >
              {legend.body}
            </Collapsible>
          </CollapsibleGroup>
        )}
        {second}
        {third}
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
          <Panel title={legend.title}>{legend.body}</Panel>
        </VStack>
      </GridSpan>
    </Grid>
  )
}
