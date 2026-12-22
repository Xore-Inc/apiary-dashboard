// A record opened from a list, in the page (#675, #689): beside its list
// where the page has room for both, in its place with a way back where it has
// not. Nothing covers the page and the shell stays usable.
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { useWide } from '#/lib/useWide'

/** The opened record: the way back, its title (which takes the focus when it
 * opens) and its content. */
export function DetailRegion({
  record,
  title,
  subtitle,
  back,
  onBack,
  actions,
  children,
}: {
  /** Which record this is: another one starts at its title. */
  record: string | number
  title: string
  subtitle?: ReactNode
  /** Where the way back leads: "Back to processes". */
  back: string
  onBack: () => void
  actions?: ReactNode
  children: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  useEffect(() => {
    const top = heading.current?.getBoundingClientRect().top ?? 0
    if (top < 0 || top > window.innerHeight / 2)
      heading.current?.scrollIntoView({ block: 'start' })
  }, [record])
  return (
    <VStack gap={3} role="region" aria-label={title} data-detail-region>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button label={back} size="sm" variant="secondary" onClick={onBack} />
        <Heading level={3} ref={heading} tabIndex={-1}>
          {title}
        </Heading>
        {actions}
      </HStack>
      {typeof subtitle === 'string' ? (
        <Text type="supporting">{subtitle}</Text>
      ) : (
        subtitle
      )}
      {children}
    </VStack>
  )
}

/** A list and the record opened from it. From `wideAt` pixels both are on
 * screen, each scrolling on its own, with the opened row in view; below that
 * the record takes the list's place. */
export function SplitDetail({
  list,
  detail,
  record,
  isLoaded = true,
  wideAt,
}: {
  list: ReactNode
  detail: ReactNode
  /** Which record is open. */
  record: string | number | undefined
  /** Whether the list has its rows. */
  isLoaded?: boolean
  wideAt: number
}) {
  const [region, wide] = useWide(wideAt)
  const open = record !== undefined
  const split = open && wide
  useEffect(() => {
    if (split)
      region.current
        ?.querySelector('[aria-current="true"], [aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest' })
  }, [split, record, isLoaded])
  return (
    <VStack ref={region}>
      <Grid columns={split ? 2 : 1} gap={4} align="start">
        {(!open || split) && <Pane isBounded={split}>{list}</Pane>}
        {open && <Pane isBounded={split}>{detail}</Pane>}
      </Grid>
    </VStack>
  )
}

function Pane({
  isBounded,
  children,
}: {
  isBounded: boolean
  children: ReactNode
}) {
  return (
    <VStack height={isBounded ? 'calc(70dvh / var(--ui-zoom, 1))' : undefined}>
      <StackItem size="fill" isScrollable={isBounded}>
        {children}
      </StackItem>
    </VStack>
  )
}

/** Gives the focus back to what opened a record once it is closed, as soon as
 * that is on the page again, unless the focus is somewhere else by then. */
export function useReturnFocus<T extends string | number>(
  open: T | undefined,
  opener: (closed: T) => string,
) {
  const last = useRef(open)
  useEffect(() => {
    const closed = last.current
    last.current = open
    if (closed === undefined || open !== undefined) return
    const give = () => {
      if (document.activeElement !== document.body) return true
      const target = document.querySelector<HTMLElement>(opener(closed))
      target?.focus({ preventScroll: true })
      return target !== null
    }
    if (give()) return
    const observer = new MutationObserver(() => {
      if (give()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    const stop = setTimeout(() => observer.disconnect(), 5000)
    return () => {
      clearTimeout(stop)
      observer.disconnect()
    }
  }, [open])
}
