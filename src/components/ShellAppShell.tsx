import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { PagePending } from './PagePending'
import {
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
} from '@tanstack/react-router'
import { AppShell } from '@astryxdesign/core/AppShell'
import { CommandPalette } from '@astryxdesign/core/CommandPalette'
import { StackItem, VStack } from '@astryxdesign/core/Stack'
import { ToastViewport } from '@astryxdesign/core/Toast'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import type { SessionUser, ShellConfig } from '#/data/types'
import { navSectionsFor } from '#/lib/nav'
import { paletteSource } from '#/lib/paletteSource'
import type { PaletteItem } from '#/lib/paletteSource'
import { PaletteRow } from '#/components/PaletteRow'
import { usePredictivePrefetch } from '#/lib/prefetch'
import { usePreferences } from '#/lib/prefs'
import { recordRecentFromLocation } from '#/lib/recent'
import { EventNotifications } from './EventNotifications'
import { LiveToasts } from './LiveToasts'
import { ProblemReportButton } from './ProblemReportButton'
import type { PaneId } from './settings/registry'
import { ShellBanners, ShellStandingActions } from './ShellNotices'
import { ShellSideNav } from './ShellSideNav'
import { PhoneViewBar, ShellTopNav } from './ShellTopNav'
import { rememberViewportWidth } from '#/lib/viewport'

/** The settings dialog is its own chunk (#578 PR 6): it opens on a click,
 * so its panels, palettes and forms stay out of the entry every page loads. */
const SettingsDialog = lazy(() =>
  import('./SettingsDialog').then((m) => ({ default: m.SettingsDialog })),
)

// Pages without a sidebar entry stay reachable from the palette.
const UNLISTED = [
  { id: '/search', label: 'Search everything' },
  { id: '/settings', label: 'Settings' },
  { id: '/dead-letters', label: 'Ingest dead letters' },
  { id: '/problem-reports', label: 'Problem reports' },
]

const pagesFor = (isAdmin: boolean): PaletteItem[] => [
  ...navSectionsFor(isAdmin).flatMap((section) =>
    section.items.map((item) => ({
      id: item.to,
      label: item.label,
      auxiliaryData: { group: section.label, href: item.to },
    })),
  ),
  ...UNLISTED.map((page) => ({
    ...page,
    auxiliaryData: { group: 'More', href: page.id },
  })),
]

/** Whether a key press belongs to a field the operator is typing in. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
    target.closest('[role="combobox"],[role="textbox"]') !== null
  )
}

/** The single application shell: one topbar, one sidebar, one content
 * region, and the global command palette. */
type ShellProps = {
  user: SessionUser
  config: ShellConfig
  /** Whether the first render is the narrow (drawer) layout: what the
   * server knew of this browser's width, so it renders the same. */
  narrow?: boolean
  /** The open settings pane, if the settings modal is showing. */
  settingsPane?: PaneId
  onSettingsPane: (pane: PaneId | undefined) => void
}

export function ShellAppShell({
  user,
  config,
  narrow = false,
  settingsPane,
  onSettingsPane,
}: ShellProps) {
  const navigate = useNavigate()
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)
  const isAdmin = user.roles.includes('admin')
  const searchSource = useMemo(
    () =>
      paletteSource(
        isAdmin
          ? [
              ...pagesFor(true),
              {
                id: '/admin',
                label: 'Administration',
                auxiliaryData: { group: 'More', href: '/admin' },
              },
            ]
          : pagesFor(false),
        isAdmin,
      ),
    [isAdmin],
  )
  const location = useLocation({
    select: (l) => ({ pathname: l.pathname, searchStr: l.searchStr }),
  })

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsPaletteOpen(true)
      } else if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTyping(e.target)
      ) {
        e.preventDefault()
        setIsPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => rememberViewportWidth(), [])
  useEffect(
    () => recordRecentFromLocation(location.pathname, location.searchStr),
    [location.pathname, location.searchStr],
  )
  usePredictivePrefetch()

  const prefs = usePreferences()
  // Toasts only ever show in the browser, so the width is known by then.
  const phone = useMediaQuery('(max-width: 639px)')
  // Times are formatted from module state, so a change to how they read mounts
  // the page again; not a page that holds a session, until it is left.
  const holdsSession = useMatches({
    select: (matches) => matches.some((m) => m.staticData.holdsSession),
  })
  const timeFormat = prefs
    ? `${prefs.timezone}|${prefs.clock}|${prefs.timestamps}`
    : undefined
  const [timeKey, setTimeKey] = useState(timeFormat)
  if (!holdsSession && timeKey !== timeFormat) setTimeKey(timeFormat)

  return (
    // Toasts top right, under the top bar (and a phone's views row): the
    // bottom left belongs to the account menu and the standing actions.
    <ToastViewport
      position="topEnd"
      inset={{ top: phone ? 116 : 64, end: 16 }}
      maxVisible={4}
    >
      <AppShell
        contentPadding={0}
        // Tablets and small laptops get the drawer too: a 260 px sidebar
        // leaves them too little (lib/viewport predicts it for the server).
        mobileNav={{ breakpoint: 'xl', defaultIsMobile: narrow }}
        topNav={
          <ShellTopNav
            config={config}
            onOpenPalette={() => setIsPaletteOpen(true)}
          />
        }
        sideNav={
          <ShellSideNav
            user={user}
            config={config}
            onOpenSettings={() => onSettingsPane('account')}
            actions={
              <ShellStandingActions
                config={config}
                problemReport={
                  <ProblemReportButton
                    enabled={config.behavior.showProblemReportButton && isAdmin}
                  />
                }
              />
            }
          />
        }
      >
        <VStack height="100%">
          <PhoneViewBar />
          <ShellBanners config={config} />
          {/* Dialogs in the shell stay open when the page mounts again. */}
          <StackItem key={timeKey} size="fill">
            {/* A page whose code is still arriving suspends here, inside the
                shell, rather than hiding the shell behind the root fallback. */}
            <Suspense fallback={<PagePending />}>
              <Outlet />
            </Suspense>
          </StackItem>
        </VStack>
      </AppShell>
      <CommandPalette
        isOpen={isPaletteOpen}
        onOpenChange={setIsPaletteOpen}
        searchSource={searchSource}
        renderItem={(item) => <PaletteRow item={item} />}
        label="Go to a page or setting, or search anything: IPs, alerts, campaigns, payloads…"
        onValueChange={(id) => {
          setIsPaletteOpen(false)
          // Pages are their own ids; an entity carries its target.
          const to = id.startsWith('/') ? id : searchSource.lastHref(id)
          if (!to) return
          // Settings opens as a modal over the current page.
          if (to === '/settings') onSettingsPane('account')
          else if (to.startsWith('settings:'))
            onSettingsPane(to.slice('settings:'.length) as PaneId)
          else void navigate({ to })
        }}
      />
      <LiveToasts />
      <EventNotifications
        key={JSON.stringify([user.email, user.name, user.roles])}
      />
      {settingsPane && (
        <Suspense fallback={null}>
          <SettingsDialog
            pane={settingsPane}
            onPane={onSettingsPane}
            onClose={() => onSettingsPane(undefined)}
          />
        </Suspense>
      )}
    </ToastViewport>
  )
}
