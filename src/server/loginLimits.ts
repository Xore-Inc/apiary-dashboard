// Limits on sign-in starts (#353): an unauthenticated GET /auth/login writes
// a pending sign-in to the shared store, so without a limit anyone can fill
// it. Two bounds, both in Redis so every instance counts together:
// - a fixed-window count of starts per client address, and
// - a cap on the pending sign-ins that are still live, kept as a sorted set
//   scored by expiry (expired entries are pruned on every reservation).
// The count is checked and then written, so a burst arriving at the same
// instant can overshoot the cap by the number of concurrent requests. That
// is accepted: the cap bounds growth, it is not an exact quota. Server-only.

/** The commands the limits need; ioredis provides all of them. */
export interface LimitStore {
  incr: (key: string) => Promise<number>
  expire: (key: string, seconds: number) => Promise<unknown>
  zadd: (key: string, score: number, member: string) => Promise<unknown>
  zrem: (key: string, member: string) => Promise<unknown>
  zcard: (key: string) => Promise<number>
  zremrangebyscore: (key: string, min: number, max: number) => Promise<unknown>
}

export const PENDING_INDEX = 'bff:oidc:pending-index'
export const RATE_PREFIX = 'bff:oidc:rate:'
export const RATE_WINDOW_SECONDS = 600
export const PENDING_RETRY_SECONDS = 60

export type LoginLimits = { perIp: number; pendingMax: number }

const positive = (raw: string | undefined, fallback: number) => {
  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : fallback
}

/** Starts per address per window, and live pending sign-ins overall. */
export const loginLimits = (env: Record<string, string | undefined> = process.env): LoginLimits => ({
  perIp: positive(env.OIDC_LOGIN_RATE_PER_IP, 30),
  pendingMax: positive(env.OIDC_PENDING_MAX, 2000),
})

export type Reservation = { ok: true } | { ok: false; reason: 'rate' | 'pending-full'; retryAfter: number }

/** The address a sign-in start counts against. Behind Cloudflare the last
 * X-Forwarded-For entry is the Cloudflare edge that carried the request, and
 * the edge changes from one request to the next, so that is not the client.
 * Cloudflare sets CF-Connecting-IP to the client on every proxied request, and
 * rejects a client-supplied copy at its edge. Without it, the last
 * X-Forwarded-For entry (the proxy in front appends; a client can only prepend).
 * Without either header every such request shares one bucket: a missing proxy
 * makes the limit stricter, never looser. */
export function clientIp(request: Request): string {
  const connecting = request.headers.get('cf-connecting-ip')?.trim()
  if (connecting) return connecting.slice(0, 64)
  const last = request.headers.get('x-forwarded-for')?.split(',').pop()?.trim()
  return last ? last.slice(0, 64) : 'unknown'
}

/** Counts one start from `ip` and reserves a pending slot for `state`. */
export async function reservePending(store: LimitStore, ip: string, state: string, ttlSeconds: number, limits: LoginLimits, now: number = Date.now()): Promise<Reservation> {
  const rateKey = RATE_PREFIX + ip
  const hits = await store.incr(rateKey)
  // Refreshed on every start: a client still hitting the limit stays limited,
  // and a quiet one's count clears RATE_WINDOW_SECONDS after its last start.
  await store.expire(rateKey, RATE_WINDOW_SECONDS)
  if (hits > limits.perIp) return { ok: false, reason: 'rate', retryAfter: RATE_WINDOW_SECONDS }
  await store.zremrangebyscore(PENDING_INDEX, 0, now)
  if ((await store.zcard(PENDING_INDEX)) >= limits.pendingMax) return { ok: false, reason: 'pending-full', retryAfter: PENDING_RETRY_SECONDS }
  await store.zadd(PENDING_INDEX, now + ttlSeconds * 1000, state)
  return { ok: true }
}

/** Frees the slot once the pending sign-in is spent (completed or refused). */
export const releasePending = (store: LimitStore, state: string) => store.zrem(PENDING_INDEX, state)
