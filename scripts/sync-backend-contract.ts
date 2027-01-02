// Refreshes the pinned backend contract (#244):
//   bun scripts/sync-backend-contract.ts [ref]      (ref: branch, tag or sha; default main)
//
// Fetches backend-service's committed openapi.json from Xore-Inc/apiary-backend at
// `ref` with the gh CLI and writes it to contracts/backend/openapi.json
// beside contracts/backend/SOURCE.json, which records the exact commit, and
// the answers recorded at that commit to contracts/backend/recorded/
// (recorded-answers.ts).
// After a refresh run `bunx tsc --noEmit` and `bun run test`:
// src/data/contract.test.ts and src/data/recorded.test.ts show what the
// hand-written contracts or SUPPORTED_API_VERSIONS must follow.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPO,
  fetchAnswers,
  fetchFile,
  gh,
  pinAnswers,
} from './recorded-answers'

const PATH = 'backend-service/openapi.json'
const VECTORS = 'backend-service/src/dns-name-vectors.json'
const dir = join(import.meta.dirname, '..', 'contracts', 'backend')

const ref = process.argv[2] ?? 'main'
const sha = gh(`repos/${REPO}/commits/${ref}`, '--jq', '.sha').trim()
const fetched = (path: string) => fetchFile(sha, path)
const document = fetched(PATH)
const version = JSON.parse(document).info?.['x-api-version']
if (typeof version !== 'number')
  throw new Error(
    `${REPO}@${sha} publishes no info.x-api-version; refusing to pin it`,
  )

const recorded = fetchAnswers(sha)
writeFileSync(join(dir, 'openapi.json'), document)
pinAnswers(recorded)
// The cases of one reading of a DNS name, shared with the backend's exports
// and lookup (APIARY#4735).
writeFileSync(join(dir, 'dns-name-vectors.json'), fetched(VECTORS))
writeFileSync(
  join(dir, 'SOURCE.json'),
  `${JSON.stringify({ repo: REPO, path: PATH, ref, sha, apiVersion: version }, null, 2)}\n`,
)
console.log(`pinned ${REPO}@${sha.slice(0, 10)} (api_version ${version})`)
