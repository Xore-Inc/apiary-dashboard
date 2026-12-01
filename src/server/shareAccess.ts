// The BFF's part of share-link access codes (APIARY #4102, 2026-12-01): what a
// link's access log records about a visitor, and the per-address limit on code
// attempts (the backend locks a link after five wrong codes; this stops one
// address from walking many links). Server-only.
import { isIP } from 'node:net'
import type { LimitStore } from './loginLimits'

export const CODE_RATE_PREFIX = 'bff:share:code:'
export const CODE_RATE_WINDOW_SECONDS = 600
/** Code attempts one address may make across all links per window. */
export const CODE_ATTEMPTS_PER_IP = 20

/** IPv6 address as eight 16-bit groups, or null when it does not parse. */
function groups6(address: string): number[] | null {
  const halves = address.split('::')
  if (halves.length > 2) return null
  const gap = halves.length === 2
  const part = (text: string) => (text ? text.split(':') : [])
  const left = part(halves[0])
  const right = gap ? part(halves[1]) : []
  const last = (right.length ? right : left).at(-1) ?? ''
  // An embedded IPv4 tail takes two groups.
  const v4 = isIP(last) === 4 ? last.split('.').map(Number) : null
  const words = (list: string[]) => list.map((w) => parseInt(w, 16))
  const leftWords = words(v4 && !right.length ? left.slice(0, -1) : left)
  const rightWords = words(v4 && right.length ? right.slice(0, -1) : right)
  const tailWords = v4 ? [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]] : []
  const fill = 8 - leftWords.length - rightWords.length - tailWords.length
  if (fill < 0 || (!gap && fill !== 0)) return null
  const all = [...leftWords, ...Array<number>(gap ? fill : 0).fill(0), ...rightWords, ...tailWords]
  return all.length === 8 && all.every((w) => Number.isInteger(w) && w >= 0 && w <= 0xffff) ? all : null
}

/** The visitor's network for a link's access log: IPv4 as its /24, IPv6 as
 * its /48, never the address itself. An unkeyed hash of an IPv4 address can be
 * reversed by trying all of them, so it would only look private; the network
 * tells the run's owner whose access it was without naming the host. */
export function clientNetwork(ip: string): string {
  const family = isIP(ip)
  if (family === 4) return `${ip.split('.').slice(0, 3).join('.')}.0/24`
  if (family === 6) {
    const words = groups6(ip)
    return words ? `${words.slice(0, 3).map((w) => w.toString(16)).join(':')}::/48` : 'unknown'
  }
  return 'unknown'
}

/** Counts one code attempt from `ip` in a fixed window; false once over the limit. */
export async function reserveCodeAttempt(store: Pick<LimitStore, 'incr' | 'expire'>, ip: string, limit = CODE_ATTEMPTS_PER_IP): Promise<boolean> {
  const key = CODE_RATE_PREFIX + ip
  const hits = await store.incr(key)
  if (hits === 1) await store.expire(key, CODE_RATE_WINDOW_SECONDS)
  return hits <= limit
}
