import type { RedisLike } from './session'
import type { LimitStore } from './loginLimits'

/** A Redis for tests: the commands the sign-in code uses, TTLs ignored
 * (expiry is tested by the callers' own clocks). */
export function fakeRedis(): RedisLike & LimitStore & { keys: Map<string, string> } {
  const keys = new Map<string, string>()
  const counters = new Map<string, number>()
  const sets = new Map<string, Map<string, number>>()
  const zset = (key: string) => {
    let set = sets.get(key)
    if (!set) sets.set(key, (set = new Map()))
    return set
  }
  return {
    keys,
    set: async (key: string, value: string) => (keys.set(key, value), 'OK' as const),
    get: async (key: string) => keys.get(key) ?? null,
    getdel: (async (key: string) => {
      const value = keys.get(key) ?? null
      keys.delete(key)
      return value
    }),
    del: (async (key: string) => Number(keys.delete(key))) as never,
    incr: async (key: string) => {
      const next = (counters.get(key) ?? 0) + 1
      counters.set(key, next)
      return next
    },
    expire: async () => 1,
    zadd: async (key: string, score: number, member: string) => (zset(key).set(member, score), 1),
    zrem: async (key: string, member: string) => Number(zset(key).delete(member)),
    zcard: async (key: string) => zset(key).size,
    zremrangebyscore: async (key: string, min: number, max: number) => {
      const set = zset(key)
      let removed = 0
      for (const [member, score] of set) if (score >= min && score <= max) (set.delete(member), removed++)
      return removed
    },
  }
}
