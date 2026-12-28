import { useEffect } from 'react'
import {
  createFileRoute,
  redirect,
  retainSearchParams,
  useLocation,
  useNavigate,
} from '@tanstack/react-router'
import { accountKey, bindAccount } from '#/lib/accountStorage'
import { DEFAULT_RANGE, isRange } from '#/lib/range'
import { usePreferences } from '#/lib/prefs'
import type { RangeId } from '#/lib/range'
import { PANE_IDS } from '#/components/settings/registry'
import type { PaneId } from '#/components/settings/registry'
import { ShellAppShell } from '#/components/ShellAppShell'
import {
  preferencesQuery,
  sessionUserQuery,
  shellConfigQuery,
} from '#/data/resources'
import { ensure } from '#/lib/query'
import { isNarrowViewport } from '#/lib/viewport'
import { isAdminPage, pageFor, sectionFor } from '#/lib/nav'
import { DEFAULT_TITLE_FORMAT, formatTitle } from '#/lib/title'
import { useSessionOnReturn } from '#/lib/sessionReturn'

export const Route = createFileRoute('/_layout')({
  // `?settings=<pane>` opens the settings modal over any page; `?range=` is
  // the app-wide time range, kept on every navigation.
  validateSearch: (
    search: Record<string, unknown>,
  ): { settings?: PaneId; range?: RangeId } => ({
    settings: PANE_IDS.includes(search.settings as PaneId)
      ? (search.settings as PaneId)
      : undefined,
    // Kept even when it is the app's default: a page whose default differs (the results, All time) must still be able to show 24 hours.
    range: isRange(search.range) ? search.range : undefined,
  }),
  search: { middlewares: [retainSearchParams(['range'])] },
  // Before any loader below runs: the session, then the landing and
  // default-range redirects.
  beforeLoad: async ({
    search,
    location,
    preload,
    context: { queryClient },
  }) => {
    // The navigation guard: no session, no page. Sign-in brings the operator
    // back here. Answered from the cache when it has the session (asked again
    // in the background after 30 s, lib/query.ts), so a navigation never
    // waits on it behind a slow page's requests.
    const [user, prefs] = await Promise.all([
      ensure(queryClient, sessionUserQuery()),
      ensure(queryClient, preferencesQuery()),
    ])
    if (!user)
      throw redirect({
        href: `/auth/login?return_to=${encodeURIComponent(location.href)}`,
      })
    // Someone else signed in (in another tab): this page holds the earlier
    // account's lists and answers, so it starts over (#706).
    if (!bindAccount(user.account)) {
      window.location.reload()
      return new Promise<never>(() => {})
    }
    // A fresh page load: every server render is one; in the browser only
    // the very first navigation (hydration of that same page) is.
    const fresh = typeof window === 'undefined' || firstClientLoad
    firstClientLoad = false
    const bare = location.searchStr === '' || location.searchStr === '?'
    // A landing page a viewer may not open sends them back here: no redirect
    // to it, or the two would go round.
    const landing =
      user.roles.includes('admin') || !isAdminPage(prefs.landing)
        ? prefs.landing
        : '/'
    if (fresh && bare && location.pathname === '/' && landing !== '/')
      // nosemgrep: AIK_ts_express_open_redirect -- landing_page is validated by the backend on write as a same-site path (preferences.rs landing_path)
      throw redirect({ href: landing })
    if (
      fresh &&
      search.range === undefined &&
      prefs.defaultWindow !== DEFAULT_RANGE &&
      isRange(prefs.defaultWindow)
    ) {
      // nosemgrep: AIK_ts_express_open_redirect -- same path, only the query changes; @tanstack/history collapses protocol-relative prefixes and defaultWindow passed isRange
      throw redirect({
        href: `${location.pathname}${bare ? '?' : `${location.searchStr}&`}range=${prefs.defaultWindow}`,
      })
    }
    // "Remember filters": a list opened without any comes back as it was left.
    if (!fresh && bare && prefs.rememberFilters) {
      const saved = rememberedSearch(location.pathname)
      // nosemgrep: AIK_ts_express_open_redirect -- same path; `saved` is this tab's own sessionStorage value, written only as ?<URLSearchParams>
      if (saved) throw redirect({ href: `${location.pathname}${saved}` })
    }
    // Every page's loader reads through `context` (lib/query.ts ensure): a
    // preload answers from the cache without revalidating it.
    return { user, preload }
  },
  loader: async ({ context }) => {
    const config = await ensure(context.queryClient, shellConfigQuery())
    return { user: context.user, config, narrow: isNarrowViewport() }
  },
  // The document title follows navigation (WCAG 2.4.2): it is what a
  // screen reader announces on arrival and what tells tabs apart.
  head: ({ matches, loaderData }) => {
    // Index routes match with a trailing slash; the nav metadata has none.
    const pathname = (matches.at(-1)?.pathname ?? '/').replace(/(.)\/$/, '$1')
    const presentation = loaderData?.config.presentation
    return {
      meta: [
        {
          title: formatTitle(
            presentation?.titleFormat ?? DEFAULT_TITLE_FORMAT,
            {
              page: pageFor(pathname),
              app: presentation?.appName || 'APIARY',
              section: sectionFor(pathname),
            },
          ),
        },
      ],
    }
  },
  component: LayoutComponent,
})

let firstClientLoad = true

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** The page holds a live session or a playback position (the live
     * workspace, #677): a changed time setting must not mount it again. It
     * reads the preferences itself. */
    holdsSession?: boolean
  }
}

const REMEMBER_KEY = (path: string) => accountKey(`apiary.filters:${path}`)

function rememberedSearch(path: string): string | null {
  try {
    return sessionStorage.getItem(REMEMBER_KEY(path))
  } catch {
    return null
  }
}

function LayoutComponent() {
  const { user, config, narrow } = Route.useLoaderData()
  // A server-rendered page hydrates without running beforeLoad again.
  bindAccount(user.account)
  // A tab that comes back checks that it is still the same session (#720).
  useSessionOnReturn(user)
  const prefs = usePreferences()
  const location = useLocation({
    select: (l) => ({ pathname: l.pathname, searchStr: l.searchStr }),
  })
  // Keep each page's last filters for "remember filters" (this tab only).
  useEffect(() => {
    if (!prefs?.rememberFilters) return
    const kept = new URLSearchParams(location.searchStr)
    for (const key of ['settings', 'range']) kept.delete(key)
    try {
      if ([...kept].length)
        sessionStorage.setItem(
          REMEMBER_KEY(location.pathname),
          `?${kept.toString()}`,
        )
      else sessionStorage.removeItem(REMEMBER_KEY(location.pathname))
    } catch {
      /* storage unavailable: nothing is remembered */
    }
  }, [prefs?.rememberFilters, location.pathname, location.searchStr])
  const { settings } = Route.useSearch()
  // Router-level navigate: '.' is the current page, so the modal opens over
  // it (the route-bound one would resolve '.' to this layout's '/').
  const navigate = useNavigate()
  const setSettings = (pane: PaneId | undefined) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, settings: pane }),
    })
  return (
    <ShellAppShell
      user={user}
      config={config}
      narrow={narrow}
      settingsPane={settings}
      onSettingsPane={setSettings}
    />
  )
}
