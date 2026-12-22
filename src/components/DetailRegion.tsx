// A record opened from a list, in the page (#675, #689): beside its list
// where the page has room for both, in its place with a way back where it has
// not. Nothing covers the page and the shell stays usable.
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { useWide } from '#/lib/useWide'

/** The opened record: the way back, its title (which takes the focus when it
 * opens) and its content. */
export function DetailRegion({
  title,
  subtitle,
  back,
  onBack,
  actions,
  children,
}: {
  title: string
  subtitle?: ReactNode
  /** Where the way back leads: "Back to processes". */
  back: string
  onBack: () => void
  actions?: ReactNode
  children: ReactNode
}) {
  const region = useRef<HTMLDivElement>(null)
  useEffect(() => {
    region.current?.focus({ preventScroll: true })
    const top = region.current?.getBoundingClientRect().top ?? 0
    if (top < 0 || top > window.innerHeight / 2)
      region.current?.scrollIntoView({ block: 'start' })
  }, [])
  return (
    <VStack
      gap={3}
      ref={region}
      role="region"
      aria-label={title}
      tabIndex={-1}
      data-detail-region
    >
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button label={back} size="sm" variant="secondary" onClick={onBack} />
        <Heading level={3}>{title}</Heading>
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

/** A list and the record opened from it. `wideAt` is the width, in pixels,
 * from which both fit beside each other; `listWidth` fixes the list's. */
export function SplitDetail({
  list,
  detail,
  wideAt,
  listWidth,
}: {
  list: ReactNode
  detail: ReactNode
  wideAt: number
  listWidth?: number
}) {
  const [region, wide] = useWide(wideAt)
  return (
    <VStack ref={region}>
      {detail && wide ? (
        <HStack gap={4} vAlign="start">
          {listWidth ? (
            <VStack width={listWidth}>{list}</VStack>
          ) : (
            <StackItem size="fill">{list}</StackItem>
          )}
          <StackItem size="fill">{detail}</StackItem>
        </HStack>
      ) : (
        (detail ?? list)
      )}
    </VStack>
  )
}

/** Gives the focus back to what opened a record once it is closed. */
export function useReturnFocus<T extends string | number>(
  open: T | undefined,
  opener: (closed: T) => string,
) {
  const last = useRef(open)
  useEffect(() => {
    const closed = last.current
    last.current = open
    if (closed !== undefined && open === undefined)
      document
        .querySelector<HTMLElement>(opener(closed))
        ?.focus({ preventScroll: true })
  }, [open])
}
