import type { StateCookie } from './session-probe.ts'

// When a Playwright storage state's dashboard session ends. Reads only the
// cookie's expiry (never a value), so it is safe to log what it returns.
/** The dashboard's session cookie (src/server/session.ts); the dev build's
 * plain-HTTP cookie is accepted so a local dashboard can be checked too. */
const SESSION_COOKIES = ['__Host-apiary_bff', 'apiary_bff_dev']

/** The session's end as epoch seconds, or null when the file holds no
 * dashboard session with an expiry (not signed in, unreadable, not a state). */
export async function sessionExpiry(path: string): Promise<number | null> {
  try {
    const state = (await Bun.file(path).json()) as {
      cookies?: Array<{ name?: string; expires?: number }>
    }
    const ends = (state.cookies ?? [])
      .filter(
        (cookie) =>
          SESSION_COOKIES.includes(cookie.name ?? '') &&
          typeof cookie.expires === 'number' &&
          cookie.expires > 0,
      )
      .map((cookie) => cookie.expires as number)
    return ends.length ? Math.max(...ends) : null
  } catch {
    return null
  }
}

export const isoSeconds = (epochSeconds: number): string =>
  new Date(epochSeconds * 1000).toISOString().replace(/\.\d+Z$/, 'Z')

/** A storage state's cookies for the server-side probe (session-probe.ts);
 * an unreadable file gives none, which the probe reports as no session. */
export async function stateCookies(path: string): Promise<StateCookie[]> {
  try {
    const state = (await Bun.file(path).json()) as {
      cookies?: StateCookie[]
    }
    return state.cookies ?? []
  } catch {
    return []
  }
}
