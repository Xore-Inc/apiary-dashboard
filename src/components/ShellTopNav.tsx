import { AlertBell } from './AlertBell'
import { LiveBadge } from './LiveBadge'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { Kbd } from '@astryxdesign/core/Kbd'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Divider } from '@astryxdesign/core/Divider'
import { TopNav, TopNavHeading } from '@astryxdesign/core/TopNav'
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import {
  TOP_NAV_END_ID,
  ViewTabsBar,
  ViewTabsMenu,
  useViewTabs,
} from './ViewTabs'
import { useAppShellMobile } from '@astryxdesign/core/AppShell'
import { useLocation } from '@tanstack/react-router'
import { RangePicker } from './RangePicker'
import { defaultRangeOf, timeScopeOf } from '#/lib/range'
import type { ShellConfig } from '#/data/types'
import { usePreferences } from '#/lib/prefs'

// Phones get a second row for the page's views and the time range. Which
// row shows them is decided in CSS (styles.css, 640 px), so the server's
// render is already right before any script runs.

/** The APIARY emblem, from the brand's own assets (APIARY branding/assets/
 * logo): the compact mark, as the brand asks below 64 px, in its light or
 * dark artwork. A chosen theme picks it on the server; the system theme lets
 * the browser pick before it paints. The heading beside it names the link. */
const MARK = {
  light: '/brand/apiary-compact-mark-for-light.svg',
  dark: '/brand/apiary-compact-mark-for-dark.svg',
}

/** The mark of the new look (Xore-Inc/APIARY#5108): the A, marked. One
 * artwork for light and dark, since the marker is the same in both. Shown
 * with the Verbatim palette until that look is the only one. */
const VERBATIM_MARK = '/brand/verbatim/apiary-mark.svg'

/** The name of an application nobody has named yet (the settings preview's
 * default): the top bar's link still has a name for assistive technology. */
const DEFAULT_APP_NAME = 'APIARY'

function BrandMark() {
  const prefs = usePreferences()
  const theme = prefs?.theme
  const mark = (src: string) => <img src={src} alt="" width={32} height={32} />
  if (prefs?.palette === 'verbatim') return mark(VERBATIM_MARK)
  if (theme === 'light' || theme === 'dark') return mark(MARK[theme])
  return (
    <picture>
      <source srcSet={MARK.dark} media="(prefers-color-scheme: dark)" />
      {mark(MARK.light)}
    </picture>
  )
}

export function ShellTopNav({
  config,
  onOpenPalette,
}: {
  config: ShellConfig
  onOpenPalette: () => void
}) {
  // A page with tabs gives the bar to them: the sidebar already says where
  // you are, and the tabs say which view.
  const hasTabs = useViewTabs() !== null
  // In the drawer layout the tabs become one Views menu and the controls
  // their icons; on a phone the views and range move to a row of their own.
  const { isMobile } = useAppShellMobile()
  return (
    <TopNav
      label="Page header"
      heading={
        <TopNavHeading
          logo={<BrandMark />}
          heading={config.presentation.appName || DEFAULT_APP_NAME}
          subheading={isMobile ? undefined : config.presentation.productLabel}
          headingHref="/"
        />
      }
      startContent={
        isMobile ? undefined : (
          <HStack gap={4} vAlign="center" className="apiary-desktop-start">
            {hasTabs && (
              // TopNav sizes its start slot to content, so the tabs get a fixed
              // budget: what the heading and end controls leave (the strip stops
              // at the end controls; tabs past them go into a More menu). Viewport
              // units are zoomed on large screens, so the zoom is divided out.
              // Where a page sits is its own header's trail (PageFrame).
              <StackItem
                size="fill"
                style={{
                  width: 'max(240px, calc(100vw / var(--ui-zoom, 1) - 730px))',
                }}
              >
                <ViewTabsBar />
              </StackItem>
            )}
          </HStack>
        )
      }
      endContent={
        // The tab strip measures up to here, so tabs never run under it.
        <HStack id={TOP_NAV_END_ID} gap={2} vAlign="center">
          {isMobile && (
            <StackItem className="max-sm:hidden">
              <ViewTabsMenu />
            </StackItem>
          )}
          {/* On a phone the range moves to a row of its own: the top bar has
              no room for it beside the controls. */}
          <StackItem className="max-sm:hidden">
            <DesktopRangePicker compact={isMobile} />
          </StackItem>
          {isMobile ? (
            <Button
              data-replay
              label="Search"
              variant="secondary"
              size="md"
              isIconOnly
              tooltip="Search"
              icon={<Icon icon={MagnifyingGlassIcon} size="sm" />}
              onClick={onOpenPalette}
            />
          ) : (
            <HStack gap={1.5} vAlign="center">
              <Button
                data-replay
                label="Search"
                variant="secondary"
                size="sm"
                icon={<Icon icon={MagnifyingGlassIcon} size="sm" />}
                onClick={onOpenPalette}
              />
              <Kbd keys="mod+k" />
            </HStack>
          )}
          <AlertBell compact={isMobile} />
          <LiveBadge compact={isMobile} />
        </HStack>
      }
    />
  )
}

/** Where the route's time control stands: the picker shows only where a window is read (timeScopeOf). */
function useTimeScope() {
  return timeScopeOf(useLocation({ select: (location) => location.pathname }))
}

/** The range a route shows when its URL names none (defaultRangeOf). */
function useDefaultRange() {
  return defaultRangeOf(
    useLocation({ select: (location) => location.pathname }),
  )
}

/** A phone's second row: the page's views (when it has any) and the time
 * range, under the top bar where there is room for them. */
export function PhoneViewBar() {
  const timeScope = useTimeScope()
  const defaultRange = useDefaultRange()
  return (
    <VStack gap={0} className="sm:hidden">
      <HStack
        gap={2}
        vAlign="center"
        hAlign="between"
        paddingInline={4}
        paddingBlock={2}
      >
        <ViewTabsMenu />
        <StackItem size="fill" />
        {timeScope !== 'none' && (
          <RangePicker compact scope={timeScope} defaultRange={defaultRange} />
        )}
      </HStack>
      <Divider />
    </VStack>
  )
}

/** The desktop top bar's picker, shown only on routes that read a window. */
function DesktopRangePicker({ compact }: { compact: boolean }) {
  const timeScope = useTimeScope()
  const defaultRange = useDefaultRange()
  return timeScope === 'none' ? null : (
    <RangePicker
      compact={compact}
      scope={timeScope}
      defaultRange={defaultRange}
    />
  )
}
