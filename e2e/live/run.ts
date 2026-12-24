// Runs every live check against BETA_URL, one after another, each with its
// own SHOTS_DIR/<check> folder, and exits non-zero when any check fails or
// could not run. A session the dashboard does not accept stops the run.
//
//   BETA_URL=… BETA_STORAGE_STATE=… SHOTS_DIR=… bun e2e/live/run.ts
//   ONLY=authorization,crawl bun e2e/live/run.ts      a subset
//   WEBKIT_IMAGE=mcr.microsoft.com/playwright:v<playwright-core version>-noble
//     runs webkit-first-load.ts in that image when the host has no WebKit
//     (Docker; the image's WebKit, the repository and the session mounted).
//
// Before the checks, the runner finds the samples they run on in the live data
// (samples.ts: an ELF, a PE, a cheap canary, analysed samples, the oldest
// payload…) and hands each check every one the environment does not set, so no
// check skips for want of a hash. SAMPLES_RESOLVE=0 turns that off.
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { isoSeconds, sessionExpiry, stateCookies } from './session-expiry.ts'
import { probeSession } from './session-probe.ts'

/** In order: the crawl writes the samples the skeleton check reads. */
const CHECKS = [
  'authorization',
  'viewer-readonly',
  'standard',
  'webkit-first-load',
  'crawl',
  'skeletons',
  'features',
  'a11y',
  'responsive',
  'perf',
  'benchmark',
  'identity-indicators',
  'layout',
  'contextmenu',
  'd3',
  'event-page',
  'event-evidence',
  'investigations',
  'session-return',
  'http-privacy',
  'early-clicks',
  'retry-after',
  'profile-editor',
  'typed-text',
  'records',
  'trail',
  'all-fields',
  'workbench',
  'results',
  'time-range',
  'time-range-all',
  'downloads',
  'results-tabs',
  'gpu-queue',
  'analysis-paths',
  'run-report',
  'run-again',
  'ghidra-page',
  'payload-static',
  'revdeck-chat',
  'run-editor',
  'charts-layout',
  'run-dialog',
  'palette',
  'payload-filters',
  'viewer-search',
  'ranges',
  'attack-vectors',
  'admin-runs',
  'run-options',
  'run-dialog-redesign',
  'share-link',
  'viewer-credentials',
  'live-view',
  'dialog-options',
  'correlation',
  'workspace',
  'feeds',
  'linux-desktop',
  'behaviour-tags',
  'report-llm',
  'sandbox-ids',
  'report-title',
  'linux-guests',
] as const
const only = process.env.ONLY?.split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const unknown =
  only?.filter((name) => !(CHECKS as readonly string[]).includes(name)) ?? []
if (unknown.length) {
  console.log(
    `unknown check(s): ${unknown.join(', ')}; known: ${CHECKS.join(', ')}`,
  )
  process.exit(2)
}
for (const name of ['BETA_URL', 'BETA_STORAGE_STATE']) {
  if (!process.env[name]?.trim()) {
    console.log(`${name} is unset (see e2e/live/README.md)`)
    process.exit(2)
  }
}
// Pre-flight: a session that has ended, or ends within SESSION_MARGIN_MIN
// minutes (default 30), would stop a check half-way. Say so now and stop. This
// never signs in: the checks are run by agents and an agent never submits the
// test accounts' credentials to the identity provider. The systemd user timer
// that does (scripts/live-session/, APIARY#4079) is enabled by the account's
// owner. SESSION_PREFLIGHT=0 turns the check off (a state of another kind).
if (process.env.SESSION_PREFLIGHT !== '0') {
  const margin = Number(process.env.SESSION_MARGIN_MIN ?? '30') * 60
  const stale: string[] = []
  for (const name of ['BETA_STORAGE_STATE', 'BETA_ADMIN_STORAGE_STATE']) {
    const path = process.env[name]?.trim()
    if (!path || !existsSync(path)) continue
    const ends = await sessionExpiry(path)
    if (ends === null) stale.push(`${name} holds no dashboard session`)
    else if (ends - Date.now() / 1000 < margin)
      stale.push(
        `${name} ${ends * 1000 < Date.now() ? 'ended' : 'ends'} ${isoSeconds(ends)}`,
      )
    else {
      // dash#565: the cookie can outlive the session (memory-only store
      // recreated). One authenticated read tells; an inconclusive probe is
      // reported but does not stop the run.
      const probe = await probeSession(
        process.env.BETA_URL!.trim(),
        await stateCookies(path),
      )
      if (probe.state === 'gone')
        stale.push(
          `${name}: session no longer valid on the dashboard (${probe.reason})`,
        )
      else if (probe.state === 'unknown')
        console.log(
          `session pre-flight: ${name} server probe inconclusive (${probe.reason}); going on by the cookie`,
        )
    }
  }
  if (stale.length) {
    console.log(`session pre-flight failed: ${stale.join('; ')}`)
    console.log(
      'refresh runs on the apiary-live-session-refresh timer (systemctl --user list-timers apiary-live-session-refresh.timer); if it is off, enable it (scripts/live-session/install.sh, e2e/live/README.md). This runner never signs in itself.',
    )
    process.exit(3)
  }
}
const root =
  process.env.SHOTS_DIR?.trim() || mkdtempSync(join(tmpdir(), 'apiary-live-'))
const repo = join(import.meta.dirname, '..', '..')

/** The command that runs one check. webkit-first-load runs in the Playwright
 * image when WEBKIT_IMAGE names one: the host's WebKit needs system libraries
 * a Linux host may not package. The image gets the repository, this bun and
 * the session and output folders at their host paths, so the check reads
 * and writes what it would on the host. */
function checkCommand(name: string, shots: string): string[] {
  const script = join(import.meta.dirname, `${name}.ts`)
  const image = process.env.WEBKIT_IMAGE?.trim()
  if (name !== 'webkit-first-load' || !image) return ['bun', script]
  const dirs = [
    ...new Set([
      repo,
      dirname(process.execPath),
      dirname(process.env.BETA_STORAGE_STATE!),
    ]),
  ].filter((dir) => dir !== shots)
  const mounts = dirs.flatMap((dir) => ['-v', `${dir}:${dir}:ro`])
  mounts.push('-v', `${shots}:${shots}`)
  return [
    'docker',
    'run',
    '--rm',
    '--network',
    'host',
    '--ipc',
    'host',
    ...mounts,
    '-e',
    `BETA_URL=${process.env.BETA_URL}`,
    '-e',
    `BETA_STORAGE_STATE=${process.env.BETA_STORAGE_STATE}`,
    '-e',
    `SHOTS_DIR=${shots}`,
    '-w',
    repo,
    image,
    process.execPath,
    script,
  ]
}
/** Checks that read a sample from the environment (samples.ts names them). */
const NEEDS_SAMPLES = new Set([
  'features',
  'workbench',
  'time-range-all',
  'analysis-paths',
  'run-report',
  'run-again',
  'run-dialog',
  'run-options',
  'run-dialog-redesign',
  'live-view',
  'dialog-options',
  'records',
])
const samples: Record<string, string> = {}
if (
  process.env.SAMPLES_RESOLVE !== '0' &&
  CHECKS.some(
    (name) => NEEDS_SAMPLES.has(name) && (!only || only.includes(name)),
  )
) {
  console.log('\n==> samples')
  const { adminSignedIn, adminStatePath, launch, signedIn } =
    await import('./lib')
  const { resolveSamples } = await import('./samples')
  const browser = await launch()
  try {
    const context = adminStatePath
      ? await adminSignedIn(browser)
      : await signedIn(browser)
    Object.assign(
      samples,
      await resolveSamples(await context.newPage(), process.env, (line) =>
        console.log(`     ${line}`),
      ),
    )
  } catch (error) {
    // The checks still run: each one says what it lacks.
    console.log(
      `     could not resolve the samples: ${String(error).slice(0, 300)}`,
    )
  } finally {
    await browser.close()
  }
}

const OUTCOME: Record<number, string> = {
  0: 'PASS',
  1: 'FAIL',
  2: 'SKIPPED',
  3: 'SESSION',
}
const results: Array<{ name: string; code: number; seconds: number }> = []
let authorizationFailed = false

for (const name of CHECKS) {
  if (only && !only.includes(name)) continue
  if (
    name === 'viewer-readonly' &&
    (authorizationFailed || (only && !only.includes('authorization')))
  ) {
    console.log(
      `\n==> ${name}\nSKIP authorization.ts did not pass in this run, so no write is sent`,
    )
    results.push({ name, code: 2, seconds: 0 })
    continue
  }
  const shots = join(root, name)
  mkdirSync(shots, { recursive: true })
  console.log(`\n==> ${name}`)
  const started = Date.now()
  const env = {
    ...samples,
    ...process.env,
    SHOTS_DIR: shots,
    ...(name === 'skeletons' && !process.env.SAMPLES
      ? { SAMPLES: join(root, 'crawl', 'samples.json') }
      : {}),
  }
  const child = Bun.spawn(checkCommand(name, shots), {
    env,
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const code = await child.exited
  results.push({
    name,
    code,
    seconds: Math.round((Date.now() - started) / 1000),
  })
  // viewer-readonly sends writes that change data if the guard is broken:
  // never without authorization.ts having proven every refusal first.
  if (name === 'authorization' && code !== 0) authorizationFailed = true
  if (code === 3) {
    console.log(
      '\nthe session was not accepted: refresh BETA_STORAGE_STATE and run again',
    )
    break
  }
}

console.log('\nsummary')
for (const r of results)
  console.log(
    `  ${(OUTCOME[r.code] ?? `EXIT ${r.code}`).padEnd(8)} ${r.name.padEnd(16)} ${r.seconds} s`,
  )
const ok =
  results.length > 0 &&
  results.every((r) => r.code === 0) &&
  (!only || results.length === only.length)
console.log(ok ? 'ALL PASS' : 'NOT ALL PASSED')
process.exit(ok ? 0 : 1)
