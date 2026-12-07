// Asks the dashboard whether it still knows a Playwright storage state's
// session (dash#565). The cookie's expiry alone is not enough: the session
// store keeps sessions in memory, so recreating it (APIARY#3890) ends every
// session while each cookie still says it is valid for hours.
//
// The probe is one authenticated read with no backend call: GET
// /api/chart/<a name no chart has>. The route checks the session first
// (serveDownload: no session is 401) and only then the chart allowlist, so a
// known session answers 404 "unknown chart". Cookie values are sent to the
// dashboard and nowhere else; nothing here logs or returns them.
export const PROBE_PATH = '/api/chart/session-probe'

export type ProbeResult =
  | { state: 'valid' }
  | { state: 'gone'; reason: string }
  | { state: 'unknown'; reason: string }

export type StateCookie = {
  name?: string
  value?: string
  domain?: string
  path?: string
  expires?: number
}

/** The Cookie header a browser would send to `url` from this state. */
export function cookieHeader(
  cookies: StateCookie[],
  url: URL,
  nowSeconds = Date.now() / 1000,
): string {
  const host = url.hostname.toLowerCase()
  return cookies
    .filter((c) => {
      if (!c.name || typeof c.value !== 'string') return false
      if (
        typeof c.expires === 'number' &&
        c.expires > 0 &&
        c.expires <= nowSeconds
      )
        return false
      const domain = (c.domain ?? '').toLowerCase().replace(/^\./, '')
      if (domain && host !== domain && !host.endsWith(`.${domain}`))
        return false
      const path = c.path || '/'
      return (
        url.pathname === path ||
        url.pathname.startsWith(path.endsWith('/') ? path : `${path}/`)
      )
    })
    .map((c) => `${c.name}=${c.value}`)
    .join('; ')
}

/** Classify the dashboard's answer to the probe. */
export function classify(status: number, location: string | null): ProbeResult {
  if (status === 404) return { state: 'valid' }
  if (status === 401 || status === 403)
    return {
      state: 'gone',
      reason: `the dashboard answered ${status} (no session)`,
    }
  if (
    status >= 300 &&
    status < 400 &&
    location &&
    new URL(location, 'http://x').pathname.startsWith('/auth')
  )
    return {
      state: 'gone',
      reason: `the dashboard redirected to sign-in (${status})`,
    }
  return { state: 'unknown', reason: `the probe answered HTTP ${status}` }
}

/** Probe one storage state's cookies (stateCookies() in session-expiry.ts
 * reads them) against the dashboard at `base`. */
export async function probeSession(
  base: string,
  cookies: StateCookie[],
  {
    timeoutMs = 10_000,
    fetcher = fetch,
  }: { timeoutMs?: number; fetcher?: typeof fetch } = {},
): Promise<ProbeResult> {
  const url = new URL(PROBE_PATH, `${base.replace(/\/+$/, '')}/`)
  const cookie = cookieHeader(cookies, url)
  if (!cookie)
    return {
      state: 'gone',
      reason: 'the state holds no cookie for the dashboard',
    }
  try {
    const res = await fetcher(url, {
      headers: { cookie, accept: 'text/plain' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    })
    await res.body?.cancel().catch(() => {})
    return classify(res.status, res.headers.get('location'))
  } catch (error) {
    const name = error instanceof Error ? error.name : 'error'
    return { state: 'unknown', reason: `the probe did not complete (${name})` }
  }
}
