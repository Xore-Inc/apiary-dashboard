// Would the dashboard as it is still fit a backend that answers differently?
//   bun run contract:candidate <ref | directory>
//
// Takes the recorded answers of a backend branch, tag or sha (or of a local
// `backend-service/recorded` directory), runs the type check and the tests
// that read them with those as the current ones and the pinned ones as the
// previous ones, and puts the pin back. Nothing is committed (#810).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPO,
  fetchAnswers,
  gh,
  readAnswers,
  recordedDir,
  writeAnswers,
  writeIndex,
} from './recorded-answers'

const source = process.argv[2]
if (!source)
  throw new Error('usage: bun run contract:candidate <ref | directory>')

const candidate = existsSync(source)
  ? readAnswers(source)
  : fetchAnswers(gh(`repos/${REPO}/commits/${source}`, '--jq', '.sha').trim())
if (!candidate.size) throw new Error(`${source} has no recorded answers`)

const current = join(recordedDir, 'current')
const previous = join(recordedDir, 'previous')
const pinned = {
  current: readAnswers(current),
  previous: readAnswers(previous),
}

const passes = (...command: string[]) =>
  Bun.spawnSync(command, { stdio: ['inherit', 'inherit', 'inherit'] }).success

let ok = false
try {
  writeAnswers(previous, pinned.current)
  writeAnswers(current, candidate)
  writeIndex()
  const typed = passes('bunx', 'tsc', '--noEmit')
  const tested = passes('bun', 'run', 'test', 'recorded')
  ok = typed && tested
} finally {
  writeAnswers(current, pinned.current)
  writeAnswers(previous, pinned.previous)
  writeIndex()
}
console.log(ok ? `${source}: fits` : `${source}: does not fit, see above`)
process.exit(ok ? 0 : 1)
