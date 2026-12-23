import { createContext, isValidElement } from 'react'
import type { ReactNode } from 'react'
import { BreadcrumbItem, Breadcrumbs } from '@astryxdesign/core/Breadcrumbs'
import {
  Layout,
  LayoutContent,
  LayoutFooter,
  LayoutHeader,
} from '@astryxdesign/core/Layout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Section } from '@astryxdesign/core/Section'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { Heading, Text } from '@astryxdesign/core/Text'
import { useLocation } from '@tanstack/react-router'
import { navItemFor, pageFor, sectionFor } from '#/lib/nav'
import { Pending } from './Pending'
import { useReadings } from './LineReading'

type PageFrameProps = {
  title: ReactNode
  description?: string
  /** Above the title: what kind of thing this is ("Source IP"). */
  label?: string
  /** Identity tokens beside the title (country, severity, tags…). */
  tokens?: ReactNode
  actions?: ReactNode
  /** Key facts in one scannable strip; a value still loading (undefined)
   * is a skeleton. */
  facts?: Array<{ label: string; value: ReactNode | undefined }>
  /** The page's filters: pinned under the title while the work scrolls (on
   * a phone they scroll with it, so they never take the screen). */
  toolbar?: ReactNode
  /** Where this page sits and the way back up. Defaults to the trail the
   * navigation gives this address; detail pages add their list stepper. */
  trail?: ReactNode
  /** Caps the work's width (a single-column form); the header and its left
   * edge stay where every other page has them. */
  contentWidth?: number
  /** Pinned under the work: the submit area of a form longer than the
   * screen. */
  footer?: ReactNode
  children: ReactNode
}

/** Set by a detail page's frame: its panels are sections of one record, not
 * widgets, so they drop the card (see DashboardBlocks' Panel). */
export const DetailContext = createContext(false)

/** The way up: the page's section, its parent list when this is a page
 * opened from one, and anything the page adds at the end (a list stepper).
 * `parent` overrides it: back to the list this page was opened from, with
 * its filters, under that list's own title. `title` is the page's heading
 * beside the trail: when it is the page's own name, that crumb is dropped so
 * the name is said once. */
export function PageTrail({
  parent: from,
  end,
  title,
}: {
  parent?: { href: string; title: string }
  end?: ReactNode
  title?: string
}) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const section = sectionFor(pathname)
  const parent = navItemFor(pathname)
  const isDrillDown = parent !== undefined && parent.to !== pathname
  const current = pageFor(pathname)
  const showCurrent = title !== current
  const crumbs = [
    section && (
      <BreadcrumbItem key="section" isCurrent={false}>
        {section}
      </BreadcrumbItem>
    ),
    from ? (
      <BreadcrumbItem key="from" href={from.href}>
        {from.title}
      </BreadcrumbItem>
    ) : (
      isDrillDown && (
        <BreadcrumbItem key="from" href={parent.to}>
          {parent.label}
        </BreadcrumbItem>
      )
    ),
    showCurrent && (
      <BreadcrumbItem key="current" isCurrent>
        {current}
      </BreadcrumbItem>
    ),
  ].filter(Boolean)
  // One height, whether the trail has one crumb or a stepper.
  return (
    <HStack gap={3} vAlign="center" wrap="wrap" minHeight={24}>
      {crumbs.length > 0 && (
        <Breadcrumbs variant="supporting" label="You are here">
          {crumbs}
        </Breadcrumbs>
      )}
      {end}
    </HStack>
  )
}

/** A title of more characters than this takes over two lines of the page's
 * heading size on a phone. */
const LONG_TITLE = 40

/** How many characters a title has, whatever it is wrapped in. */
function lengthOf(node: ReactNode): number {
  if (typeof node === 'string' || typeof node === 'number')
    return String(node).length
  if (Array.isArray(node)) {
    let total = 0
    for (const child of node) total += lengthOf(child as ReactNode)
    return total
  }
  if (isValidElement<{ children?: ReactNode }>(node))
    return lengthOf(node.props.children)
  return 0
}

/** The one page frame: trail, title row, description, key facts and
 * filters pinned at the top; the work scrolls under them, full width
 * unless a form caps it. Every page renders through it, so the title, the
 * way back and the actions are in the same place on every page. */
export function PageFrame({
  title,
  description,
  label,
  tokens,
  actions,
  facts,
  toolbar,
  trail,
  contentWidth,
  footer,
  children,
}: PageFrameProps) {
  // In the new look a title (often a captured value) is never cut: it wraps
  // over as many lines as it needs, also on a phone. One line of the wider,
  // bolder face showed less than today, and a title cut after some lines
  // keeps its rest in a tooltip a phone cannot open.
  const whole = useReadings()
  // On a phone a long title is set one step of the heading scale smaller, so
  // that it takes fewer lines and pushes the page down less. It stays the
  // page's first heading for a screen reader.
  const phone = useMediaQuery('(max-width: 639px)')
  const smaller = whole && phone && lengthOf(title) > LONG_TITLE
  return (
    <Layout
      height="fill"
      padding={6}
      // The work scrolls under the pinned header: a full-bleed line fences it.
      defaultHasDividers
      header={
        <LayoutHeader>
          <VStack gap={2}>
            {trail ?? (
              <PageTrail
                title={typeof title === 'string' ? title : undefined}
              />
            )}
            <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
              {/* The title, its tokens and its description on one line: the
                  description wraps under them only when the width runs out. */}
              <HStack gap={3} vAlign="center" wrap="wrap">
                {label && (
                  <Text type="label" color="secondary">
                    {label}
                  </Text>
                )}
                {/* The page's h1, set in the h2 type size (styles.css). */}
                {/* One line: a long title (a captured value) is cut with an ellipsis, and its full text is in the tooltip (D3 #4035). */}
                <Heading
                  level={smaller ? 2 : 1}
                  accessibilityLevel={1}
                  maxLines={whole ? 0 : 1}
                  className={whole ? 'wrap-anywhere' : undefined}
                >
                  {title}
                </Heading>
                {tokens}
                {description && <Text type="supporting">{description}</Text>}
              </HStack>
              {actions && (
                <HStack gap={2} vAlign="center" wrap="wrap">
                  {actions}
                </HStack>
              )}
            </HStack>
            {facts && facts.length > 0 && (
              <MetadataList orientation="horizontal" columns="multi">
                {facts.map((fact) => (
                  <MetadataListItem key={fact.label} label={fact.label}>
                    <Pending>{fact.value}</Pending>
                  </MetadataListItem>
                ))}
              </MetadataList>
            )}
          </VStack>
        </LayoutHeader>
      }
      content={
        // The work scrolls on its own, and while it is still loading
        // (skeletons) nothing in it takes focus: a named, focusable region
        // lets the keyboard scroll it (WCAG 2.1.1).
        <LayoutContent
          tabIndex={0}
          role="region"
          label={typeof title === 'string' ? title : 'Page content'}
        >
          <VStack gap={5}>
            {toolbar && (
              <Section
                className="sticky top-0 z-10 max-sm:static"
                dividers={['bottom']}
                paddingBlock={3}
                paddingInline={6}
              >
                {toolbar}
              </Section>
            )}
            {contentWidth ? (
              <VStack maxWidth={contentWidth}>{children}</VStack>
            ) : (
              children
            )}
          </VStack>
        </LayoutContent>
      }
      footer={footer ? <LayoutFooter>{footer}</LayoutFooter> : undefined}
    />
  )
}
