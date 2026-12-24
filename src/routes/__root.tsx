import { useEffect } from 'react'
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { LinkProvider } from '@astryxdesign/core/Link'
import { Theme } from '@astryxdesign/core/theme'
import { RouterLink } from '../components/RouterLink'
import { ContextMenuPolicy } from '../components/ContextMenuPolicy'
import { useAppTheme } from '#/themes/appTheme'
import { preferencesQuery } from '#/data/resources'
import { ensure } from '#/lib/query'
import type { Preferences } from '#/data/types'
import { browserTimeZone, rememberBrowserZone } from '#/lib/browserZone'
import { configureTime } from '#/lib/format'
import { refreshWhenSettled } from '#/lib/refreshWhenSettled'
import { whenIdle } from '#/lib/idle'
import { everyRouteChunk } from '#/lib/routeChunks'
import { usePreferences } from '#/lib/prefs'
import { EARLY_SCRIPTS, markHydrated } from '#/lib/earlyNavigation'
import { releaseWhenReady } from '#/lib/earlyClick'
import type { RootPreferences } from '#/lib/prefs'

import appCss from '../styles.css?url'

/** What every loader gets: the router's data cache (lib/query.ts). */
export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: 'APIARY',
      },
      // The browser's own chrome (mobile address bar, tab strip) in the page's
      // ground: the theme's paper, light and dark (themes/apiary/roles.ts;
      // roles.test.ts holds the two together).
      {
        name: 'theme-color',
        content: '#f6f5f1',
        media: '(prefers-color-scheme: light)',
      },
      {
        name: 'theme-color',
        content: '#232327',
        media: '(prefers-color-scheme: dark)',
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
      // The favicon set, rebuilt by scripts/brand-assets.sh from the mark
      // (public/brand/verbatim/apiary-mark.svg): the mark at small sizes,
      // the touch icon and the install manifest.
      { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '32x32',
        href: '/favicon-32x32.png',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '16x16',
        href: '/favicon-16x16.png',
      },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),
  // The operator's preferences shape the whole document: theme mode,
  // contrast, motion, evidence text, and how times read. They go to
  // the data cache (and so to the browser with the HTML, once); the loader's
  // own data is the browser's time zone, resolved here so the server renders
  // it too (lib/prefs.ts).
  loader: async ({ context: { queryClient } }) => {
    // On the server, every route's code is loaded before the first render
    // (lib/routeChunks.ts); later requests find it done.
    await Promise.all([
      ensure(queryClient, preferencesQuery()),
      everyRouteChunk(),
    ])
    return { browserZone: browserTimeZone() }
  },
  shellComponent: RootDocument,
})

/** Preferences as root attributes; styles.css keys the overrides on them.
 * Contrast is not among them: it picks the version of the theme. */
function rootAttributes(
  prefs: Preferences | undefined,
): Record<string, string | undefined> {
  if (!prefs) return {}
  return {
    'data-motion': prefs.motion === 'on' ? 'reduced' : undefined,
    'data-evidence': prefs.largeEvidenceText ? 'large' : undefined,
  }
}

/** How times read, from the preferences. A preference change arrives with
 * a router refresh, so every page re-renders with it. On a first visit the
 * server cannot know the browser's zone and renders UTC; once mounted the
 * zone is left in a cookie and the router refreshes once, when idle. */
function useTimePreferences(prefs: RootPreferences | undefined) {
  const router = useRouter()
  const rendered = prefs?.followsBrowser ? prefs.timezone : undefined
  useEffect(() => {
    if (!rendered || !rememberBrowserZone(rendered)) return
    // Times are formatted from module state, so refresh only once the whole
    // page has hydrated with the zone the server used.
    // Only the root's loader resolves the zone: the page's own reads stay
    // as the server and the cache have them.
    const idle = whenIdle(() =>
      refreshWhenSettled(router, {
        filter: (match) => match.routeId === '__root__',
      }),
    )
    return idle.cancel
  }, [rendered, router])
  if (!prefs) return
  configureTime({
    timeZone: prefs.timezone,
    hour12: prefs.clock === 'h12',
    relative: prefs.timestamps === 'relative',
  })
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const prefs = usePreferences()
  useTimePreferences(prefs)
  const theme = useAppTheme(prefs?.highContrast)
  // From here on the router takes every link click (lib/earlyNavigation.ts).
  useEffect(markHydrated, [])
  const router = useRouter()
  // A button clicked before this is pressed now (lib/earlyClick.ts).
  useEffect(() => releaseWhenReady(router), [router])
  // The request's CSP nonce (router.tsx); the browser hides it after load.
  const nonce = router.options.ssr?.nonce
  return (
    <html lang="en" {...rootAttributes(prefs)}>
      <head>
        <script
          nonce={nonce}
          // A link clicked before hydration navigates natively at once; a
          // button clicked before the page is ready is pressed then.
          dangerouslySetInnerHTML={{ __html: EARLY_SCRIPTS }}
        />
        <HeadContent />
      </head>
      <body>
        <Theme theme={theme} mode={prefs?.theme ?? 'system'}>
          <LinkProvider component={RouterLink}>{children}</LinkProvider>
          <ContextMenuPolicy />
        </Theme>
        <TanStackDevtools
          // The floating trigger sat over page actions (e.g. the reports
          // wizard's Next button); open the devtools with Ctrl+~ instead.
          config={{
            position: 'bottom-right',
            triggerHidden: true,
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
