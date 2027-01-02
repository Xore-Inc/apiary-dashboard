//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'
import oxlint from 'eslint-plugin-oxlint'

// oxlint runs first (`bun run lint`) and owns every rule it implements, with
// the same options. The last entry below switches those rules off here, so
// ESLint only runs the rules oxlint lacks: see docs/LINTING.md for the
// rule-by-rule mapping. Drop ESLint once oxlint covers the rest.
export default [
  ...tanstackConfig,
  {
    rules: {
      'import/no-cycle': 'off',
      'import/order': 'off',
      'sort-imports': 'off',
      '@typescript-eslint/array-type': 'off',
      '@typescript-eslint/require-await': 'off',
      'pnpm/json-enforce-catalog': 'off',
    },
  },
  {
    // Calls to the backend go through backendFetch (src/server/backendTls.ts),
    // which refuses redirects.
    files: ['src/**/*.{ts,tsx}', 'server.ts'],
    ignores: ['src/server/backendTls.ts', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/backendTls'],
              importNames: ['backendFetchTls'],
              message: 'Call the backend with backendFetch.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/data/api.ts', 'src/server/backendContract.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.name=/^(fetch|fetchImpl)$/]',
          message: 'Call the backend with backendFetch.',
        },
      ],
    },
  },
  {
    ignores: [
      'eslint.config.js',
      // TanStack generates this file with its own blanket eslint-disable.
      'src/routeTree.gen.ts',
      'src/themes/apiary/*/*.js',
      'src/themes/apiary/*/*.d.ts',
      '.tanstack/**',
      // Per-agent checkouts are full copies of this tree. Linting them at the
      // repo root runs the same files many times and OOMs the 4 GB heap
      // (20k+ duplicate TS files once six worktrees exist). Each worktree
      // lints itself against this same config when CI runs there.
      '.claude/**',
      '.grit/**',
    ],
  },
  ...oxlint.buildFromOxlintConfigFile('./.oxlintrc.json'),
]
