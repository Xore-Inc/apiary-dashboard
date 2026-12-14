import type { RedisLike } from './session'
import type { LimitStore } from './loginLimits'

/** A Redis for tests: the commands the sign-in and session code use. TTLs are recorded,
 * never counted down (expiry is tested by the callers' own clocks); `expires`
 * lists every EXPIRE call so a test can see which starts set one. */
export function fakeRedis(): RedisLike &
  LimitStore & { keys: Map<string, string>; expires: Array<[string, number]> } {
  const keys = new Map<string, string>()
  const ttls = new Map<string, number>()
  const expires: Array<[string, number]> = []
  const counters = new Map<string, number>()
  const sets = new Map<string, Map<string, number>>()
  const zset = (key: string) => {
    let set = sets.get(key)
    if (!set) sets.set(key, (set = new Map()))
    return set
  }
  return {
    keys,
    expires,
    // NX (only if absent) and XX (only if present) as Redis has them; the
    // expiry arguments are accepted and not counted down.
    set: (async (key: string, value: string, ...flags: unknown[]) => {
      if (flags.includes('NX') && keys.has(key)) return null
      if (flags.includes('XX') && !keys.has(key)) return null
      keys.set(key, value)
      return 'OK'
    }) as never,
    get: async (key: string) => keys.get(key) ?? null,
    getdel: async (key: string) => {
      const value = keys.get(key) ?? null
      keys.delete(key)
      return value
    },
    del: (async (key: string) => Number(keys.delete(key))) as never,
    incr: async (key: string) => {
      const next = (counters.get(key) ?? 0) + 1
      counters.set(key, next)
      return next
    },
    expire: async (key: string, seconds: number) => (
      ttls.set(key, seconds),
      expires.push([key, seconds]),
      1
    ),
    ttl: async (key: string) =>
      ttls.get(key) ?? (keys.has(key) || counters.has(key) ? -1 : -2),
    zadd: async (key: string, score: number, member: string) => (
      zset(key).set(member, score),
      1
    ),
    zrem: async (key: string, member: string) =>
      Number(zset(key).delete(member)),
    zcard: async (key: string) => zset(key).size,
    zremrangebyscore: async (key: string, min: number, max: number) => {
      const set = zset(key)
      let removed = 0
      for (const [member, score] of set)
        if (score >= min && score <= max) (set.delete(member), removed++)
      return removed
    },
  }
}
