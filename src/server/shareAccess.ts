// The BFF's part of share-link access codes (APIARY #4102, 2026-12-01): what a
// link's access log records about a visitor, and the per-address limit on code
// attempts (the backend locks a link after five wrong codes; this stops one
// address from walking many links). Server-only.
import { isIP } from 'node:net'
import { ipv6Groups } from '#/lib/network'
import type { LimitStore } from './loginLimits'

export const CODE_RATE_PREFIX = 'bff:share:code:'
export const CODE_RATE_WINDOW_SECONDS = 600
/** Code attempts one address may make across all links per window. */
export const CODE_ATTEMPTS_PER_IP = 20

/** The visitor's network for a link's access log: IPv4 as its /24, IPv6 as
 * its /48, never the address itself. An unkeyed hash of an IPv4 address can be
 * reversed by trying all of them, so it would only look private; the network
 * tells the run's owner whose access it was without naming the host. */
export function clientNetwork(ip: string): string {
  const family = isIP(ip)
  if (family === 4) return `${ip.split('.').slice(0, 3).join('.')}.0/24`
  if (family === 6) {
    const words = ipv6Groups(ip)
    return words
      ? `${words
          .slice(0, 3)
          .map((w) => w.toString(16))
          .join(':')}::/48`
      : 'unknown'
  }
  return 'unknown'
}

/** Counts one code attempt from `ip` in a fixed window; false once over the limit. */
export async function reserveCodeAttempt(
  store: Pick<LimitStore, 'incr' | 'expire'>,
  ip: string,
  limit = CODE_ATTEMPTS_PER_IP,
): Promise<boolean> {
  const key = CODE_RATE_PREFIX + ip
  const hits = await store.incr(key)
  if (hits === 1) await store.expire(key, CODE_RATE_WINDOW_SECONDS)
  return hits <= limit
}
