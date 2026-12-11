// The files the dashboard hands over, at the paths production serves them
// from (/api/export, /api/payload, /api/recording, /api/report,
// /api/raw-report, /api/artifact, /api/canarytoken), each fetched from the
// real backend behind the same service token the query layer presents,
// through `getRaw` (src/data/api.ts), for the request's signed-in user.
//
// A captured payload is live malware: it is served as the bytes the backend
// holds, as an attachment, and only to administrators. Run artifacts
// (captures, TLS keys, screenshots, diagnostics) are administrators' only too
// (APIARY#3976).
//
// Every backend call here carries the user the download is for (dash#546):
// the backend then applies its own rules to that user (a viewer is refused
// its admin-only reads, and gets the redacted view), on top of the role
// checks below. Before, the calls went out as the trusted internal caller,
// so a viewer reached a run's captures through /api/artifact.
import { asApiError } from './errors'
import { admissionGate, envInt } from '#/server/admission'
import type { Holder } from '#/server/admission'
import { resolveUser } from '#/server/identity'
import { clientIp } from '#/server/loginLimits'
import { sidFrom } from '#/server/session'
import type { Caller } from './backend'
import type { RawFile } from './api'
import type { RunReportLlm, SandboxRun } from './types'
import { payloadOfReport } from '#/lib/reportPdf'

const HASH = /^[0-9a-fA-F]{32,64}$/

type Body = string | Uint8Array

function file(
  body: Body,
  type: string,
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): Response {
  const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body
  return new Response(bytes as BodyInit, {
    headers: {
      'content-type': type,
      'content-disposition': `${disposition}; filename="${filename.replace(/["\\\r\n]/g, '_')}"`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  })
}

const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })

/** Runs one download for the request's user; a failed backend call answers
 * with its own status, as the proxy in front of it would. */
export async function serveDownload(
  request: Request,
  build: Builder,
  { session = true }: { session?: boolean } = {},
): Promise<Response> {
  const search = new URL(request.url).searchParams
  // Direct handlers pass neither the navigation guard nor the function
  // middleware: each checks the session itself, as canonical's do.
  const user = session ? await resolveUser(request) : undefined
  if (session && !user) return text(401, 'unauthorized')
  // A per-client cap on the downloads in flight (#353): one user's tabs
  // cannot hold the backend's download lane for everyone else. The slot is
  // held while the file is built, which is the whole of its backend work.
  const release = downloads.admit(downloadHolders(request))
  if (release instanceof Response) return release
  try {
    return await build(search, { user })
  } catch (error) {
    const api = asApiError(error)
    if (api) return text(api.status, `${api.endpoint}: ${api.kind}`)
    throw error
  } finally {
    release()
  }
}

const downloads = admissionGate(envInt('DOWNLOAD_MAX_CONCURRENT', 64))
const PER_SESSION = envInt('DOWNLOADS_MAX_PER_SESSION', 3)
const PER_IP = envInt('DOWNLOADS_MAX_PER_IP', 12)

function downloadHolders(request: Request): Holder[] {
  const holders: Holder[] = []
  const sid = sidFrom(request)
  if (sid)
    holders.push({
      key: `dl-session:${sid}`,
      limit: PER_SESSION,
      reason: 'download-per-session',
    })
  const ip = clientIp(request)
  if (ip !== 'unknown')
    holders.push({
      key: `dl-ip:${ip}`,
      limit: PER_IP,
      reason: 'download-per-ip',
    })
  return holders
}

/** One download's builder, given the link's search and the caller. */
export type Builder = (
  search: URLSearchParams,
  reach: Reach,
) => Promise<Response>

/** Who the download is for: the signed-in user, or the trusted internal
 * caller (undefined) for a route that checks its own token. */
type Reach = { user: Caller }

/** The real backend's call seam. Imported dynamically because
 * `src/data/api.ts` is server-only and this module is reached from route
 * files the client bundle also loads. */
const seam = () => import('./api')

/** The real backend's answer for one download, fetched for `user`: their
 * actor and signed assertion ride on the call, so the backend's own rules
 * apply to them. `undefined` is only for a route that checks its own token
 * (the firewall's blocklist), never for a signed-in user's download. */
async function live(
  path: string,
  user: Caller,
  search: Record<string, string | number | undefined> = {},
): Promise<RawFile> {
  return (await seam()).getRaw('serveDownload', path, user, search)
}

/** Refused to anyone but an administrator, before any backend call, on this
 * process's own session read: a download cannot become a way around the
 * role. Undefined when the caller is an administrator. */
function adminOnly(reach: Reach): Response | undefined {
  return reach.user?.roles.includes('admin')
    ? undefined
    : text(403, 'administrator role required')
}

// ---- Exports ---------------------------------------------------------------

const EVENT_FILTERS = [
  'ip',
  'sensor',
  'country',
  'proto',
  'port',
  'persona',
  'site',
  'asset',
  'org',
  'provider',
  'city',
  'fingerprint',
  'kind',
  'since',
] as const

/** The most rows each upstream export will ever return, and where that is
 * fixed — `EXPORT_MAX_ROWS` (exports.rs:32) for the four that search an
 * index, and the handler's own hard-coded window for the two that do not:
 * `ips_csv` asks aggregates::sources for 1000 (exports.rs:316) and
 * `history_json` forces 500 (exports.rs:506). Not a guess and not a
 * re-implementation: read off the handlers, which cannot be widened by any
 * parameter we could send.
 *
 * These are CEILINGS, not the row count. An operator who sets
 * `behavior.maxExportRows` lower than one of these is asking for fewer rows
 * than the backend offers, not for a different ceiling, so the export is
 * truncated to `min(both)` in `truncatedCsv`. */
const UPSTREAM_EXPORT_ROWS: Record<string, number> = {
  'events.csv': 10_000,
  'commands.csv': 10_000,
  'ips.csv': 1_000,
  'campaigns.csv': 10_000,
  'clusters.csv': 10_000,
  'history.json': 500,
}

/** The live export's body, truncated to the tighter of the two caps.
 *
 * A record is not a line: `csv_body` quotes any field holding a quote, a
 * comma, a CR or an LF (exports.rs:53), and honeypot text carries all four —
 * a command input can be `printf 'a\nb'`. So the split tracks quoting
 * instead of cutting at the Nth newline, which is what would otherwise ship
 * a file ending mid-record.
 *
 * #83: only the CSV shapes go through here. `history.json` upstream is the
 * raw Elasticsearch envelope (`result.to_string()`, exports.rs:518), so it is
 * served as the backend sends it under its own 500-row window. */
function truncatedCsv(body: Uint8Array, rows: number): string {
  const csv = new TextDecoder().decode(body)
  if (!csv) return csv
  let lineStart = 0
  let quoted = false
  let records = 0
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i]
    if (c === '"') quoted = !quoted
    else if (c === '\n' && !quoted) {
      records += 1
      // The header is record 1 and is never spent, so a cap of N rows ends
      // after record N+1. A cap of zero therefore keeps the header alone,
      // which is what makes a legitimately empty file distinguishable from
      // a failed one.
      if (records > rows + 1) return csv.slice(0, lineStart)
      lineStart = i + 1
    }
  }
  return csv
}

/** One allowlisted export name's builder. `shape` is what the body needs
 * before it is served: a row cap for the CSV shapes, nothing for
 * `history.json`, whose envelope the backend already bounds.
 *
 * The name is checked against `EXPORTS` first, so an unknown name is a 404
 * before any call: an allowlist that only fails upstream would answer a
 * wrong name with whatever the backend felt like returning. A 404 from the
 * backend is the contract made visible (every key here is a route the
 * backend registers, lib.rs:531-536), so it is a 502 here, never an empty
 * file. */
const EXPORTS: Partial<
  Record<
    string,
    (
      search: URLSearchParams,
      shape: () => Promise<(body: Uint8Array) => string>,
      user: Caller,
    ) => Promise<Response>
  >
> = {
  'events.csv': async (search, shape, user) => {
    const filters: Record<string, string> = {}
    for (const key of EVENT_FILTERS) {
      const value = search.get(key)
      if (value) filters[key] = value
    }
    const upstream = await live('/api/v1/export/events.csv', user, filters)
    return upstream.found
      ? file((await shape())(upstream.body), upstream.contentType, 'events.csv')
      : text(502, 'export unavailable')
  },
  'commands.csv': async (_search, shape, user) => {
    const upstream = await live('/api/v1/export/commands.csv', user)
    return upstream.found
      ? file(
          (await shape())(upstream.body),
          upstream.contentType,
          'commands.csv',
        )
      : text(502, 'export unavailable')
  },
  'ips.csv': async (_search, shape, user) => {
    const upstream = await live('/api/v1/export/ips.csv', user)
    return upstream.found
      ? file((await shape())(upstream.body), upstream.contentType, 'ips.csv')
      : text(502, 'export unavailable')
  },
  'campaigns.csv': async (_search, shape, user) => {
    const upstream = await live('/api/v1/export/campaigns.csv', user)
    return upstream.found
      ? file(
          (await shape())(upstream.body),
          upstream.contentType,
          'campaigns.csv',
        )
      : text(502, 'export unavailable')
  },
  'clusters.csv': async (search, shape, user) => {
    const upstream = await live('/api/v1/export/clusters.csv', user, {
      kind: search.get('kind') ?? undefined,
    })
    return upstream.found
      ? file(
          (await shape())(upstream.body),
          upstream.contentType,
          'clusters.csv',
        )
      : text(502, 'export unavailable')
  },
  'history.json': async (search, _shape, user) => {
    const upstream = await live('/api/v1/export/history.json', user, {
      q: search.get('q') ?? undefined,
    })
    return upstream.found
      ? file(upstream.body, upstream.contentType, 'history.json')
      : text(502, 'export unavailable')
  },
}

/** How many rows an export may carry, as the body shaper for that name: the
 * tighter of this tier's configured cap (the backend's own shell
 * configuration, so an operator's setting is the one that binds) and the
 * endpoint's own ceiling.
 *
 * A cap of zero or below would empty the file, which is the one outcome this
 * path must never produce, so the header line always survives. */
async function exportCap(name: string): Promise<(body: Uint8Array) => string> {
  const configured = await (await seam()).liveShellCap()
  const rows = Math.min(
    configured,
    UPSTREAM_EXPORT_ROWS[name] ?? Number.MAX_SAFE_INTEGER,
  )
  return (body) => truncatedCsv(body, rows)
}

export const exportFile =
  (name: string) => async (search: URLSearchParams, reach: Reach) => {
    const builder = EXPORTS[name]
    // The allowlist is a contract: a name that is not on it is a 404 here,
    // before any call.
    if (!builder) return text(404, 'unknown export')
    return builder(search, () => exportCap(name), reach.user)
  }

// ---- Payloads, recordings --------------------------------------------------

export const payloadFile =
  (hash: string) => async (_search: URLSearchParams, reach: Reach) => {
    // Admin-gated before anything else, on this process's own session read,
    // not a backend call, so the download cannot become a way around it.
    const refused = adminOnly(reach)
    if (refused) return refused
    if (!HASH.test(hash)) return text(400, 'invalid payload id')
    // payload_detail.rs's own `raw` is the bytes, and it sets nosniff and an
    // attachment disposition itself (payload_detail.rs:194) because the sample
    // is live malware.
    const upstream = await live(
      `/api/v1/payloads/${encodeURIComponent(hash)}/raw`,
      reach.user,
    )
    return upstream.found
      ? file(upstream.body, upstream.contentType, `${hash}.bin`)
      : text(404, 'payload unavailable')
  }

export const recordingFile =
  (shasum: string, format: string) =>
  async (_search: URLSearchParams, reach: Reach) => {
    if (!HASH.test(shasum)) return text(400, 'invalid recording id')
    if (format !== 'cast' && format !== 'raw')
      return text(404, 'unknown recording format')
    // replay.rs serves both under one route with the format as the last path
    // segment (replay_cast at :186, replay_raw at :216), and both come back
    // as attachments.
    const upstream = await live(
      `/api/v1/recordings/${encodeURIComponent(shasum)}/${format}`,
      reach.user,
    )
    return upstream.found
      ? file(upstream.body, upstream.contentType, `${shasum}.${format}`)
      : text(404, 'recording unavailable')
  }

// ---- Reports ---------------------------------------------------------------

export const reportPdf =
  (id: string) => async (_search: URLSearchParams, reach: Reach) => {
    // reports.rs::pdf serves the stored `pdf_base64` and answers INLINE, so
    // the browser shows the report instead of downloading it (reports.rs:51).
    // A payload report's id (`rpt-payload-<sha256>-…`, `reportPdf.ts`) names a
    // document with no backend endpoint yet: say so rather than build one.
    if (payloadOfReport(id))
      return text(502, 'report not available on live backend')
    const upstream = await live(
      `/api/v1/reports/${encodeURIComponent(id)}/pdf`,
      reach.user,
    )
    return upstream.found
      ? file(upstream.body, upstream.contentType, `${id}.pdf`, 'inline')
      : text(404, 'report unavailable')
  }

/** Where each kind's raw report lives upstream, as a path.
 *
 * The dashboard's own path is `/api/raw-report/{kind}/{sha}` and there is NO
 * upstream route of that name — the brief recorded that, and it is right.
 * But both kinds it fronts DO have a real endpoint behind them, and the
 * canonical BFF already maps the same pair (frontend-next/src/routes/api/
 * raw-report.$kind.$sha.ts:22): `cape` to `/api/v1/cape/{sha}/raw`
 * (detail.rs:325) and `github-analysis` to `/api/v1/github-analysis/{sha}`
 * (detail.rs:356). So this wires the same two, behind the dashboard's own
 * kind allowlist, which is unchanged.
 *
 * Both answers are JSON and both are re-served verbatim,
 * which is what the raw-report chip promises; the type comes off the wire,
 * as it does for every other download. */
const RAW_REPORT_UPSTREAM: Partial<Record<string, (sha: string) => string>> = {
  cape: (sha) => `/api/v1/cape/${encodeURIComponent(sha)}/raw`,
  'github-analysis': (sha) =>
    `/api/v1/github-analysis/${encodeURIComponent(sha)}`,
}

export const rawReport =
  (kind: string, sha: string) =>
  async (_search: URLSearchParams, reach: Reach) => {
    const upstream = RAW_REPORT_UPSTREAM[kind]
    if (!upstream) return text(404, 'unknown report kind')
    const answer = await live(upstream(sha), reach.user)
    // A refused fetch is the ApiError `serveDownload` maps to its status; a
    // 404 is this route's own "raw report unavailable", never an empty JSON
    // document that would parse as a report with no fields.
    return answer.found
      ? file(answer.body, answer.contentType, `${kind}-${sha}.json`)
      : text(404, 'raw report unavailable')
  }

// ---- The firewall's blocklist ------------------------------------------------

/** The manual blackhole list the VPS firewall pulls every five minutes: one
 * address per line, sorted, a trailing newline, empty when none. Byte for
 * byte what production serves; an outage answers 5xx so the puller keeps
 * its rules instead of clearing them.
 *
 * #83: the bytes come from `GET /api/v1/ip-block-export`, served by the same
 * sort-and-join this writes, and both say so (ip_block.rs:132: "byte-
 * compatible with the legacy /export/portbridge-manual-blackhole.txt body";
 * the canonical BFF proxies this exact path — frontend-next/src/routes/
 * export.portbridge-manual-blackhole[.]txt.ts:14). So the body is handed
 * over UNCHANGED, not re-sorted here: re-deriving it from a list we did not
 * sort identically is how a puller silently drops a rule. A failure is a
 * 502, never an empty 200. */
export const blackholeExport = () => async () => {
  // The route checks its caller itself (an export token or a session allowed
  // `getBlockedIps`) and serves one fleet-wide list, so the call carries no
  // user: it reads the same list for everyone.
  const upstream = await live('/api/v1/ip-block-export', undefined)
  if (!upstream.found) return text(502, 'manual blackhole export unavailable')
  return new Response(upstream.body as BodyInit, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

// ---- Artifacts, canarytokens -----------------------------------------------

export const artifactFile =
  (kind: string, key: string, filename: string) =>
  async (_search: URLSearchParams, reach: Reach) => {
    // Run artifacts are administrators' only (APIARY#3976): refused here first,
    // and the call below carries the user, so the backend's ADMIN_READ_ROUTES
    // refuses a viewer too (dash#546).
    const refused = adminOnly(reach)
    if (refused) return refused
    // artifacts.rs::download reassembles a chunked artifact and serves it with
    // the stored content_type; a kind outside {ghidra, sandbox} is a 404
    // (artifacts.rs:101), which the { found: false } arm passes through.
    const upstream = await live(
      `/api/v1/artifacts/${encodeURIComponent(kind)}/${encodeURIComponent(key)}/${encodeURIComponent(filename)}`,
      reach.user,
    )
    return upstream.found
      ? file(upstream.body, upstream.contentType, filename)
      : text(404, 'artifact unavailable')
  }

export const canarytokenFile =
  (id: string) => async (_search: URLSearchParams, reach: Reach) => {
    // canarytokens.rs::download fetches the artifact from the platform itself
    // and serves it with the type that platform mints for the token type
    // (canarytokens.rs:391); a `web_image` has none and is a 400 there
    // (canarytokens.rs:367), which passes through as a 404.
    const upstream = await live(
      `/api/v1/canarytokens/${encodeURIComponent(id)}/download`,
      reach.user,
    )
    return upstream.found
      ? file(
          upstream.body,
          upstream.contentType,
          `canarytoken-${id.slice(0, 12)}`,
        )
      : text(404, 'artifact unavailable')
  }

// ---- Run report: download all data (APIARY#4146) -------------------------------

/** GET /api/run-zip/{kind}/{id}: the run's data as a zip (server/runZip.ts).
 * Any signed-in user gets the report, the LLM output and the dropped-file
 * metadata; an administrator also the captures. `?token=` is a one-time
 * grant from `prepareRunZip` (administrators): that zip also holds the
 * sample and is AES-256 encrypted with the grant's password. */
export const runZipFile =
  (kind: string, id: string) =>
  async (search: URLSearchParams, reach: Reach) => {
    const user = reach.user
    if (!user) return text(401, 'unauthorized')
    const { validRun, redeemSampleZip, buildRunZip, zipEntries, ZipTooLarge } =
      await import('#/server/runZip')
    if (!validRun(kind, id)) return text(404, 'no such run')
    const admin = user.roles.includes('admin')
    const token = search.get('token')
    let password: string | undefined
    if (token) {
      if (!admin) return text(403, 'administrator role required')
      const grant = redeemSampleZip(token, kind, id, user)
      if (!grant)
        return text(
          410,
          'this download link was already used or has expired: ask for a new one on the report',
        )
      password = grant.password
    }
    const api = await seam()
    const query = <T>(name: string) =>
      api.liveQuery(name, user) as (...args: unknown[]) => Promise<T>
    // Every read carries the user, so the backend applies its own rules to
    // them as well as `buildRunZip`'s plan (dash#546).
    const bytesOf = async (path: string): Promise<Uint8Array | null> => {
      const answer = await api.getRaw('runZip', path, user)
      return answer.found ? answer.body : null
    }
    const { textReport, jsonSummary } = await import('#/lib/runExports')
    const { capeReportModel, sandboxReportModel } =
      await import('#/lib/runReportModel')
    const { IOC_LABEL } = await import('#/lib/runIocs')
    const enc = encodeURIComponent
    try {
      let reportTitle = ''
      const built = await buildRunZip(
        { kind, id, admin, password },
        {
          raw: async () => {
            const body = await bytesOf(
              kind === 'cape'
                ? `/api/v1/cape/${enc(id)}/raw`
                : `/api/v1/sandbox/${enc(id)}`,
            )
            return body
              ? (JSON.parse(new TextDecoder().decode(body)) as Record<
                  string,
                  unknown
                >)
              : null
          },
          title: () => reportTitle,
          exports: async (raw) => {
            const run =
              kind === 'cape'
                ? null
                : await query<SandboxRun | null>('getSandboxRun')(id)
            const model =
              kind === 'cape'
                ? capeReportModel(raw, id)
                : run
                  ? sandboxReportModel(run)
                  : null
            if (!model) return []
            reportTitle = model.title
            const iocs =
              model.iocs
                .map((i) => `${i.value}\t${IOC_LABEL[i.kind]}\t${i.source}`)
                .join('\n') + '\n'
            return [
              { name: 'report/report.txt', data: textReport(model) },
              { name: 'report/summary.json', data: jsonSummary(model) },
              { name: 'report/iocs.txt', data: iocs },
            ]
          },
          llm: async () => {
            const llm = await query<RunReportLlm>('getRunReportLlm')(
              kind,
              id,
            ).catch(() => null)
            return {
              summary: llm?.summary?.summary?.text ?? null,
              rules: llm?.sigma?.sigma?.rules ?? [],
            }
          },
          artifacts: async () =>
            (await query<Array<{ filename: string; sizeBytes: number }> | null>(
              'getArtifacts',
            )('sandbox', id)) ?? [],
          artifact: (filename) =>
            bytesOf(`/api/v1/artifacts/sandbox/${enc(id)}/${enc(filename)}`),
          sample: (sha) =>
            bytesOf(`/api/v1/payloads/${enc(sha)}/raw`).catch(() => null),
        },
      )
      if (!built) return text(404, 'no such run')
      const zip = await zipEntries(built.entries, password)
      return file(zip, 'application/zip', built.name)
    } catch (error) {
      if (error instanceof ZipTooLarge) return text(413, error.message)
      throw error
    }
  }
