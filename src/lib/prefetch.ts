// Predictive prefetch: after each navigation settles, the likely next
// routes are preloaded while the browser is idle, so their data is in the
// cache by the time the click lands. The router's own preloading covers the
// links themselves: intent (hover, focus, touch). This layer adds what
// the router has no strategy for, pages one is likely to open next that no
// link on screen points at yet, through the router's own preloadRoute; so
// nothing here duplicates it (#309). A preload answers from the data cache
// when it can and never starts a slow panel (lib/query.ts), so a prediction
// of a page already cached costs no call. It can be switched off per
// browser (Settings → Navigation), with the same storage key as the
// canonical dashboard.
import { useEffect } from 'react'
import { useRouter, useRouterState } from '@tanstack/react-router'
import { whenIdle } from '#/lib/idle'

/** Where operators go next: sidebar neighbours and the investigation flow
 * (overview → events → sources; campaigns and clusters ↔ attackers). */
const PREDICTIONS: Record<string, string[]> = {
  '/': ['/events', '/ips', '/alerts'],
  '/events': ['/ips', '/campaigns', '/recordings'],
  '/ips': ['/events', '/campaigns', '/attackers'],
  '/campaigns': ['/clusters', '/attackers', '/kill-chain'],
  '/clusters': ['/attackers', '/campaigns', '/events'],
  '/attackers': ['/kill-chain', '/events', '/clusters'],
  '/kill-chain': ['/commands', '/campaigns'],
  '/commands': ['/recordings', '/events'],
  '/recordings': ['/events', '/commands'],
  '/alerts': ['/events', '/source-health'],
  '/source-health': ['/history', '/alerts'],
  '/payloads': ['/payload-workbench/results', '/events'],
}

const KEY = 'hp-prefetch'

export function prefetchEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setPrefetchEnabled(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    /* storage unavailable */
  }
}

export function usePredictivePrefetch() {
  const router = useRouter()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  useEffect(() => {
    const targets = PREDICTIONS[pathname] as string[] | undefined
    if (!targets || !prefetchEnabled()) return
    let cancelled = false
    // One prediction per idle period (dash#578): preloading a route matches
    // it and starts its loader, and three in one callback made a long task
    // of their own on the overview.
    const queue = [...targets]
    let idle = whenIdle(next)
    function next() {
      const href = queue.shift()
      if (cancelled || href === undefined) return
      router.preloadRoute({ to: href as '/' }).catch(() => {
        /* a missed prediction costs nothing */
      })
      idle = whenIdle(next)
    }
    return () => {
      cancelled = true
      idle.cancel()
    }
  }, [router, pathname])
}
