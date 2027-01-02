import { availableParallelism } from 'node:os'
import { defineConfig } from 'vitest/config'

// Vitest's own default is one test process per hardware thread but one. The
// component tests are CPU work from start to end, so on a large machine that
// is two of them per core: each test takes far longer for it, and the slower
// ones then run into their time limit (#1001). Half the threads keeps them
// clear of it, though the whole run can take longer. Small machines, as in CI,
// keep the default.
const threads = availableParallelism()
const maxWorkers = Math.max(
  1,
  Math.min(threads - 1, Math.max(3, Math.floor(threads / 2))),
)

// Unit tests run in plain Node with only the #/ path alias; the app's
// vite.config.ts pulls in the TanStack Start plugin, which tests don't need.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    maxWorkers,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'e2e/live/**/*.test.ts'],
    environment: 'node',
    // Component tests opt into a DOM per file with a
    // `// @vitest-environment jsdom` pragma.
    setupFiles: ['src/test/setup.ts'],
    // A local instance: no Keycloak (OIDC_ISSUER_URL unset), so in-memory
    // sessions, never a Redis the machine happens to run.
    // The shared read cache (api.ts) is off by default here so each test's
    // stubbed answer is the one read; api.readCache.test.ts turns it on.
    env: {
      APIARY_ALLOW_UNAUTH_DEV: '1',
      OIDC_SESSION_REDIS_URL: '',
      BACKEND_READ_CACHE_TTL_MS: '0',
    },
  },
})
