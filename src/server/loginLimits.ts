// Limits on sign-in starts (#353): an unauthenticated GET /auth/login writes
// a pending sign-in to the shared store, so without a limit anyone can fill
// it. Two bounds, both in Redis so every instance counts together:
// - a fixed-window count of starts per client address, and
// - a cap on the pending sign-ins that are still live, kept as a sorted set
//   scored by expiry (expired entries are pruned on every reservation).
// The count is checked and then written, so a burst arriving at the same
// instant can overshoot the cap by the number of concurrent requests. That
// is accepted: the cap bounds growth, it is not an exact quota. Server-only.
//
// The per-address window is fixed (dash#458): it starts with the first start
// and ends RATE_WINDOW_SECONDS later, whatever happens in between, so a client
// retrying into a 429 cannot keep its own block (and its household's) alive.
// Addresses in OIDC_LOGIN_RATE_EXEMPT are not counted at all.
import { createHash } from 'node:crypto'
import { BlockList, isIP } from 'node:net'

/** The commands the limits need; ioredis provides all of them. */
export interface LimitStore {
  incr: (key: string) => Promise<number>
  expire: (key: string, seconds: number) => Promise<unknown>
  zadd: (key: string, score: number, member: string) => Promise<unknown>
  zrem: (key: string, member: string) => Promise<unknown>
  zcard: (key: string) => Promise<number>
  zremrangebyscore: (key: string, min: number, max: number) => Promise<unknown>
  ttl: (key: string) => Promise<number>
}

export const PENDING_INDEX = 'bff:oidc:pending-index'
export const RATE_PREFIX = 'bff:oidc:rate:'
export const RATE_WINDOW_SECONDS = 600
export const PENDING_RETRY_SECONDS = 60

export type LoginLimits = {
  perIp: number
  pendingMax: number
  exempt: BlockList | null
}

type Env = Record<string, string | undefined>

/** Cloudflare's published edge ranges (https://www.cloudflare.com/ips/). A
 * request whose last X-Forwarded-For hop is one of these came through
 * Cloudflare, so its CF-Connecting-IP is Cloudflare's word for the client. */
export const CLOUDFLARE_EDGES: readonly string[] = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
]

/** Addresses and CIDRs, comma or space separated, as one list; entries that do
 * not parse are skipped. Null when nothing usable is listed. */
export function addressList(
  raw: string | readonly string[] | undefined,
): BlockList | null {
  const entries = typeof raw === 'string' ? raw.split(/[\s,]+/) : (raw ?? [])
  const list = new BlockList()
  let added = 0
  for (const entry of entries) {
    const trimmed = entry.trim()
    const slash = trimmed.indexOf('/')
    const address = slash < 0 ? trimmed : trimmed.slice(0, slash)
    const prefix = slash < 0 ? undefined : trimmed.slice(slash + 1)
    const family = isIP(address)
    if (!family) continue
    const type = family === 6 ? 'ipv6' : 'ipv4'
    const bits =
      prefix === undefined ? (family === 6 ? 128 : 32) : Number(prefix)
    if (!Number.isInteger(bits) || bits < 0 || bits > (family === 6 ? 128 : 32))
      continue
    list.addSubnet(address, bits, type)
    added++
  }
  return added ? list : null
}

/** Whether `address` is on `list`. */
export function listed(list: BlockList | null, address: string): boolean {
  const family = isIP(address)
  return (
    list !== null &&
    family !== 0 &&
    list.check(address, family === 6 ? 'ipv6' : 'ipv4')
  )
}

let edgeCache: { raw: string | undefined; list: BlockList | null } | null = null
/** The proxies whose CF-Connecting-IP is believed: TRUSTED_EDGE_CIDRS when set,
 * else Cloudflare's ranges. */
function trustedEdges(env: Env): BlockList | null {
  const raw = env.TRUSTED_EDGE_CIDRS?.trim() || undefined
  if (!edgeCache || edgeCache.raw !== raw)
    edgeCache = { raw, list: addressList(raw ?? CLOUDFLARE_EDGES) }
  return edgeCache.list
}

const positive = (raw: string | undefined, fallback: number) => {
  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : fallback
}

/** Starts per address per window, and live pending sign-ins overall. */
export const loginLimits = (env: Env = process.env): LoginLimits => ({
  perIp: positive(env.OIDC_LOGIN_RATE_PER_IP, 30),
  pendingMax: positive(env.OIDC_PENDING_MAX, 2000),
  exempt: addressList(env.OIDC_LOGIN_RATE_EXEMPT),
})

export type Reservation =
  | { ok: true }
  | { ok: false; reason: 'rate' | 'pending-full'; retryAfter: number }

/** The address a sign-in start (and a stream or download slot) counts against.
 *
 * The proxy in front (Traefik) appends the peer it saw to X-Forwarded-For, so
 * the last entry is the hop that reached it. When that hop is a Cloudflare
 * edge, CF-Connecting-IP is Cloudflare's word for the client and is used.
 * Otherwise the request did not come through Cloudflare (the origin was
 * reached directly), so a CF-Connecting-IP on it is the client's own claim and
 * is ignored: believing it would let anyone pick the address they are counted
 * as, and so lock another household out (dash#458). The last X-Forwarded-For
 * entry is used instead. Without either header every such request shares one
 * bucket: a missing proxy makes the limit stricter, never looser. */
export function clientIp(request: Request, env: Env = process.env): string {
  const last = request.headers.get('x-forwarded-for')?.split(',').pop()?.trim()
  const connecting = request.headers.get('cf-connecting-ip')?.trim()
  if (connecting && last && listed(trustedEdges(env), last))
    return connecting.slice(0, 64)
  return last ? last.slice(0, 64) : 'unknown'
}

/** A log-safe name for an address: the first 12 hex digits of its SHA-256. */
export const clientKey = (ip: string): string =>
  createHash('sha256').update(ip).digest('hex').slice(0, 12)

/** Counts one start from `ip` and reserves a pending slot for `state`. */
export async function reservePending(
  store: LimitStore,
  ip: string,
  state: string,
  ttlSeconds: number,
  limits: LoginLimits,
  now: number = Date.now(),
): Promise<Reservation> {
  if (!listed(limits.exempt, ip)) {
    const rateKey = RATE_PREFIX + ip
    const hits = await store.incr(rateKey)
    // A fixed window, set by the first start only (dash#458): retries into a
    // 429 do not extend it, so the block ends RATE_WINDOW_SECONDS after it began.
    if (hits === 1) await store.expire(rateKey, RATE_WINDOW_SECONDS)
    if (hits > limits.perIp) {
      const left = await store.ttl(rateKey)
      // -1: the key has no expiry (the first start's expire was lost); give it one.
      if (left < 0) await store.expire(rateKey, RATE_WINDOW_SECONDS)
      return {
        ok: false,
        reason: 'rate',
        retryAfter: left > 0 ? left : RATE_WINDOW_SECONDS,
      }
    }
  }
  await store.zremrangebyscore(PENDING_INDEX, 0, now)
  if ((await store.zcard(PENDING_INDEX)) >= limits.pendingMax)
    return {
      ok: false,
      reason: 'pending-full',
      retryAfter: PENDING_RETRY_SECONDS,
    }
  await store.zadd(PENDING_INDEX, now + ttlSeconds * 1000, state)
  return { ok: true }
}

/** Frees the slot once the pending sign-in is spent (completed or refused). */
export const releasePending = (store: LimitStore, state: string) =>
  store.zrem(PENDING_INDEX, state)
