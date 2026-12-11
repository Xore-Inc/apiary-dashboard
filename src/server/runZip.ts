// "Download all data (zip)" of a run report (APIARY#4146). Server-only.
//
// The zip holds the report (the run's record as the backend stores it, the
// text report and the JSON summary the page makes, the indicators), the
// local-LLM summary and the Sigma rules that passed the linter when they were
// generated, and the metadata of the files the run dropped. Captures follow the
// existing rule for run artifacts (APIARY#3976: admin only): an administrator's
// zip also carries the PCAPs, the TLS key log, the screenshots and the run's
// diagnostics; a viewer's says in its README what was left out and why.
//
// The submitted sample is live malware. It is only ever in a zip an
// administrator asked for with `prepareRunZip`, which hands out a one-time
// token and a password made for that one download: the archive is then
// encrypted with AES-256 (WinZip AE-2, readable by 7-Zip and every current
// unzip tool), the password is shown once and kept nowhere but in the token,
// and the token dies when the download starts or after ten minutes. The zip
// is built in this process's memory and streamed to the browser; nothing is
// written to disk.
import {
  ZipWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  configure,
} from '@zip.js/zip.js'
import { actorOf } from '#/server/actorAssertion'
import { generatePassword } from '#/data/shared'
import type { RunReportKind, SessionUser } from '#/data/types'

configure({ useWebWorkers: false })

const TOKEN_TTL_MS = 10 * 60_000
const MAX_TOKENS = 64
/** The most the zip may hold, uncompressed: a run's captures are a few MB; this stops a runaway build. */
const MAX_BYTES = (() => {
  const value = Number(process.env.RUN_ZIP_MAX_BYTES)
  return Number.isFinite(value) && value > 0 ? value : 256 * 1024 * 1024
})()

const SANDBOX_JOB = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const SHA256 = /^[0-9a-f]{64}$/

/** Whether a kind and run key name a run report the zip can be built for. */
export function validRun(kind: string, id: string): kind is RunReportKind {
  if (kind === 'cape') return SHA256.test(id)
  if (kind === 'sandbox') return SANDBOX_JOB.test(id) && !SHA256.test(id)
  return false
}

type Grant = {
  kind: RunReportKind
  id: string
  subject: string
  password: string
  expires: number
}
const grants = new Map<string, Grant>()

const subjectOf = (user: SessionUser): string =>
  actorOf(user)?.sub || user.email || user.name

function sweep(now: number) {
  for (const [token, grant] of grants)
    if (grant.expires <= now) grants.delete(token)
  while (grants.size > MAX_TOKENS) {
    const oldest = grants.keys().next()
    if (oldest.done) break
    grants.delete(oldest.value)
  }
}

/** A one-time token and the password its zip will be encrypted with, for an
 * administrator. The password is returned here once and never again. */
export function grantSampleZip(
  kind: RunReportKind,
  id: string,
  user: SessionUser,
  now = Date.now(),
): { token: string; password: string; expiresAt: string } {
  sweep(now)
  const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const password = generatePassword(24)
  grants.set(token, {
    kind,
    id,
    subject: subjectOf(user),
    password,
    expires: now + TOKEN_TTL_MS,
  })
  return {
    token,
    password,
    expiresAt: new Date(now + TOKEN_TTL_MS).toISOString(),
  }
}

/** The grant behind a token, used up: only for the same run and the same administrator, once, before it expires. */
export function redeemSampleZip(
  token: string,
  kind: string,
  id: string,
  user: SessionUser,
  now = Date.now(),
): Grant | null {
  sweep(now)
  const grant = grants.get(token)
  if (!grant) return null
  if (
    grant.kind !== kind ||
    grant.id !== id ||
    grant.subject !== subjectOf(user)
  )
    return null
  grants.delete(token)
  return grant
}

/** One file of the zip. */
export type ZipEntry = {
  name: string
  data: Uint8Array | string
  store?: boolean
}

/** Builds the archive; encrypted with AES-256 when a password is given. */
export async function zipEntries(
  entries: ZipEntry[],
  password?: string,
): Promise<Uint8Array> {
  const writer = new ZipWriter(
    new Uint8ArrayWriter(),
    password ? { password, encryptionStrength: 3 } : {},
  )
  for (const entry of entries) {
    const bytes =
      typeof entry.data === 'string'
        ? new TextEncoder().encode(entry.data)
        : entry.data
    await writer.add(entry.name, new Uint8ArrayReader(bytes), {
      level: entry.store ? 0 : 6,
    })
  }
  return writer.close()
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const safeName = (name: string) =>
  name
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120) || 'file'

/** What the run dropped or changed, metadata only (never the bytes): CAPE's
 * dropped files and payload dumps, the sandbox's written, changed and
 * downloaded files. */
export function droppedFiles(
  kind: RunReportKind,
  raw: Record<string, unknown>,
): unknown {
  if (kind === 'cape') {
    const report = record(raw.report)
    const strip = (rows: unknown) =>
      list(rows).map((row) =>
        Object.fromEntries(
          Object.entries(record(row)).filter(([key]) => key !== 'data'),
        ),
      )
    return {
      dropped: strip(report.dropped),
      payloads: strip(record(report.CAPE).payloads),
    }
  }
  const sandbox = record(raw.sandbox)
  return {
    files_written: list(sandbox.files_written),
    changed_files: list(sandbox.changed_files),
    downloads: list(sandbox.downloads),
  }
}

/** The Sigma rules as one file each, named after their titles. */
export function sigmaFiles(
  rules: Array<{ title: string; rule: string }>,
): ZipEntry[] {
  return rules.map((rule, i) => ({
    name: `sigma/${String(i + 1).padStart(2, '0')}-${safeName(rule.title.toLowerCase())}.yml`,
    data: rule.rule,
  }))
}

export type ZipPlan = {
  kind: RunReportKind
  id: string
  admin: boolean
  /** The password for a zip with the sample (administrators, from a redeemed grant). */
  password?: string
}

export type ZipSources = {
  /** The run's record as the backend stores it (sandbox-analysis-v1, or CAPE's full report). */
  raw: () => Promise<Record<string, unknown> | null>
  /** The page's own exports of the run: text report, JSON summary, indicators. */
  exports: (raw: Record<string, unknown>) => Promise<ZipEntry[]>
  /** The report's own title (route, image and OS, dash#548), for the README; known once `exports` has run. */
  title?: () => string
  /** The local-LLM summary and the linted Sigma rules, when generated. */
  llm: () => Promise<{
    summary: string | null
    rules: Array<{ title: string; rule: string }>
  }>
  /** The run's stored captures and diagnostics (admin only). */
  artifacts: () => Promise<Array<{ filename: string; sizeBytes: number }>>
  artifact: (filename: string) => Promise<Uint8Array | null>
  /** The sample's bytes, or null when the payload store does not hold them. */
  sample: (sha: string) => Promise<Uint8Array | null>
}

export class ZipTooLarge extends Error {}

/** The files of one run's zip, in order, with the README that says what is in it. */
export async function buildRunZip(
  plan: ZipPlan,
  sources: ZipSources,
  now = new Date(),
): Promise<{ entries: ZipEntry[]; name: string } | null> {
  const raw = await sources.raw()
  if (!raw) return null
  const entries: ZipEntry[] = []
  const left: string[] = []
  let total = 0
  const add = (entry: ZipEntry) => {
    total +=
      typeof entry.data === 'string' ? entry.data.length : entry.data.byteLength
    if (total > MAX_BYTES)
      throw new ZipTooLarge(`the run's data is over ${MAX_BYTES} bytes`)
    entries.push(entry)
  }
  add({ name: 'report/run.json', data: json(raw) })
  for (const entry of await sources.exports(raw)) add(entry)
  add({ name: 'dropped-files.json', data: json(droppedFiles(plan.kind, raw)) })
  const llm = await sources.llm()
  if (llm.summary)
    add({ name: 'report/summary-and-recommendations.md', data: llm.summary })
  else left.push('the local-LLM summary: not generated for this run yet')
  if (llm.rules.length > 0)
    for (const entry of sigmaFiles(llm.rules)) add(entry)
  else
    left.push(
      'Sigma rules: none generated for this run yet, or none passed the linter',
    )
  if (plan.admin && plan.kind === 'sandbox') {
    const files = await sources.artifacts()
    if (files.length === 0)
      left.push(
        'captures: this run kept no PCAP, TLS keys, screenshots or diagnostics',
      )
    for (const file of files) {
      const bytes = await sources.artifact(file.filename)
      if (bytes)
        add({
          name: `captures/${safeName(file.filename)}`,
          data: bytes,
          store: /\.(zip|png|gz)$/i.test(file.filename),
        })
    }
  } else if (plan.kind === 'cape') {
    left.push(
      "captures: CAPE's PCAP and screenshots stay on the sample host; they are not exported to the dashboard",
    )
  } else {
    left.push(
      'captures (PCAP, TLS keys, screenshots, diagnostics): run artifacts are for administrators only (APIARY#3976)',
    )
  }
  const sha =
    plan.kind === 'cape'
      ? plan.id
      : String(
          record(raw.sandbox).sha256 ??
            record(record(raw.file).hash).sha256 ??
            '',
        )
  let withSample = false
  if (plan.password) {
    const bytes = SHA256.test(sha) ? await sources.sample(sha) : null
    if (bytes) {
      add({ name: `sample/${sha}.malware.bin`, data: bytes, store: true })
      withSample = true
    } else left.push('the sample: the payload store does not hold its bytes')
  } else
    left.push(
      'the sample: live malware is only in the encrypted zip an administrator asks for',
    )
  const readme = [
    `APIARY run report data: ${plan.kind} ${plan.id}`,
    ...(sources.title?.() ? [`Report: ${sources.title()}`] : []),
    `Made ${now.toISOString()} for ${plan.admin ? 'an administrator' : 'a viewer'}.`,
    '',
    withSample
      ? 'WARNING: sample/ holds the submitted sample, LIVE MALWARE. This archive is AES-256 encrypted; open it only in an analysis environment, never run the sample outside a sandbox.'
      : 'This archive holds no sample.',
    '',
    'Contents:',
    ...entries.map((e) => `  ${e.name}`),
    '',
    'Not included:',
    ...(left.length > 0 ? left.map((l) => `  - ${l}`) : ['  - nothing']),
    '',
  ].join('\n')
  entries.unshift({ name: 'README.txt', data: readme })
  const stem = `${plan.kind}-${plan.id.slice(0, 40)}`
  return {
    entries,
    name: withSample ? `${stem}-with-sample.zip` : `${stem}.zip`,
  }
}
