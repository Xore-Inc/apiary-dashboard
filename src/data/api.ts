// The real backend behind the events & sessions slice (#75): the APIARY
// Rust tier (backend-service), fetched over the same shared service token
// this tier already presents on /metrics, and mapped with the adapters that
// shipped in #167. Server-only; the browser never loads it.
//
// Every query of the data seam is answered here: `runForRequest`
// (src/data/backend.ts) routes each server function to its entry in `LIVE`,
// which must implement the whole contract (src/data/queries.contract.ts).
//
// Base URL and token: the same two variables the canonical BFF reads
// (frontend-next/src/lib/backend.server.ts `backendURL()` and the
// `x-service-token` header), so one deployment configures both tiers.
// Without BACKEND_URL the server refuses to start (src/server/policy.ts).
// The token is never logged, never in a URL, and never in an error message
// — it only ever rides as a request header.
import { mapTiles } from './mapTiles'
import { AsyncLocalStorage } from 'node:async_hooks'
import { backendFetch } from '../server/backendTls'
import { ApiError, asApiError } from './errors'
import { retryAfterSeconds } from '#/lib/retryAfter'
import {
  ACTOR_ASSERTION_HEADER,
  actorOf as sessionIdentityOf,
  mintActorAssertion,
} from '#/server/actorAssertion'
import {
  SERVICE_ASSERTION_HEADER,
  backendAudience,
  mintServiceAssertion,
} from '#/server/serviceAssertion'
import {
  commandsQuery,
  eventDetail,
  eventsQuery,
  eventsQueryWindowed,
  filterValues,
  recordingRows,
  replayDetail,
  searchGroups,
  sessionDetail,
  exploits,
} from './adapters/explorer'
import { toHoneypotEvent } from './adapters/events'
import { runReportLlm, runReportLlmJob } from './adapters/reportLlm'
import { DEFAULT_RANGE, eventWindow, presetRange } from '#/lib/range'
import {
  mlAckBody,
  mlDispositionBody,
  toAckAllCount,
  toAckedCount,
  toAgentCampaign,
  barRows,
  pieRows,
  seriesPoints,
  toAuthFailure,
  toLlmAnalysis,
  toMlAnomalies,
  toModelHealth,
  toOpenBacklog,
  toOverviewViews,
  toSemanticSearch,
} from './adapters/monitor'
import type { EventRowGap } from './adapters/events'
import type { SensorEventGap } from './adapters/operations'
import {
  generateReportResult,
  reportDefinitionBody,
  reportTemplates,
  savedReportDefinition,
} from './adapters/reports'
import {
  correlationGroup,
  credReuse,
  identityFusion,
  infraClusters,
  ipBlockRecord,
  ipProfile,
  activeBlockIps,
  attacker,
  membersGroup,
  networkCampaign,
  networkCampaigns,
  sessionBuckets,
  keyCounts,
  asLabel,
  setIpBlockBody,
  sourceProfiles,
} from './adapters/sources'
import {
  alertAckBody,
  alertPage,
  deadLetters,
  deadLetter,
  purgedDeadLetters,
  sensorCatalog,
  sensorEvents,
  sensorOverview,
  sourceHealth,
} from './adapters/operations'
import { baitCredential, createdCanarytoken } from './adapters/tools'
import {
  DEFAULT_PREFERENCES_WIRE,
  capturedMail,
  preferences,
  preferencesPatch,
  preferencesQuery,
  preferencesWriteBody,
  configProblems,
  configRollbackBody,
  configSectionBody,
  configSectionPath,
  configValidateBody,
  problemReportBody,
  problemReports,
  problemStatusPatch,
  serviceLogs,
  settingsData,
  shellConfig,
} from './adapters/settings'
import type { DashboardViews } from './adapters/monitor'
import { authorize } from '#/server/authorize'
import { envInt } from '#/server/admission'
import { secretValue } from '#/server/secret'
import { backendUrlRefusal } from '#/server/backendUrl'
import { recordShed } from '#/server/obs'
import { isRead, READ_ONLY_EXEMPT } from './readOnly'
import {
  analyzerCatalog,
  artifactRows,
  capeRun,
  capeRuns,
  capturedPayload,
  capturedPayloads,
  createWorkbenchRunBody,
  runComparisonBody,
  ghidraAnalysis,
  githubAnalysis,
  githubAnalysisPage,
  payloadAnalysis,
  absentPayload,
  revDeckRun,
  revDeckRuns,
  sandboxRun,
  goldenImageStatus,
  savedWorkbenchRecipes,
  workbenchRun,
  workbenchRuns,
} from './adapters/evidence'
import type { ApiErrorKind } from './errors'
import type {
  EventPageWire,
  EventsQueryWire,
  ExploitsWire,
  FilterValuesWire,
  RecordingsPageWire,
  ReplayWire,
  SearchResultWire,
  SessionDetailWire,
  SessionTransfersWire,
} from './contracts/explorer'
import type {
  EventKindWire,
  EventRow,
  EventsPage as EventsPageWire,
} from './contracts/events'
import type {
  EntityRelatedWire,
  EntityTimelinePageWire,
  PagingWire,
  EntityTimelineWire,
  FacetsWire,
  IocCatalogWire,
  IocDetailWire,
  IocMembersWire,
  ReportPreviewWire,
  ReputationWire,
} from './contracts/entities'
import {
  IOC_KINDS,
  entityId,
  entityRange,
  entityRelated,
  entityTimeline,
  timelinePage,
  pagingOf,
  facets,
  iocCatalog,
  reportPreview,
  reputation,
  summaryRow,
} from './adapters/entities'
import type { ChartName, Charts, FlowGraph } from './contracts/charts'
import type { AlertFinding, Trail, TrailKind } from './contracts/findings'
import type {
  CreatedCanarytokenWire,
  CredentialRecordWire,
} from './contracts/tools'
import type {
  GenerateReportWire,
  ReportDeletedWire,
  ReportDefinitionEnvelopeWire,
  ReportTemplatesWire,
} from './contracts/reports'
import type {
  AckAlertWire,
  AlertPageWire,
  DeadLetterWire,
  PurgeDeadLettersWire,
  SensorCatalogWire,
  SensorEventsWire,
  SensorOverviewWire,
  SourceHealthWire,
  TopologySensorWire,
  TopologyWire,
  AlertWindowPreviewWire,
  AlertWindowWire,
  AlertWindowsWire,
} from './contracts/operations'
import type {
  AuditWire,
  ConfigHistoryWire,
  ConfigValidateWire,
  ConfigWire,
  MailWire,
  PreferencesDocWire,
  PreferencesWire,
  ProblemReportCreatedWire,
  ProblemReportsPageWire,
  ReporterStatsWire,
  ServiceActionWireResponse,
  ServiceLogsWire,
  ServicesWire,
  StorageWire,
  UsersWire,
} from './contracts/settings'
import type {
  AgentCampaignRow,
  AuthEventRow,
  Dashboard,
  LlmAnalysisRow,
  LlmSearchResponse,
  MlAckAllResponse,
  MlAckRecord,
  MlAcks,
  MlAnomalyRow,
  MlAnomalyStats,
  MlDispositionResponse,
  MlModelHealth,
  StorePage,
} from './contracts/monitor'
import type {
  ArchiveApprovalWire,
  ArchiveSelectionListWire,
  MailAttachmentsWire,
  IndicatorContextWire,
  UploadReceiptsWire,
  ArchiveSelectionWire,
  DerivationsWire,
  DocumentPagesWire,
  AnalyzerCatalogWire,
  ArtifactListWire,
  CapeRunPageWire,
  CapeRunWire,
  CreateWorkbenchRunWire,
  RunHandoffWire,
  GhidraRunDetailWire,
  GithubAnalysisPageWire,
  GithubAnalysisWire,
  GhidraSubmitWire,
  GpuAbortWire,
  RunReportLlmWire,
  RunReportLlmRequestWire,
  PayloadDetailWire,
  PayloadPageWire,
  PerformanceWire,
  RevDeckRunPageWire,
  RevDeckRunWire,
  SandboxRunDetailWire,
  SandboxSubmitWire,
  SandboxVncStatusWire,
  WorkbenchRecipeListWire,
  WorkbenchRunEnvelopeWire,
  WorkbenchRunListWire,
  ArchiveRunsWire,
  RunPresetEnvelopeWire,
  RunPlacementWire,
  RunPresetListWire,
  RunPresetPrefsEnvelopeWire,
  RunShareWire,
  OpenShareLinkWire,
  RunShareAccessWire,
  RequestExplanationWire,
  RunComparisonCancelWire,
  RunComparisonPreviewWire,
  RunComparisonWire,
  FamilyHintsWire,
  RunTagsWire,
  RunNotesWire,
  NewRunNote,
  AutomationProfileWire,
  AutomationProfilesWire,
  LiveFeedGrantWire,
} from './contracts/evidence'
import {
  automationProfileBody,
  automationProfileOf,
  automationProfilesOf,
  runPresetBody,
  runPresetOf,
  runPresetPrefsOf,
  runShareAccessOf,
  sharedRunViewOf,
} from './adapters/runOptions'
import { clientNetwork, reserveCodeAttempt } from '../server/shareAccess'
import { clientIp } from '../server/loginLimits'
import { redis } from '../server/session'
import { oidcConfigured } from '../server/policy'
import type {
  AttackerEntityWire,
  BlockedIpsWire,
  CampaignPageWire,
  ClusterCorrelationWire,
  ClusterPageWire,
  CampaignDocWire,
  CidrCorrelationWire,
  IdentityDocWire,
  CredEdgeWire,
  FusionWire,
  IpBlockWire,
  IpProfileWire,
  SessionSummaryWire,
  SourceNetworkWire,
  SourceSessionsWire,
  SourcesPageWire,
} from './contracts/sources'
import type { Backend, Caller } from './backend'
import type { PortDemand } from './queries.contract'
import type {
  CanaryDetail,
  RecordFields,
  RecordKind,
  LiveStream,
  CursorPage,
  PayloadAnalysisPaths,
  PayloadAnalysisRunRow,
  PayloadAnalysisSummary,
  PayloadIndicatorRow,
  ClusterEntity,
  CountRow,
  EventType,
  IdentityIndicatorPage,
  IndicatorKind,
  HoneypotEvent,
  IocHubKind,
  RelatedGroup,
  RevDeckAction,
  TimelineEntity,
  MlAnomaly,
  Paged,
  PageRequest,
  Preferences,
  SessionSummary,
  SharedSignal,
  SourceGroup,
  Sensor,
  SensorReading,
  SensorFeed,
  SensorFields,
  SessionUser,
  ShellConfig,
  QueuedShare,
  Detections,
  FeedFreshness,
  FeedQuota,
  FeedSource,
  AnalysisRunsPage,
  CaptureCoverage,
  RunSubscriptionPreview,
  RunSubscriptions,
  RunUpdates,
  PayloadRunsPage,
  RelatedRuns,
  DnsHistory,
  RunRecords,
  RunViewer,
  RunViewerResults,
  RunViewerProcesses,
  RunViewerProcessDetail,
  RunViewerRowDetail,
  RunViewerProcessFull,
  RunViewerProcessEvents,
  RunViewerBehaviour,
  RunViewerNetwork,
  RunViewerRecordsTable,
  RunViewerNavigation,
  RunViewerPages,
  PayloadStaticPage,
  GpuQueuePage,
  RunTargets,
  AttackersPage,
  PayloadsListPage,
  SourcesGeography,
  SourcesListPage,
  ShellSummary,
  OverviewPageQuery,
  KillChainData,
  Topology,
  TopologySensor,
  ReportHistory,
  ReportsData,
  AlertDelivery,
} from './types'

/** A dashboard that hangs forever is worse than one that errors. */
const TIMEOUT_MS = envInt('BACKEND_TIMEOUT_MS', 30_000)

/** A bounded queue in front of the fan-out to the Rust tier (canonical
 * `backendLimiter`, #1616): `maxInflight` calls at once, `maxQueue` more wait,
 * anything past that is shed at once as `overloaded` instead of piling up
 * sockets behind a growing queue. The live stream is not counted here — it
 * holds its connection for minutes and has its own gate (api.live.ts). */
function laneOf(
  name: 'page' | 'download',
  maxInflight: number,
  maxQueue: number,
) {
  let inflight = 0
  const waiting: Array<() => void> = []
  return async function limited<T>(
    endpoint: string,
    call: () => Promise<T>,
  ): Promise<T> {
    if (inflight >= maxInflight) {
      if (waiting.length >= maxQueue) {
        recordShed(name === 'page' ? 'queue-full' : 'download-queue-full')
        throw new ApiError('overloaded', endpoint, { retryAfter: 1 })
      }
      // The releasing call hands its slot over: `inflight` stays counted.
      await new Promise<void>((resolve) => waiting.push(resolve))
    } else inflight++
    try {
      return await call()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else inflight--
    }
  }
}

/** Page reads: the shared queue. */
const pageLane = laneOf(
  'page',
  envInt('BACKEND_MAX_INFLIGHT', 25),
  envInt('BACKEND_MAX_QUEUE', 50),
)
/** Downloads a user asked for (a report, an artifact, an export): a lane of
 * their own, so a burst of background page queries can never shed a file the
 * user is waiting on. It is bounded too, so a flood of downloads cannot
 * starve the pages either. */
const downloadLane = laneOf(
  'download',
  envInt('BACKEND_DOWNLOAD_MAX_INFLIGHT', 6),
  envInt('BACKEND_DOWNLOAD_MAX_QUEUE', 10),
)
/** The endpoints that are downloads, by the name the call is made under. */
const DOWNLOAD_ENDPOINTS = new Set(['serveDownload', 'getArtifactFile'])
const limited = <T>(endpoint: string, call: () => Promise<T>): Promise<T> =>
  (DOWNLOAD_ENDPOINTS.has(endpoint) ? downloadLane : pageLane)(endpoint, call)

/** This process has a backend to talk to. A running server always does
 * (`backendUrlPolicy`); a test or a script may not. */
export const isLiveBackend = (env: NodeJS.ProcessEnv = process.env): boolean =>
  Boolean(env.BACKEND_URL?.trim())

/** The backend's base URL. `mounted` selects the MOUNTED instance — the only
 * container with the host-side sandbox/Ghidra/GitHub-analysis request-spool
 * mounts (canonical `backendMountedURL()` L76, compose's
 * backend-service-mounted). Same image, same route table; the only difference
 * is which container can see those spools. A sandbox/ghidra/github route
 * answered by the REGULAR instance comes back "not configured"/empty rather
 * than erroring, so every such call below is routed with `mounted: true` or it
 * silently shows an operator an empty list. Unset falls back to BACKEND_URL: a
 * deployment that has collapsed the two into one instance still works, it just
 * loses the distinction. */
const baseURL = (
  env: NodeJS.ProcessEnv = process.env,
  mounted = false,
  endpoint = 'backend',
): string => {
  const standard = env.BACKEND_URL?.trim()
  // A running server always has one (backendUrlPolicy); a script or a route
  // reached without it is refused the same way liveQuery refuses, not a 500.
  if (!standard)
    throw new ApiError('unavailable', endpoint, {
      detail: 'BACKEND_URL is not configured',
    })
  const mountedURL = mounted ? env.BACKEND_MOUNTED_URL?.trim() : undefined
  const [name, chosen] = mountedURL
    ? ['BACKEND_MOUNTED_URL', mountedURL]
    : ['BACKEND_URL', standard]
  // Every call attaches SERVICE_TOKEN: checked here as well as at boot, so a
  // script or test that skipped the boot policy still never sends the token
  // over plain http to a public host.
  const refusal = backendUrlRefusal(name, chosen)
  if (refusal) throw new ApiError('unavailable', endpoint, { detail: refusal })
  return chosen.replace(/\/$/, '')
}

/** The URL of one backend call: the one `fetch` is handed and the assertion
 * signs, path (`htu`) and query (`htq`, dash#853) alike. */
const backendURL = (
  path: string,
  endpoint: string,
  mounted = false,
  search?: SearchParams,
  keepEmpty?: boolean,
): URL => {
  const query = queryOf(search, keepEmpty)
  return new URL(
    `${baseURL(process.env, mounted, endpoint)}${path}${query.size ? `?${query}` : ''}`,
  )
}

/** One wire page's worth of nothing — the degraded answer a 200 with no body
 * maps to. Every real endpoint answers 200 with its envelope, so this is
 * only reachable through a fixture or a proxy that swapped the body. */
const EMPTY_PAGE = { total: 0, offset: 0, rows: [] }
const EMPTY_VALUES: FilterValuesWire = {
  sensors: [],
  countries: [],
  cities: [],
  protos: [],
  ports: [],
  kinds: [],
}

/** A source-health document with nothing in it: the degraded answer a 200
 * with no body maps to. Every endpoint here answers 200 with its full
 * envelope, so this is reachable only through a fixture or a proxy that
 * swapped the body — never through a failed call, which throws. */
const EMPTY_HEALTH: SourceHealthWire = {
  cluster_status: 'unreachable',
  total_documents: 0,
  sensors: [],
  yara: {
    enabled: false,
    last_scan: '',
    rules_sha256: '',
    samples: 0,
    matched: 0,
    errors: 0,
  },
  runtime: { uptime_seconds: 0, rss_bytes: 0, vm_bytes: 0 },
  ingest: {
    state: 'unknown',
    last_ingest: '',
    age_seconds: -1,
    recent_dead_letters: 0,
  },
  dead_letters: 0,
  pipeline: {
    state: 'unreachable',
    acked: 0,
    failed: 0,
    dropped: 0,
    active: 0,
    decode_failures: 0,
  },
  webhook: {
    available: false,
    reason: '',
    state: 'unknown',
    target: '',
    messages: 0,
    consecutive_failures: 0,
    failure_threshold: 0,
    last_success: null,
    last_failure: null,
    updated_at: '',
  },
  unattributed_24h: 0,
}

// ---- the call ---------------------------------------------------------------

/** Which page state a refusal maps to.
 *
 * A 401 from THIS tier means the shared secret is wrong or missing — a
 * deployment misconfiguration, not an operator's session ending. It is
 * deliberately NOT `expired`: that state drives the sign-in flow, so mapping
 * a bad SERVICE_TOKEN onto it would send every operator to sign in again
 * for a fault only a deployment fix cures. There is no page state for "the
 * backend will not talk to us", so it is `unavailable` — 502, retryable —
 * with the tier's own words in the detail. */
const kindOf = (status: number): ApiErrorKind =>
  status === 403
    ? 'forbidden'
    : status === 423
      ? 'locked'
      : status === 503
        ? 'overloaded'
        : // 409: the record moved on or its state does not allow it; the
          // backend says which.
          status === 400 || status === 409 || status === 422
          ? 'invalid'
          : 'unavailable'

/** GET against the Rust tier, or null for the 404 a detail endpoint answers
 * when nothing carries the id.
 *
 * Every other failure throws an ApiError — a socket error, a DNS failure,
 * the timeout, and any non-2xx alike. That is the whole point: an events
 * list that renders empty because the backend was down reads as "no
 * activity", and an operator cannot tell that from a quiet fleet. */
async function get<T>(
  endpoint: string,
  path: string,
  search: SearchParams = {},
  opts: { mounted?: boolean; user?: Caller } = {},
): Promise<T | null> {
  if (opts.user || opts.mounted || !SHARED_READ.test(path) || READ_TTL_MS <= 0)
    return request<T>(endpoint, path, { method: 'GET', search, ...opts })
  const key = `${path}?${queryOf(search).toString()}`
  const hit = readCache.get(key)
  if (hit && (hit.pending || hit.at + READ_TTL_MS > Date.now()))
    return hit.value as Promise<T | null>
  const value = request<T>(endpoint, path, { method: 'GET', search })
  const entry = {
    at: Date.now(),
    pending: true,
    value: value as Promise<unknown>,
  }
  readCache.set(key, entry)
  if (readCache.size > READ_CACHE_MAX) {
    const oldest = readCache.keys().next()
    if (!oldest.done) readCache.delete(oldest.value)
  }
  value.then(
    () => {
      entry.pending = false
      entry.at = Date.now()
    },
    // A failure is never served from the cache: the next caller asks again.
    () => {
      if (readCache.get(key) === entry) readCache.delete(key)
    },
  )
  return value
}

/** The aggregate reads every operator's page asks for the same answer to
 * (charts, the overview, the sources list, source health). They take
 * seconds on the Rust tier under load (14-19 s for sources and the JA4L
 * chart, measured 2026-10-31), and a page fans out a dozen of them, so
 * without sharing a single page load filled the limiter above and shed
 * (503 `overloaded`) or timed out (502). Canonical kept the same answers
 * behind a 15 s TTL cache with request sharing; this is that cache, per
 * process. Only calls with no operator identity (no `user`) on the regular
 * instance are shared, so nothing actor-scoped is ever served to another
 * operator. */
const SHARED_READ = /^\/api\/v1\/(charts\/|overview\/|sources$|source-health$)/
const READ_TTL_MS = (() => {
  // Not envInt: 0 is meaningful here (off), where envInt reads it as unset.
  const configured = process.env.BACKEND_READ_CACHE_TTL_MS
  const value =
    configured === undefined || configured.trim() === ''
      ? 15_000
      : Number(configured)
  return Number.isFinite(value) && value >= 0 ? value : 15_000
})()
const READ_CACHE_MAX = 256
const readCache = new Map<
  string,
  { at: number; pending: boolean; value: Promise<unknown> }
>()

/** A binary body, for the file routes (artifacts.rs and the rest serve the
 * stored bytes, not a JSON envelope). Same failure contract as `get`: a 404
 * is "no such file", anything else throws. */
async function raw(
  path: string,
  opts: {
    mounted?: boolean
    user?: Caller
    search?: SearchParams
    timeoutMs?: number
    /** Statuses handed back with their body instead of thrown: a refusal the
     * backend words for the operator. */
    passThrough?: number[]
  } = {},
  endpoint = 'getArtifactFile',
): Promise<Response> {
  let response: Response
  try {
    response = await limited(endpoint, () => {
      const url = backendURL(path, endpoint, opts.mounted, opts.search)
      return backendFetch(url.href, {
        headers: credentialHeaders(opts.user, 'GET', url, opts.mounted),
        signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
      })
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('unavailable', endpoint)
  }
  if (
    !response.ok &&
    response.status !== 404 &&
    !opts.passThrough?.includes(response.status)
  )
    throw new ApiError(
      kindOf(response.status),
      endpoint,
      await detailOf(response),
    )
  return response
}

/** What any call may send as a query string. The named shape is #75's; the
 * loose record is the settings slice's params, which have no shared shape
 * worth a type. */
type SearchParams =
  | EventsQueryWire
  | Record<string, string | number | undefined>

/** `request` builds its query this way; `raw` needs the same, and a dropped
 * param on an export is a download of the wrong rows. An empty value is
 * dropped unless the endpoint reads it (`keepEmpty`: a selection of none). */
const queryOf = (
  search: SearchParams = {},
  keepEmpty = false,
): URLSearchParams => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(search))
    if (value !== undefined && (keepEmpty || value !== ''))
      query.set(key, String(value))
  return query
}

/** What a file route answers: the bytes and the type to serve them under.
 * `found: false` is the 404 an endpoint gives when nothing carries the id. */
export type RawFile =
  | {
      found: true
      body: Uint8Array
      contentType: string
      exportHeaders?: Record<string, string>
    }
  | { found: false }

/** GET a file the dashboard hands over — a recording, a payload's bytes, a
 * CSV export — as bytes rather than as JSON, for the download routes
 * (src/data/downloads.ts).
 *
 * `request()` cannot be bent into this: it parses every body as JSON and
 * folds a 404 into `null`, which would turn "no such recording" into an
 * empty download. This is the smallest equivalent that shares `raw`'s URL,
 * query building, token header, actor headers, timeout and error mapping,
 * and nothing else: it returns the bytes and lets the route decide what a
 * missing file means.
 *
 * The upstream `content-disposition` is deliberately NOT returned. The
 * filename a download carries is this tier's contract (the pages link
 * `events.csv`, the backend answers `honeypot-events.csv`), and a header
 * from the wire is not sanitized the way the route's own `file()` is.
 *
 * `user` is required, so every caller decides (dash#546): the signed-in
 * user the download is for, whose actor headers and signed assertion ride on
 * the call so the backend applies its own rules to that user (a viewer is
 * refused the admin-only reads, ADMIN_READ_ROUTES, and gets the redacted
 * view), or `undefined` only for a machine read with no operator behind it.
 * A download sent without the user reached the backend as the trusted
 * internal caller, which no admin-only rule applies to. */
export async function getRaw(
  endpoint: string,
  path: string,
  user: Caller,
  search: SearchParams = {},
): Promise<RawFile> {
  const response = await raw(path, { search, user }, endpoint)
  if (response.status === 404) return { found: false }
  const exportHeaders: Record<string, string> = {}
  const hasExportMetadata =
    path === '/api/v1/export/events.csv' || path === '/api/v1/export/ips.csv'
  if (hasExportMetadata) {
    for (const key of ['x-export-state', 'x-export-rows', 'x-export-limit']) {
      const value = response.headers.get(key)
      if (value !== null) exportHeaders[key] = value
    }
  }
  return {
    found: true,
    ...(hasExportMetadata ? { exportHeaders } : {}),
    body: new Uint8Array(await response.arrayBuffer()),
    contentType:
      response.headers.get('content-type') ?? 'application/octet-stream',
  }
}

/** How long the backend may take to build a run's zip (APIARY#4560): it
 * reassembles every capture before the first byte. */
const RUN_ZIP_TIMEOUT_MS = envInt('RUN_ZIP_TIMEOUT_MS', 600_000)

/** APIARY#4560: a run's whole data as one zip, built by the backend
 * (`GET /api/v1/run-reports/{kind}/{id}/zip`, the mounted instance, which
 * sees the export directories) and handed on as it streams. Administrators
 * only, there and at the caller. */
export async function getRunZip(
  kind: string,
  id: string,
  user: Caller,
): Promise<Response> {
  return raw(
    `/api/v1/run-reports/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/zip`,
    {
      mounted: true,
      user,
      timeoutMs: RUN_ZIP_TIMEOUT_MS,
      // Over the archive's size limit (413), or another archive is being
      // built (503): the administrator reads the backend's own words (#647).
      passThrough: [413, 503],
    },
    'serveDownload',
  )
}

/** apiary-dashboard#727: one export of a run, built by the backend
 * (`GET /api/v1/run-reports/{kind}/{id}/export/{name}`), the same bytes the
 * run's zip carries. Any signed-in reader; the backend keeps another
 * owner's run unreadable. */
export async function getRunExport(
  kind: string,
  id: string,
  name: string,
  user: Caller,
): Promise<Response> {
  return raw(
    `/api/v1/run-reports/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/export/${encodeURIComponent(name)}`,
    { mounted: true, user },
    'serveDownload',
  )
}

/** The per-user signal the Rust tier trusts (canonical L107-112: the
 * wire-level `owner` field alone was not enough). Built from the SESSION
 * user `liveQuery` already receives — never from client input. Omitted
 * entirely when there is no signed-in user, so a trusted internal caller
 * still reaches the endpoints that do not require an actor.
 *
 * `x-actor-username` carries the OIDC username (#249), the same value the
 * signed assertion's `username` claim does, not the display name: the backend
 * in `log` mode warns on every request whose plain header differs from the
 * assertion, and the log has to go silent before it can be switched to
 * `enforce`. A user with no known username (not built from a session) falls
 * back to the display name. */
const actorHeaders = (user: Caller): Record<string, string> =>
  user
    ? {
        'x-actor-username': sessionIdentityOf(user)?.username ?? user.name,
        'x-actor-role': user.roles[0] ?? '',
      }
    : {}

/** The credential for one call (APIARY#4422, #4424), plus the request's one
 * id across the hop chain (canonical `x-request-id`) when the call runs inside
 * a request's scope:
 *
 * - an operator behind it (opts.user, else the request scope's): the bearer,
 *   that operator's actor headers and their signed `x-actor-assertion`,
 *   minted for this method, path and backend instance;
 * - none, on a call this tier's service identity may make (the live stream,
 *   a code holder's share-link open, the blocklist export): its own signed
 *   `x-service-assertion`, ALONE, with no bearer and no actor header;
 * - otherwise the bearer alone, as before. A backend under
 *   IDENTITY_MODE=strict refuses that, and logs it below strict. */
const credentialHeaders = (
  user: Caller,
  method: string,
  url: URL,
  mounted = false,
  plainActor = true,
): Record<string, string> => {
  const requestId = requestScope.getStore()?.requestId
  const hop: Record<string, string> = requestId
    ? { 'x-request-id': requestId }
    : {}
  const aud = backendAudience(mounted)
  const caller = user ?? callerOf()
  const assertion = mintActorAssertion(
    caller,
    method,
    url,
    Date.now(),
    process.env,
    aud,
  )
  if (assertion)
    return {
      'x-service-token': secretValue('SERVICE_TOKEN'),
      ...actorHeaders(user),
      [ACTOR_ASSERTION_HEADER]: assertion,
      ...hop,
    }
  // Only a call with nobody behind it is the service's: an operator whose
  // assertion could not be minted (no actor key, the dev fixture) keeps the
  // bearer path below, never borrows the service identity.
  const service = caller ? undefined : mintServiceAssertion(method, url, aud)
  if (service) return { [SERVICE_ASSERTION_HEADER]: service, ...hop }
  return {
    'x-service-token': secretValue('SERVICE_TOKEN'),
    ...(plainActor ? actorHeaders(user) : {}),
    ...hop,
  }
}

/** One call to the Rust tier, GET or POST, mounted or not.
 *
 * 404 is the only status that becomes a null: it is what a detail endpoint
 * answers when nothing carries the id, and the page types all say "null".
 * A caller for whom a 404 is a refusal rather than an absence passes
 * `missing: 'throw'` and gets the `missing` ApiError instead (dash#557: a
 * share-link write on a run that is not the caller's answered 404, became
 * null, and was dereferenced as "null is not an object"). `postValue` does
 * that for every write whose answer is read.
 * Everything else — a socket error, a DNS failure, the timeout, any other
 * non-2xx — throws. That is the whole point: an analysis list that renders
 * empty because the backend was down reads as "no analyses", and an
 * operator cannot tell that from a quiet fleet. */
async function request<T>(
  endpoint: string,
  path: string,
  opts: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    search?: SearchParams
    body?: unknown
    mounted?: boolean
    user?: Caller
    missing?: 'null' | 'throw'
    /** Statuses that are the backend refusing this input, with its reason. */
    refused?: number[]
    /** Send an empty value as `key=` rather than leaving it out. */
    keepEmpty?: boolean
  },
): Promise<T | null> {
  const url = backendURL(
    path,
    endpoint,
    opts.mounted,
    opts.search,
    opts.keepEmpty,
  )
  let response: Response
  try {
    response = await limited(endpoint, () =>
      backendFetch(url.href, {
        method: opts.method,
        // Only a request that carries a body declares a content type: a
        // bodyless PUT/PATCH declares none, so the tier is not invited to
        // reject an empty body against a header that promised JSON.
        headers: {
          ...(opts.body === undefined
            ? {}
            : { 'content-type': 'application/json' }),
          ...credentialHeaders(opts.user, opts.method, url, opts.mounted),
        },
        ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    )
  } catch (error) {
    // Shed by the limiter: already the right refusal.
    if (error instanceof ApiError) throw error
    // Unreachable, refused, or past TIMEOUT_MS. The backend's own words are
    // not available and ours would carry nothing an operator can act on.
    throw new ApiError('unavailable', endpoint, { backendUnreachable: true })
  }
  if (response.status === 404 && opts.missing !== 'throw') return null
  if (!response.ok) {
    const retryAfter = retryAfterSeconds(response.headers.get('retry-after'))
    throw new ApiError(
      response.status === 404
        ? 'missing'
        : opts.refused?.includes(response.status)
          ? 'invalid'
          : kindOf(response.status),
      endpoint,
      {
        ...(retryAfter ? { retryAfter } : {}),
        ...(await detailOf(response)),
      },
    )
  }
  // 204 and an empty 200 carry nothing; the writes that answer `Json(doc)`
  // are read back by the page from its own reload.
  const text = await response.text().catch(() => '')
  return text ? (JSON.parse(text) as T) : null
}

/** POST to the Rust tier, for a write whose answer the caller does not need
 * (or checks itself for null: a 404 or an empty body). */
const post = async <T>(
  endpoint: string,
  path: string,
  body: unknown,
  opts: { mounted?: boolean; user?: Caller } = {},
): Promise<T> => {
  const answer = await request<T>(endpoint, path, {
    method: 'POST',
    body,
    ...opts,
  })
  return answer as T
}

/** POST for a write whose answer is read (dash#557). A 404 is the `missing`
 * refusal (the record is gone, or not the caller's), and an empty 2xx body
 * is the backend misbehaving, said as such: neither becomes a null that the
 * caller then reads a field off ("null is not an object"). */
const postValue = async <T>(
  endpoint: string,
  path: string,
  body: unknown,
  opts: { mounted?: boolean; user?: Caller; refused?: number[] } = {},
): Promise<T> => {
  const answer = await request<T>(endpoint, path, {
    method: 'POST',
    body,
    ...opts,
    missing: 'throw',
  })
  if (answer === null)
    throw new ApiError('unavailable', endpoint, {
      detail: 'the backend answered with no body',
    })
  return answer
}

/** The one call this module makes for a body it does not parse: the live
 * event stream (#82).
 *
 * `request()` is unusable here and stays that way. It reads the body as text
 * and JSON-parses it — a stream never ends, so `response.text()` never
 * settles; it turns a 404 into `null`, whereas a stream's status decides
 * whether the browser opens it at all; and it arms `AbortSignal.timeout`,
 * which would cut a stream that is long-lived by design. (The brief's note
 * that the seam already has a `raw()` helper for binary bodies does not
 * hold: there is no `raw()` in this module — every call here is JSON. So
 * this is the second function rather than a reuse.)
 *
 * What it does share with `request()` is the base URL and the one place the
 * token is attached, so neither can drift. Two deliberate differences: it is
 * NOT mounted (no sandbox/ghidra/github spool answers the live stream, so the
 * mounted instance would gain nothing), and it sends no plain actor headers — its one
 * caller is the fleet-wide feed, not an operator action to attribute. It does
 * carry the signed assertion when the stream runs inside a request's scope
 * and a key is configured, so a backend in `enforce` still knows the reader;
 * outside one it is signed with this tier's own service identity (APIARY#4424).  Nothing
 * is buffered and nothing is re-encoded: the upstream body is handed back as-is,
 * so the connection
 * closes when the client goes away and a frame is never held waiting on the
 * next one. `signal` is the caller's — the request's own abort, which is how
 * a disconnect upstream stops the poller rather than leaking it. */
async function stream(
  endpoint: string,
  path: string,
  signal: AbortSignal,
  user?: Caller,
): Promise<Response> {
  const url = backendURL(path, endpoint)
  let response: Response
  try {
    // APIARY#4424: the signed-in reader's own assertion, so the backend gives
    // an admin the full feed and a viewer the redacted one. Never the plain
    // actor headers without it: the backend refuses an actor claim with no
    // assertion, which would cut the feed instead of degrading it.
    response = await backendFetch(url.href, {
      headers: credentialHeaders(user, 'GET', url, false, false),
      signal,
    })
  } catch {
    // Unreachable or refused. The upstream sent no status, so there is none
    // to pass through — same ApiError the JSON path raises, which the route
    // turns into its own 502.
    throw new ApiError('unavailable', endpoint)
  }
  // A refusal is passed up as-is (the route renders the status); a 200 with
  // no body is not a stream, and EventSource would hang on it forever.
  if (!response.ok || !response.body)
    throw new ApiError(
      kindOf(response.status),
      endpoint,
      await detailOf(response),
    )
  return response
}

/** The tier's plain-text refusal, when it sent one. Never the request: an
 * echoed URL would put the query — and any token a proxy appended to it —
 * into an error that reaches the page and the log. */
async function detailOf(response: Response): Promise<{ detail?: string }> {
  const body = (await response.text().catch(() => '')).trim()
  return body ? { detail: body.slice(0, 200) } : {}
}

/** The page's event list, off one wire page. */
const paged = (wire: {
  total: number
  pageable?: number
  offset: number
  rows: EventRow[]
}): Paged<HoneypotEvent> => ({
  total: wire.total,
  pageable: wire.pageable,
  // events.rs clamps the requested offset to 10_000 - size, so paging must
  // follow the offset the response reports rather than the one asked for.
  offset: wire.offset,
  rows: wire.rows.map(pageEvent),
})

/** One page of a store list: its query, and the answer as the page shows it. */
const storeSlice = (page: PageRequest = {}) => ({
  offset: page.offset ?? 0,
  size: page.limit ?? 100,
})
const storePaged = <TRow, T>(
  wire: {
    total: number
    pageable?: number
    offset?: number
    rows: TRow[]
  } | null,
  rows: T[],
): Paged<T> => ({
  total: wire?.total ?? 0,
  pageable: wire?.pageable,
  offset: wire?.offset ?? 0,
  rows,
})

// ---- the page fields an event row does not carry -----------------------------

/** `type`, read off the sensor's own event name — the same input the
 * sensor specs classify. The values are the literals the backend's own
 * canonicalizer fixtures and its DISCONNECT filter use; `pivots.alert`
 * (a Suricata signature, read off the wire) makes a row an IDS alert.
 * Everything else falls to `connection`, the least specific kind a honeypot
 * row can be certain of (see `pageEvent`). */
const TYPE_OF_EVENT: Record<string, EventType> = {
  'cowrie.login.failed': 'login.failed',
  'cowrie.login.success': 'login.success',
  'cowrie.command.input': 'command.input',
  'cowrie.command.failed': 'command.input',
  'cowrie.command.success': 'command.input',
  'cowrie.session.input': 'command.input',
  'cowrie.file.download': 'file.download',
  'cowrie.session.connect': 'connection',
  'cowrie.session.closed': 'connection',
  connect: 'connection',
  disconnect: 'connection',
  listening: 'connection',
  https_listening: 'connection',
  login: 'login.failed',
  auth_attempt: 'login.failed',
  command: 'command.input',
  get: 'http.request',
  post: 'http.request',
  http_request: 'http.request',
}

/** The sensor's own event name, which each sensor writes under its own key:
 * `cowrie.command.input`, `command`, `connect`, … */
function eventNameOf(row: EventRow): string {
  const hp = row.record.honeypot ?? {}
  const name = hp.eventid ?? hp.event
  return typeof name === 'string' ? name : ''
}

/** The row's normalized `kind` (APIARY#3561) → the page's event type. A
 * login is the one kind the page splits further: the sensor's own name says
 * whether it succeeded, and a login it does not name as a success is read as
 * failed, as the legacy mapping did. */
function typeOfKind(kind: EventKindWire, name: string): EventType {
  switch (kind) {
    case 'login': {
      const named = TYPE_OF_EVENT[name]
      return named === 'login.success' ||
        /\.success$|^login_success$/.test(name)
        ? 'login.success'
        : 'login.failed'
    }
    case 'command':
      return 'command.input'
    case 'download':
      return 'file.download'
    case 'http':
      return 'http.request'
    case 'alert':
      return 'ids.alert'
    case 'connection':
      return 'connection'
  }
}

/** The three page fields `toHoneypotEvent` deliberately omits (EventRowGap),
 * because the row carries no value for them. They are filled here, at the
 * seam, because the seam's signatures are the page types:
 *
 * - `type` — the backend's own `kind` when the row carries one (APIARY#3561),
 *   refined by the event name for a login. Without a kind (an older backend,
 *   or a name the backend does not map) it is classified off the sensor's
 *   own event name above, or `ids.alert` when the row carries a Suricata
 *   alert. A name outside `TYPE_OF_EVENT` falls to `connection`: every row
 *   is a connection to a sensor, and that is the one kind it is certain of.
 * - `eventName` — the sensor's own event name, verbatim.
 * - `organization` — not on the row, so not set. Absent, never `''`.
 */
function pageEvent(row: EventRow): HoneypotEvent {
  const name = eventNameOf(row)
  // Typed as exactly the gap the row cannot fill, so a renamed page field
  // fails the compiler here rather than reaching a page undefined.
  const gap: Omit<Pick<HoneypotEvent, EventRowGap>, 'organization'> = {
    type: row.kind
      ? typeOfKind(row.kind, name)
      : row.pivots.alert
        ? 'ids.alert'
        : (TYPE_OF_EVENT[name] ?? 'connection'),
    eventName: name,
  }
  // The one cast in this module, and the compiler forces it:
  // `Omit<HoneypotEvent, EventRowGap>` is structurally vacuous, because
  // HoneypotEvent carries a `Record<string, unknown>` index signature — so
  // `keyof` is `string | number`, `Omit` has nothing to subtract, and the
  // spread above typechecks as a bag of unknowns rather than an event. The
  // fields are genuinely all present; only the omission's promise of which
  // ones cannot be expressed. `organization` is left off: absent, not
  // empty, as toHoneypotEvent does throughout.
  return { ...toHoneypotEvent(row), ...gap } as HoneypotEvent
}

// ---- the tools slice: canarytokens and bait credentials --------------------

/** GET /api/v1/canarytokens/page (#578): the mintable types, the newest
 * tokens (the store's default page of 25) and the last year's firings,
 * shaped by the backend. */
const getCanarytokens: Backend['getCanarytokens'] = async () =>
  (await get<Awaited<ReturnType<Backend['getCanarytokens']>>>(
    'getCanarytokens',
    '/api/v1/canarytokens/page',
  )) ?? { types: [], tokens: [], triggers: [] }

/** APIARY#4474, #4475: one token and the three changes to it; the backend's
 * answers are handed on as they are. */
const canaryPath = (id: string) =>
  `/api/v1/canarytokens/${encodeURIComponent(id)}`

const getCanarytoken: Backend['getCanarytoken'] = (id) =>
  get<CanaryDetail>('getCanarytoken', canaryPath(id), {}, { user: callerOf() })

const placeCanarytoken: Backend['placeCanarytoken'] = async (id, place) => {
  await guardReadOnly('placeCanarytoken')
  return postValue<{ changed: boolean }>(
    'placeCanarytoken',
    `${canaryPath(id)}/placements`,
    place,
  )
}

const unplaceCanarytoken: Backend['unplaceCanarytoken'] = async (
  id,
  placementId,
) => {
  await guardReadOnly('unplaceCanarytoken')
  return postValue<{ changed: boolean }>(
    'unplaceCanarytoken',
    `${canaryPath(id)}/placements/${encodeURIComponent(placementId)}/remove`,
    {},
  )
}

const retireCanarytoken: Backend['retireCanarytoken'] = async (id, reason) => {
  await guardReadOnly('retireCanarytoken')
  const wire = await postValue<CreatedCanarytokenWire>(
    'retireCanarytoken',
    `${canaryPath(id)}/retire`,
    { reason },
  )
  return createdCanarytoken(wire)
}

/** POST /api/v1/canarytokens (canarytokens.rs `create`, L154).
 *
 * `created_by` is the signed-in operator's OIDC username (#256), the same value
 * `x-actor-username` and the signed assertion carry, read off `callerOf()` the
 * way `actorHeaders` reads it, so `log` mode sees no mismatch. A caller with
 * no known username sends a blank value, as before. The Rust tier has no session
 * concept, so `canarytokens.rs CreateBody.created_by` is a field this tier
 * fills from the session it already resolved — never from client input.
 *
 * A web image (`requires_upload`) travels as base64 in the body: the handler
 * decodes `file_base64` and 400s without it (canarytokens.rs:178-180). The
 * bytes are checked here, before any fetch, against the same limits the
 * handler enforces (8 MiB decoded, an image type), so a bad upload is refused
 * by this tier and never reaches the backend. */
const createCanarytoken: Backend['createCanarytoken'] = async (input) => {
  // The backend checks the image (base64, name, type, size and bytes; #578).
  await guardReadOnly('createCanarytoken')
  const wire = await postValue<CreatedCanarytokenWire>(
    'createCanarytoken',
    '/api/v1/canarytokens',
    {
      token_type: input.type,
      memo: input.memo,
      created_by: sessionIdentityOf(callerOf())?.username ?? '',
      ...(input.replaces ? { replaces: input.replaces } : {}),
      ...(input.snippet
        ? { include_text_snippet: true, text_snippet: input.snippet }
        : {}),
      ...(input.image
        ? {
            file_base64: input.image.base64,
            file_name: input.image.name,
            file_content_type: input.image.contentType,
          }
        : {}),
    },
  )
  return createdCanarytoken(wire)
}

/** GET /api/v1/credentials joined with GET /api/v1/canarytokens — the record
 * list, and the tokens a credential may be linked to.
 *
 * `targets` is NOT read: `create` accepts exactly one implant target,
 * `cowrie_honeyfs`, and refuses anything else with a 400 (credentials.rs:157).
 * There is no listing endpoint, so the fixed target is returned rather than
 * invented from the sensors the page would otherwise list — a picker offering
 * a target the backend rejects is worse than a picker offering one.
 *
 * The endpoint's failure signal is a 200, not a status: an Elasticsearch
 * outage comes back `{"available": false, "error": …, "credentials": []}`
 * (credentials.rs:99-116). `get()` hands that body back as a success, so
 * without the check below the page renders "no credentials" for an outage —
 * and an empty list reads as "we have none", which is how an outage stays
 * invisible. So `available: false` throws, and the page's existing
 * error-with-retry state renders instead. An empty `credentials` WITH
 * `available: true` is the real answer and still returns []. */
/** GET /api/v1/credentials/page (#578): the bait credentials, the
 * canarytokens and the plant targets, shaped by the backend (administrators
 * only, there and in authorize). */
const getCredentials: Backend['getCredentials'] = async () =>
  (await get<Awaited<ReturnType<Backend['getCredentials']>>>(
    'getCredentials',
    '/api/v1/credentials/page',
  )) ?? { credentials: [], tokens: [], targets: [CREDENTIAL_TARGET] }

/** The one implant target `credentials.rs` implements (L157, and the
 * `target` default at L176). Not a page setting: the backend refuses
 * anything else, so the picker offers this or nothing. */
const CREDENTIAL_TARGET = 'cowrie_honeyfs'

/** POST /api/v1/credentials (credentials.rs `create`, L150). The actor rides
 * in the BODY, not a header: `CreateBody` takes `actor_subject` /
 * `actor_username` (L126-127) and stamps them into `created_by` and the audit
 * record. Admin-only, enforced by `authorize` before this runs.
 *
 * An empty `template` is left empty so the backend applies its own
 * `DEFAULT_CONTENT_TEMPLATE` (credentials.rs:191) rather than this tier
 * hard-coding a second copy of the same string. */
const provisionCredential: Backend['provisionCredential'] = async (input) => {
  await guardReadOnly('provisionCredential')
  const { subject, username } = await sessionOf()
  const wire = await postValue<CredentialRecordWire>(
    'provisionCredential',
    '/api/v1/credentials',
    {
      path: input.path,
      username: input.username,
      password: input.password,
      memo: input.memo,
      target: input.target || CREDENTIAL_TARGET,
      ...(input.template ? { content_template: input.template } : {}),
      actor_subject: subject,
      actor_username: username,
    },
  )
  return baitCredential(wire)
}

/** POST /api/v1/credentials/{id}/rotate and .../link-token.
 *
 * GAP: both handlers answer the full record (credentials.rs `rotate` L322,
 * `link_token` L373) while the page's seam returns `void` for both — so the
 * returned password and `linked_token_id` are dropped here, and the page
 * re-reads the credential after the write. A
 * generated password (empty `password` in, generated by the backend) is
 * therefore visible on the page only after that re-read.
 *
 * `rotate` takes an OPTIONAL body (credentials.rs L270 `Option<Json<RotateBody>>`),
 * so an empty password is sent as a body with an empty field rather than as
 * no body at all — both spell the same thing to the handler, and the body
 * keeps `content-type` honest. */
const rotateCredential: Backend['rotateCredential'] = async (id, password) => {
  await guardReadOnly('rotateCredential')
  const { subject, username } = await sessionOf()
  await post<CredentialRecordWire>(
    'rotateCredential',
    `/api/v1/credentials/${encodeURIComponent(id)}/rotate`,
    {
      ...(password ? { password } : {}),
      actor_subject: subject,
      actor_username: username,
    },
  )
}

const linkCredentialToken: Backend['linkCredentialToken'] = async (
  id,
  tokenId,
) => {
  await guardReadOnly('linkCredentialToken')
  const { subject, username } = await sessionOf()
  // "" is how the handler unlinks (credentials.rs L353-360): it trims the
  // field, and an empty token_id skips the existence check and stores "".
  await post<CredentialRecordWire>(
    'linkCredentialToken',
    `/api/v1/credentials/${encodeURIComponent(id)}/link-token`,
    {
      token_id: tokenId ?? '',
      actor_subject: subject,
      actor_username: username,
    },
  )
}

// ---- the settings slice -----------------------------------------------------

/** The session behind the request's cookie, read once per call and used for
 * both facts this slice needs from it: the identity the pages render
 * (`SettingsData.user`) and the SUBJECT the wire attributes writes to.
 *
 * `SessionUser` carries a display name and an email but no subject — the
 * subject lives one layer down, in the session record (src/server/session.ts
 * `Session.sub`). The Rust tier has no session concept: it takes
 * `actor_subject` / `actor_username` as params or body fields on the stated
 * trust model that this process is the only caller and the service token
 * gates it (preferences.rs's module doc, config.rs `ActorQuery`). So the
 * store is read here rather than a subject being invented; a store that does
 * not answer yields empty actor fields, which records a blank actor — worse
 * than no attribution, never worse than a fabricated one.
 *
 * The queries take no caller argument (their signatures are the contract), so
 * this re-resolves the session the funnel already resolved. One extra store
 * read on the slice's writes, against correctness we would otherwise have to
 * fake. */
async function sessionOf(): Promise<{
  user: SessionUser | null
  subject: string
  username: string
}> {
  try {
    const [{ getRequest }, { sessions, sidFrom }, { userOf }] =
      await Promise.all([
        import('@tanstack/react-start/server'),
        import('#/server/session'),
        import('#/server/identity'),
      ])
    const session = await sessions.get(sidFrom(getRequest()))
    return session
      ? {
          user: userOf(session),
          subject: session.sub,
          username: session.username,
        }
      : { user: null, subject: '', username: '' }
  } catch {
    return { user: null, subject: '', username: '' }
  }
}

/** The nine documents `getSettings` reads, fanned out as one page.
 *
 * One failing leg fails the whole read rather than handing the page a
 * half-built `SettingsData`: an admin panel built from partly-dead stores
 * lies worse than a missing one, and a silently-defaulted `revision: 0` is
 * worse still — it is a real baseline that every later save then conflicts
 * against, blaming a concurrent editor who never existed. The canonical
 * frontend draws the same line (frontend-next `fetchAdminData`, #2311), so
 * this is `Promise.all` and the rejection is the `ApiError` the page's error
 * boundary already tells apart.
 *
 * `/api/v1/preferences` is not among the nine: it is per-subject, and it is
 * the eighth leg here only through `storedPreferencesWire`, the read
 * `getPreferences` and `savePreferences` share. */
/** GET /api/v1/settings/page (#578): the dialog's nine reads, composed by the
 * backend (config, users, the admin-only config history, the newest 100 audit
 * events, services, reporter, storage, report templates and the operator's
 * stored preferences). A part the backend could not read is null. */
type SettingsPageWire = {
  config: ConfigWire | null
  users: UsersWire | null
  history: ConfigHistoryWire | null
  audit: AuditWire | null
  services: ServicesWire | null
  reporter: ReporterStatsWire | null
  storage: StorageWire | null
  templates: ReportTemplatesWire | null
  preferences: PreferencesWire | null
}
const getSettings: Backend['getSettings'] = async (parts) => {
  const session = await sessionOf()
  const page = await get<Partial<SettingsPageWire>>(
    'getSettings',
    '/api/v1/settings/page',
    // A backend from before the selector ignores it and answers every part.
    parts
      ? { parts: parts.join(',') }
      : session.subject
        ? {
            ...preferencesQuery(session.subject, {
              username: session.username,
              role: session.user?.roles[0],
            }),
          }
        : {},
  )
  const config = page?.config ?? null
  const users = page?.users ?? null
  const history = page?.history ?? null
  const audit = page?.audit ?? null
  const services = page?.services ?? null
  const reporter = page?.reporter ?? null
  const storage = page?.storage ?? null
  const templates = page?.templates ?? null
  const stored = page?.preferences?.preferences ?? DEFAULT_PREFERENCES_WIRE
  return settingsData({
    // The signed-in operator. The wire has no session, so it comes from the
    // one this process holds, so the identity panel names who is signed in.
    user: session.user ?? ANONYMOUS_USER,
    config: config ?? { revision: 0, payload: {} },
    templates: reportTemplates(templates ?? { templates: [], elements: [] })
      .templates,
    users: users ?? { users: [] },
    // The signed-in operator's stored document, the same read `getPreferences`
    // makes. The dialog seeds its form from this, and `savePreferences` diffs
    // against it, so a save after this read sends only the changed keys.
    preferences: stored,
    services: services ?? { available: false, services: [] },
    history: history ?? { entries: [] },
    audit: audit ?? { events: [] },
    reporter: reporter ?? { available: false },
    storage: storage ?? {
      cluster_status: 'unreachable',
      index_count: 0,
      doc_count: 0,
      store_bytes: 0,
    },
  })
}

/** GET /api/v1/preferences for the signed-in operator.
 *
 * A PUBLIC_QUERY (authorize.ts:9): the root loader resolves it on every
 * navigation, the sign-in pages included. Before sign-in there is no
 * subject, and the wire answers an empty one with a 400 — so a caller with
 * no session gets the backend's own `default_preferences` without a call,
 * and the sign-in page renders exactly as a fresh operator's would. Once
 * signed in, the subject comes from the session record (`sessionOf`), and
 * the first read projects the operator into the preferences store. */
const getPreferences: Backend['getPreferences'] = async () =>
  preferences(await storedPreferencesWire(await sessionOf(), 'getPreferences'))

/** The signed-in operator's stored preferences document, as the wire has it:
 * the one baseline `getPreferences`, `getSettings` and `savePreferences` all
 * read, so they cannot disagree about what is stored.
 *
 * No subject answers the backend defaults without a call (the wire 400s an
 * empty subject). A stored document the wire does not have (null) answers
 * the same defaults, as a first-time operator's would. Any other failure
 * throws, through `get`. */
async function storedPreferencesWire(
  session: Awaited<ReturnType<typeof sessionOf>>,
  endpoint: string,
): Promise<PreferencesDocWire> {
  if (!session.subject) return DEFAULT_PREFERENCES_WIRE
  const wire = await get<PreferencesWire>(endpoint, '/api/v1/preferences', {
    ...preferencesQuery(session.subject, {
      username: session.username,
      role: session.user?.roles[0],
    }),
  })
  return wire ? wire.preferences : DEFAULT_PREFERENCES_WIRE
}

/** The page fields that differ from the stored document's page form. The
 * page hands over its whole `Preferences`, so the diff is what says which
 * fields the operator changed; `preferencesPatch` then drops the page-only
 * fields (`notifyCanary`, `mapBasemap`) so they never reach the wire. */
const changedPreferences = (
  next: Preferences,
  stored: Preferences,
): Partial<Preferences> => {
  const changed: Partial<Preferences> = {}
  for (const key of Object.keys(next) as Array<keyof Preferences>)
    if (next[key] !== stored[key]) Object.assign(changed, { [key]: next[key] })
  return changed
}

/** PUT /api/v1/preferences for the signed-in operator, carrying only the
 * fields that changed against the stored document.
 *
 * The stored document is read first, because the PUT merges a
 * `deny_unknown_fields` patch: a full-page send would overwrite every field
 * the operator did not touch with whatever the page holds, and would 400 on
 * `notifyCanary`. An unchanged save makes no PUT. No session is `expired`,
 * the same as the sign-in flow expects of a write it cannot attribute. */
const savePreferences: Backend['savePreferences'] = async (next) => {
  const session = await sessionOf()
  if (!session.subject) throw new ApiError('expired', 'savePreferences')
  const patch = preferencesPatch(
    changedPreferences(
      next,
      preferences(await storedPreferencesWire(session, 'savePreferences')),
    ),
  )
  if (Object.keys(patch).length === 0) return
  await request<PreferencesWire>('savePreferences', '/api/v1/preferences', {
    method: 'PUT',
    body: preferencesWriteBody(session.subject, patch, session.username),
  })
}

/** What the identity panel shows for a caller no session resolved: a call
 * that reached here has no session at all, and saying so beats borrowing a
 * name. */
const ANONYMOUS_USER: SessionUser = { name: '—', email: '', roles: [] }

/** `GET /api/v1/config` for the shell: the presentation and behavior blocks
 * every page renders with.
 *
 * `links` has no endpoint — that is canonical's finding, verified rather
 * than assumed: frontend-next builds all three from its own process
 * environment (`fetchInvestigationConfig`, events.tsx), an explicit
 * `KIBANA_PUBLIC_URL` / `EVEBOX_PUBLIC_URL` / `ARKIME_PUBLIC_URL` winning
 * outright over `https://{tool}.{HONEYPOT_DOMAIN}`. Deployment config, not
 * telemetry, so it is read from the environment here too. A tool that is
 * neither configured nor derivable is left out rather than guessed at.
 * Kibana is also left out unless the backend says this account gets in.
 *
 * `accountConsole` stays absent: canonical derives it from the OIDC issuer
 * (oidc.server.ts `accountConsoleActions`) and this tier has no issuer
 * configuration — `OIDC_DISABLED` is a yes/no, not a URL. An absent link is
 * a missing button, never a wrong one. */
const getShellConfig: Backend['getShellConfig'] = async () => {
  const wire = await get<ConfigWire>('getShellConfig', '/api/v1/config')
  return {
    ...shellConfig(
      wire ?? { revision: 0, payload: {} },
      deploymentLinks(wire?.kibana_access === true),
    ),
    map: mapTiles(),
  }
}

function deploymentLinks(
  kibanaAccess: boolean,
  env: NodeJS.ProcessEnv = process.env,
): ShellConfig['links'] {
  const domain = (env.HONEYPOT_DOMAIN ?? '').trim().replace(/\.+$/, '')
  const base = (tool: string, explicit: string | undefined) => {
    const trimmed = (explicit ?? '').trim()
    return trimmed || (domain ? `https://${tool}.${domain}` : '')
  }
  const kibana = kibanaAccess ? base('kibana', env.KIBANA_PUBLIC_URL) : ''
  const evebox = base('evebox', env.EVEBOX_PUBLIC_URL)
  const arkime = base('arkime', env.ARKIME_PUBLIC_URL)
  return {
    ...(kibana ? { kibana } : {}),
    ...(evebox ? { evebox } : {}),
    ...(arkime ? { arkime } : {}),
  }
}

/** POST /api/v1/config/validate — the persist-nothing preview the debounced
 * editor asks for. A refused section is a 200 carrying `problems`, which is
 * a result and not an error; only an unreachable validator throws, and the
 * page treats that as "no preview" (its save still decides). */
const validateConfig: Backend['validateConfig'] = async (
  section,
  value,
  fields,
) => {
  // The validator refuses an empty patch; nothing to send is nothing to fix.
  const body = configValidateBody(section, value, fields)
  if (
    Object.keys(Object.values(body)[0] as Record<string, unknown>).length === 0
  )
    return {}
  const wire = await request<ConfigValidateWire>(
    'validateConfig',
    '/api/v1/config/validate',
    { method: 'POST', body },
  )
  return configProblems(wire ?? { ok: true, problems: [] })
}

/** PUT /api/v1/config/{section} (or `/presentation`, which is the same
 * handler on its own route) — one section, replaced whole, since the handler
 * assigns `doc.payload[key] = value` rather than merging.
 *
 * No `If-Match`: the optimistic-concurrency precondition is optional, and
 * config.rs's absent-header path is explicitly the last-write-wins one. The
 * page's signature carries no revision to check against, and inventing one
 * would make every save a conflict check the UI has no state to resolve.
 * A 409 therefore cannot arise, and a validation refusal cannot either:
 * `put_config_field` stores whatever it is given and the validator only runs
 * on the separate `/config/validate` route — so a refusal here is a genuine
 * fault, and it is thrown rather than dressed up as a per-field problem the
 * page would show against the wrong field. */
const saveConfigSection: Backend['saveConfigSection'] = async (
  section,
  value,
  fields,
) => {
  await guardReadOnly('saveConfigSection')
  const { subject, username } = await sessionOf()
  const path = configSectionPath(section)
  const wire = await request<ConfigWire>(
    'saveConfigSection',
    `/api/v1/config/${path}`,
    {
      method: 'PUT',
      search: { actor_subject: subject, actor_username: username },
      body: configSectionBody(section, value, fields),
    },
  )
  return { ok: true, revision: wire?.revision ?? 0 }
}

/** POST /api/v1/config/rollback. The wire's revision is an integer; the
 * page's history row renders it (the adapter's `id` is `String(revision)`,
 * and older links use `rev-41`). Both parse — the prefix is the page's own
 * decoration, not a wire key. Anything that is not a revision is refused
 * here rather than sent as one the backend would reject as negative
 * (config.rs `rollback` 400s `revision < 0`). */
const rollbackConfig: Backend['rollbackConfig'] = async (revisionId) => {
  await guardReadOnly('rollbackConfig')
  const revision = configRollbackBody(revisionId)
  if (!revision)
    throw new ApiError('invalid', 'rollbackConfig', {
      detail: `${revisionId} is not a revision`,
    })
  const { subject, username } = await sessionOf()
  await request<ConfigWire>('rollbackConfig', '/api/v1/config/rollback', {
    method: 'POST',
    body: { ...revision, actor_subject: subject, actor_username: username },
  })
}

/** POST /api/v1/services/{name}/{action}.
 *
 * This restarts containers — in a normal deployment, the very stack this
 * dashboard is served from. It is wired because it is what the operator
 * asked for and what canonical serves, admin-gated by `authorize`, and
 * a failure is the backend's own status rather than a swallowed one: the
 * handler answers 503 when the services adapter is unconfigured and 400 for
 * an action it does not accept, both of which reach the page as errors.
 * Enabling this anywhere non-disposable is a deployment decision, not a
 * code one. */
const runServiceAction: Backend['runServiceAction'] = async (name, action) => {
  await guardReadOnly('runServiceAction')
  const { subject, username } = await sessionOf()
  const wire = await request<ServiceActionWireResponse>(
    'runServiceAction',
    `/api/v1/services/${encodeURIComponent(name)}/${action}`,
    {
      method: 'POST',
      search: { actor_subject: subject, actor_username: username },
    },
  )
  if (wire && wire.ok === false)
    throw new ApiError('unavailable', 'runServiceAction', {
      detail: wire.error,
    })
}

/** GET /api/v1/mail/{id} — one document serves both the summary and the
 * detailed read. A 404 is the page's own "no message for this session",
 * which is an answer about the session rather than a failure. */
const getMail: Backend['getMail'] = async (sessionId) => {
  const wire = await get<MailWire>(
    'getMail',
    `/api/v1/mail/${encodeURIComponent(sessionId)}`,
  )
  return wire ? capturedMail(wire) : null
}

/** GET /api/v1/store/problem-reports — the allowlisted generic store
 * passthrough, which is where the list comes from: the Rust tier serves only
 * the POST and the PATCH under `/api/v1/problem-reports`, exactly as
 * canonical's own page reads them. `size` is the handler's own cap. */
const getProblemReports: Backend['getProblemReports'] = async (page) => {
  const wire = await get<ProblemReportsPageWire>(
    'getProblemReports',
    '/api/v1/store/problem-reports',
    { ...storeSlice(page), aggs: 'counts' },
  )
  return {
    ...storePaged(wire, wire ? problemReports(wire) : []),
    counts: wire?.counts ?? [],
  }
}

/** One report by its id, whichever page of the list it is on (#698). */
const getProblemReport: Backend['getProblemReport'] = async (id) => {
  const wire = await get<ProblemReportsPageWire>(
    'getProblemReport',
    '/api/v1/store/problem-reports',
    { size: 1, q: `id:"${id.replace(/["\\]/g, '\\$&')}"` },
  )
  return (wire && problemReports(wire).find((r) => r.id === id)) ?? null
}

/** POST /api/v1/problem-reports. The server redacts and truncates
 * everything here before it is stored — this is not a second redaction pass,
 * the trust boundary is on that side. */
const submitProblemReport: Backend['submitProblemReport'] = async (input) => {
  await guardReadOnly('submitProblemReport')
  const { subject, username } = await sessionOf()
  const wire = await request<ProblemReportCreatedWire>(
    'submitProblemReport',
    '/api/v1/problem-reports',
    {
      method: 'POST',
      search: { actor_subject: subject, actor_username: username },
      body: problemReportBody(input),
    },
  )
  return { id: wire?.id ?? '' }
}

/** PATCH /api/v1/problem-reports/{id} — 204, or a 404 for a report that is
 * not there. A status the store has no room for is folded to its wire
 * equivalent by the adapter, so the page's four statuses stay reachable. */
const setProblemStatus: Backend['setProblemStatus'] = async (id, status) => {
  await guardReadOnly('setProblemStatus')
  await request<null>(
    'setProblemStatus',
    `/api/v1/problem-reports/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: problemStatusPatch(status) },
  )
}

/** Read-only mode: a non-read write is refused with a 423 while
 * `behavior.read_only` is on.
 *
 * Nothing in the Rust tier enforces read-only at all: it is a dashboard
 * setting, not a backend guarantee, so this is where it holds. One config
 * read per write buys the 423.
 *
 * A query whose name IS a read is not guarded, and a query that is not
 * one is. `READ_ONLY_SKIP` is the one addition, because the name alone does
 * not say what the query does — `getMail` STARTS WITH `get` and would read as
 * a read, but it is the page's read of a capture; it needs no exemption and
 * gets none. What DOES need one is already listed: `saveConfigSection` and
 * `rollbackConfig` are how read-only gets turned off. */
async function guardReadOnly(name: string): Promise<void> {
  if (isRead(name) || READ_ONLY_EXEMPT.has(name)) return
  const wire = await get<ConfigWire>(name, '/api/v1/config')
  if (wire?.payload.behavior?.read_only) throw new ApiError('locked', name)
}

// ---- the three proxy routes (#82) -------------------------------------------

/** GET /api/v1/charts/{name} — one chart's payload, passed through.
 *
 * The allowlist is the caller's (`isChartName`, run before this is reached),
 * and it is exactly the Rust tier's own route table: all 21 names are axum
 * paths, 17 in charts.rs, 3 in kill_chain.rs (the sankey, the campaign
 * timeline and the ATT&CK grid) and 1 in fusion.rs (the fusion), each
 * compared name by name against its `#[utoipa::path]` attribute. So a chart
 * this list names does exist upstream — a name that did not would fail the
 * router with a 404, which `get()` maps to null and the route to 502, never
 * to a wrong or default payload.
 *
 * `search` is forwarded verbatim, as canonical forwards it
 * (`frontend-next/src/routes/api/chart.$name.ts`): `attacker-fusion` is the
 * only handler with a query extractor (fusion.rs:21 `FusionQuery { id }`),
 * and the rest take state alone, so an extra parameter is ignored rather
 * than rejected. Only `id` reaches a body — but the whole string is passed
 * because that is what the canonical proxy does, and a narrower one would
 * silently change behaviour for any future chart that takes a second param.
 *
 * `null` means the tier had no answer: 404 (no such route or attacker) and
 * any 5xx both land here, and the route turns both into its 502. */
export async function liveChart<TChart extends ChartName>(
  name: TChart,
  search: URLSearchParams,
): Promise<Charts[TChart] | null> {
  return get<Charts[TChart]>(
    `chart/${name}`,
    `/api/v1/charts/${name}`,
    Object.fromEntries(search),
  )
}

/** GET /api/v1/topology — the one slice the browser sees: `flow`.
 *
 * The endpoint answers the whole document (topology.rs:644
 * `TopologyResponse { generated_at, sensors, flow, stacks }`); canonical
 * serves `.flow` and drops the rest, and so does this, because
 * `/api/topology/flow` has always been that one graph and widening it would
 * put fleet hostnames and ports behind a path whose name promises a flow
 * graph. No query: `topology::topology` (topology.rs:698) takes no extractor
 * beyond state, and the graph is assembled per request from static tables.
 *
 * The wire shape is `FlowGraph { nodes: Vec<FlowNode>, links: Vec<FlowLink> }`
 * with `{name, layer}` and `{source, target}` (topology.rs:664-679) — already
 * the `FlowGraph` in `contracts/charts.ts`, so it passes through untouched. */
export async function liveTopologyFlow(): Promise<FlowGraph | null> {
  const wire = await get<TopologyWire>('topology/flow', '/api/v1/topology')
  return wire?.flow ?? null
}

/** GET /api/v1/live — the Rust tier's SSE stream, opened.
 *
 * The upstream emits `event: event` with `data:` set to an `events.rs`
 * `row_from_hit` document (live.rs:146-148). Neither is what this tier's
 * browser client reads: `src/data/getLiveStream.ts` registers only
 * `onmessage`, which fires for the unnamed default event, and every
 * consumer holds a `HoneypotEvent`, not a wire row. Canonical bridges the
 * same gap on the client instead (its lib/live.ts listens for the name
 * `event` and parses `EventRow` itself); here the browser client is already
 * written against this tier's own framing, so the route translates frames
 * as they pass — see its `translated`, and `liveRow` below for the mapping.
 * What this function returns is the upstream body untouched; the framing is
 * the route's business because the route owns the contract it serves. */
export async function openLiveStream(
  signal: AbortSignal,
  user?: Caller,
): Promise<Response> {
  return stream('live', '/api/v1/live', signal, user)
}

/** One wire row off the stream, as the page's event type.
 *
 * The stream's rows are built by `events::row_from_hit` (live.rs:115), the
 * same builder `/api/v1/events` uses, so a row off it maps through
 * `pageEvent` exactly as a row off the events list does — including the gap
 * fields the row cannot fill, which the browser would otherwise read as
 * undefined off a live frame while the very same event on the list renders.
 *
 * Exported (rather than `pageEvent` itself) because the route needs it per
 * frame: a stream translates a row at a time, not a page at a time. */
export const liveRow = pageEvent

// ---- the wire queries -------------------------------------------------------

// ---- the sources & correlation slice ---------------------------------------

/** GET /api/v1/sources?offset&size — the attack-sources list. The page does
 * not page this list (one loader, no paging control), so one full page is
 * asked for at the handler's own ceiling: `size` is bounded by
 * `min(offset + size, 1000)` (aggregates.rs L88) and the terms aggregation
 * it fills stops at the same 1000 buckets, so a smaller ask would only
 * shorten the list.
 *
 * The page's `mapPoints` is the OTHER endpoint (see `fetchMapPoints`): two
 * calls, joined here because the page reads one loader. */
/** GET /api/v1/sources/page (#578): the Attack sources page, filtered,
 * totalled and paged by the backend. The map is a read of its own (APIARY#4684),
 * so that no filter or page sends it again. */
const getSourcesPage: Backend['getSourcesPage'] = async (query) =>
  (await request<SourcesListPage>('getSourcesPage', '/api/v1/sources/page', {
    method: 'GET',
    search: {
      q: query.q?.trim() || undefined,
      page: query.page,
      size: query.size,
      tz: query.tz,
      view: 'rows',
    },
    user: callerOf(),
    missing: 'throw',
  }))!

const getSourcesGeography: Backend['getSourcesGeography'] = async (tz) =>
  (await request<SourcesGeography>(
    'getSourcesGeography',
    '/api/v1/sources/geography',
    { method: 'GET', search: { tz }, user: callerOf(), missing: 'throw' },
  ))!

/** GET /api/v1/attackers/page (#578): one page of attacker identities with
 * the store's real totals, every value written out by the backend. */
const getAttackersPage: Backend['getAttackersPage'] = async (query) =>
  (await request<AttackersPage>('getAttackersPage', '/api/v1/attackers/page', {
    method: 'GET',
    search: { page: query.page, size: query.size, tz: query.tz },
    user: callerOf(),
    missing: 'throw',
  }))!

/** GET /api/v1/payloads/page (#578): one page of the captured payloads,
 * filtered, counted and written out by the backend. */
const getPayloadsPage: Backend['getPayloadsPage'] = async (query) =>
  (await request<PayloadsListPage>('getPayloadsPage', '/api/v1/payloads/page', {
    method: 'GET',
    search: { ...query },
    user: callerOf(),
    missing: 'throw',
  }))!

/** GET /api/v1/campaigns and GET /api/v1/cred-reuse — the campaign list and
 * the credential-reuse edges, joined because the page reads one loader.
 *
 * `cred-reuse` is the slice's one bare-array read (correlations.rs L344), so
 * it is not paged and carries no envelope; a 200 with no body is the only
 * way it reads empty. */
const getNetworkCampaigns: Backend['getNetworkCampaigns'] = async () => {
  // GET /api/v1/campaigns/page (#578): the first 100 campaigns and, for an
  // administrator, the reused credential pairs (APIARY#3976; null for a viewer).
  const page = await get<{
    campaigns: CampaignPageWire | null
    cred_reuse: CredEdgeWire[] | null
  }>('getNetworkCampaigns', '/api/v1/campaigns/page')
  return {
    campaigns: networkCampaigns(page?.campaigns ?? { total: 0, rows: [] }),
    credReuse: credReuse(page?.cred_reuse ?? []),
  }
}

/** GET /api/v1/clusters?offset&size — one page of the attacker-cluster store. */
const getInfraClusters: Backend['getInfraClusters'] = async (page) => {
  const wire = await get<ClusterPageWire>(
    'getInfraClusters',
    '/api/v1/clusters',
    storeSlice(page),
  )
  return storePaged(wire, wire ? infraClusters(wire) : [])
}

/** GET /api/v1/exploits (APIARY#4076). */
const getExploits: Backend['getExploits'] = async (range = '30d') => {
  const wire = await get<ExploitsWire>('getExploits', '/api/v1/exploits', {
    range,
  })
  if (!wire) throw new ApiError('unavailable', 'getExploits')
  return exploits(wire)
}

/** GET /api/v1/kill-chain/page (#578): the page's ATT&CK coverage, tactic
 * flow and campaign timeline in one answer, shaped by the backend. */
const getKillChain: Backend['getKillChain'] = async (since) =>
  // The window the picker chose (APIARY#426); unset, the endpoint's own 48 hours.
  (await get<KillChainData>(
    'getKillChain',
    '/api/v1/kill-chain/page',
    since ? { since } : {},
  )) ?? EMPTY_KILL_CHAIN

const EMPTY_KILL_CHAIN: KillChainData = {
  tactics: [],
  coverage: [],
  flow: { nodes: [], links: [] },
  timeline: [],
}

/** GET /api/v1/investigate/ip/{ip}, joined with the two endpoints the page
 * renders beside it: /api/v1/ip-block/{ip} for the block badge, and the
 * attackers store for the `attackerId` link.
 *
 * Three documents, three questions, one page. The ip-block record is read
 * through the request's own `x-actor-username`, which ip_block.rs's read
 * path does not check but the page's permission model treats as the
 * operator's own view.
 *
 * `attackerId` is resolved by asking the store for the entity that
 * carries this address (`?ip=`, the store's own Lucene narrowing,
 * stores.rs L177), because no endpoint resolves an address to an entity id
 * directly. The page treats it as optional, so a store that holds none
 * simply leaves the link off. */
const getIpProfile: Backend['getIpProfile'] = async (ip) => {
  // GET /api/v1/investigate/ip/{ip}/page (#578): the profile, the block and
  // the attacker identity holding the address; 404 is nothing known.
  const page = await get<{
    profile: IpProfileWire
    block: IpBlockWire | null
    attacker_id: string | null
  }>('getIpProfile', `/api/v1/investigate/ip/${encodeURIComponent(ip)}/page`)
  if (!page) return null
  const wire = page.profile
  const record = page.block ? ipBlockRecord(page.block) : null
  return {
    ...ipProfile(wire),
    blocked: Boolean(record),
    ...(record ? { block: record } : {}),
    events: wire.events.map(pageEvent),
    ...(page.attacker_id ? { attackerId: page.attacker_id } : {}),
  }
}

/** POST /api/v1/ip-block — the block toggle, admin-only (authorize.ts:14),
 * enforced before the fetch by `liveQuery`, so no check is added here.
 *
 * Blocking sends an explicit `expires_days` (0 = permanent): the backend
 * refuses a block without one. Unblocking sends none. `actor` is bound
 * server-side and never sent from here.
 *
 * The returned record is dropped, exactly as `setAlertsAcknowledged` drops
 * its envelope, because the page re-reads the profile it came from. */
const setIpBlocked: Backend['setIpBlocked'] = async (
  ip,
  blocked,
  expiresDays,
) => {
  await guardReadOnly('setIpBlocked')
  await post(
    'setIpBlocked',
    '/api/v1/ip-block',
    setIpBlockBody(ip, blocked, expiresDays),
  )
}

/** GET /api/v1/investigate/cidr/{cidr} — a network's members, events and
 * breakdown. The `Correlation` the endpoint wraps is the whole answer;
 * `correlationGroup` folds its records into the page's `SourceGroup`.
 *
 * `{cidr}` carries a literal "/", which axum's router splits on the RAW
 * request target, so the path segment is percent-encoded (investigate.rs
 * L540) — the same encoding every link to `/networks/$cidr` already does.
 *
 * The campaign card on the page is the campaigns store read for this one
 * prefix (`?q=` is the store's own Lucene narrowing); a prefix the
 * correlator never scored has none, and the page says so rather than
 * inventing one. The network's own ASN/org/country come from its first
 * member's row: the correlation endpoint carries no address attributes, and
 * the address itself is public data already on the row. */
const getNetwork: Backend['getNetwork'] = async (cidr) => {
  const wire = await get<CidrCorrelationWire>(
    'getNetwork',
    `/api/v1/investigate/cidr/${encodeURIComponent(cidr)}`,
  )
  if (!wire) return null
  const events = wire.correlation.records.map(pageEvent)
  const group = correlationGroup(wire.correlation, events)
  if (!group.members.length) return null
  // Quoted: an unquoted `/` opens a Lucene regex, and the store answers
  // that with a 400 the gateway turns into a 502 for the whole page.
  const page = await get<CampaignPageWire>('getNetwork', '/api/v1/campaigns', {
    size: 100,
    q: `cidr:"${cidr}"`,
  })
  // `networkCampaigns` maps the store page, so the prefix's own campaign is
  // the first row or nothing: a store page that does not hold it is a
  // prefix the correlator never scored, and the page says so.
  const campaigns = networkCampaigns(page ?? { total: 0, rows: [] })
  const campaign = campaigns.find((row) => row.cidr === cidr)
  // `events` is non-empty here: a group with no member is the page's
  // not-found, returned above.
  const first = events.find((row) => row.asn || row.org) ?? events[0]
  // Absent attributes are left out of the entity, not carried as `undefined`.
  return {
    cidr,
    ...(first.asn ? { asn: first.asn } : {}),
    ...(first.org ? { org: first.org } : {}),
    ...(first.country ? { country: first.country } : {}),
    group,
    ...(campaign ? { campaign } : {}),
  }
}

/** GET /api/v1/investigate/identity/{id}/page (#644): the identity, its
 * group and shared signals as the backend folded them; 404 is no such
 * identity, the page's null. */
const getIdentity: Backend['getIdentity'] = async (id) => {
  const page = await get<IdentityPageWire>(
    'getIdentity',
    `/api/v1/investigate/identity/${encodeURIComponent(id)}/page`,
  )
  if (!page) return null
  return {
    identity: {
      ...attacker(page.identity),
      indicatorCounts: page.identity.indicator_counts,
    },
    group: foldedGroup(page),
    shared: page.shared,
  }
}

/** A group the backend folded (source_group.rs), with its rows mapped. The
 * events read does not cover the portbridge tunnel, so there are no tunnel
 * connections or OS guesses. */
const foldedGroup = (page: GroupPageWire): SourceGroup => ({
  ...page.group,
  members: sourceProfiles({ rows: page.group.members }),
  events: page.events.map(pageEvent),
  totalMatches: page.total,
  tunnelConnections: 0,
  tunnelOsGuesses: [],
})

type GroupPageWire = {
  events: EventRow[]
  total: number
  group: Omit<
    SourceGroup,
    | 'members'
    | 'events'
    | 'totalMatches'
    | 'tunnelConnections'
    | 'tunnelOsGuesses'
  > & { members: SourcesPageWire['rows'] }
}

type IdentityPageWire = GroupPageWire & {
  identity: IdentityDocWire & {
    indicator_counts: Record<IndicatorKind, number>
  }
  shared: SharedSignal[]
}

type AsnPageWire = GroupPageWire & {
  asn: string
  organization: string | null
}

/** The most values one `getIdentityIndicators` page returns. */
const INDICATOR_PAGE_MAX = 200

const INDICATOR_KINDS: readonly IndicatorKind[] = [
  'fingerprints',
  'payloads',
  'credentials',
  'sensors',
]

/** One page of an identity's indicator list (`kind`), filtered by a
 * case-insensitive substring. A kind this backend does not know is no page;
 * `limit` is clamped to INDICATOR_PAGE_MAX. */
const getIdentityIndicators: Backend['getIdentityIndicators'] = async (
  id,
  kind,
  offset,
  limit,
  query,
) => {
  if (!INDICATOR_KINDS.includes(kind)) return null
  const doc = await get<IdentityDocWire>(
    'getIdentityIndicators',
    `/api/v1/investigate/identity/${encodeURIComponent(id)}`,
  )
  if (!doc) return null
  const values = attacker(doc)[kind]
  const needle = query.trim().slice(0, 200).toLowerCase()
  const matching = needle
    ? values.filter((value) => value.toLowerCase().includes(needle))
    : values
  const size = Math.min(Math.max(1, Math.floor(limit) || 1), INDICATOR_PAGE_MAX)
  const start = Math.max(0, Math.floor(offset) || 0)
  const page: IdentityIndicatorPage = {
    total: matching.length,
    offset: start,
    limit: size,
    rows: matching.slice(start, start + size),
  }
  return page
}

/** GET /api/v1/investigate/asn/{id}/page (#644): the AS with its group as
 * the backend folded it. A 404 (no event from the AS) is the page's
 * not-found, as is a text that is no AS number, which is never sent. */
const getAsn: Backend['getAsn'] = async (id) => {
  const label = asLabel(id)
  if (!label) return null
  const page = await get<AsnPageWire>(
    'getAsn',
    `/api/v1/investigate/asn/${encodeURIComponent(label)}/page`,
  )
  if (!page) return null
  return {
    asn: page.asn,
    orgs: page.organization ? [page.organization] : [],
    group: foldedGroup(page),
  }
}

/** GET /api/v1/investigate/campaign/{id} (the campaigns-v1 document, id the
 * /24) and GET /api/v1/investigate/cidr/{cidr} (its correlation, the same
 * read the network page makes). The campaign document names no member
 * addresses, so the members are the distinct addresses of the correlation's
 * records (a floor on wide prefixes, see `correlationGroup`). A prefix with
 * no events in the window has no correlation: the group is empty rather than
 * invented. A 404 on the document is the page's null. */
const getCampaign: Backend['getCampaign'] = async (id) => {
  // GET /api/v1/campaigns/{id}/page (#578): the campaign, its block's
  // correlated rows, and the group and shared signals the backend folded
  // from them; 404 is no campaign.
  const page = await get<CampaignViewWire>(
    'getCampaign',
    `/api/v1/campaigns/${encodeURIComponent(id)}/page`,
  )
  if (!page) return null
  const events = page.events.map(pageEvent)
  return {
    campaign: networkCampaign(page.campaign),
    group: {
      ...page.group,
      events,
      totalMatches: page.correlation.total,
      tunnelConnections: page.correlation.tunnel_connections,
      tunnelOsGuesses: page.correlation.tunnel_os_guesses,
      sensors: page.correlation.sensors,
      sensorsTotal: page.correlation.sensors_total,
    },
    shared: page.shared,
  }
}

/** GET /api/v1/campaigns/{id}/page: the group as the backend folded it
 * (source_group.rs); the page adds the mapped events and the correlation's
 * own counts. */
type CampaignViewWire = {
  campaign: CampaignDocWire
  events: EventRow[]
  correlation: {
    total: number
    tunnel_connections: number
    tunnel_os_guesses: string[]
    sensors: CountRow[]
    sensors_total: number
  }
  group: Omit<
    SourceGroup,
    | 'events'
    | 'totalMatches'
    | 'tunnelConnections'
    | 'tunnelOsGuesses'
    | 'sensors'
    | 'sensorsTotal'
  >
  shared: SharedSignal[]
}

/** GET /api/v1/investigate/cluster?kind=&value= — the same endpoint
 * `resolveHash` asks, with the same question shape, so both go through one
 * fetch (`clusterCorrelation` below) rather than registering the path twice.
 *
 * A cluster kind the page knows but the backend does not — `credential` —
 * is a 400 upstream (`cluster_membership_filter`, investigate.rs L578), so
 * the page's not-found is the honest answer for it: no cluster document of
 * that kind exists either. A kind with fewer than two members is the
 * handler's own 404. */
const getCluster: Backend['getCluster'] = async (kind, value) => {
  const wire = await clusterCorrelation('getCluster', kind, value)
  if (!wire) return null
  const events = wire.correlation.records.map(pageEvent)
  const group = correlationGroup(wire.correlation, events)
  if (!group.members.length) return null
  return { kind: kind as ClusterEntity['kind'], value, group }
}

/** GET /api/v1/charts/attacker-fusion?id= — the identity page's "Why merged"
 * table. The backend's own per-category shared-value counts, which is
 * exactly what the page shows; a 404 is "no such entity", the
 * page's null. */
const getIdentityFusion: Backend['getIdentityFusion'] = async (id) => {
  const wire = await get<FusionWire>(
    'getIdentityFusion',
    '/api/v1/charts/attacker-fusion',
    { id },
  )
  return wire ? identityFusion(wire) : null
}

/** The IOC lookup's hash half: `GET /api/v1/investigate/cluster` with the
 * value as a fingerprint, which is the endpoint the cluster page reads too
 * — so it asks the SAME question through the same `clusterCorrelation`
 * helper rather than registering the path a second time.
 *
 * The page's three answers are kept in the page's order of confidence:
 * a payload whose hash is exactly the value, else the cluster whose
 * fingerprint (HASSH-prefixed or bare) is it, else not-found. A 200 whose
 * `value` came back different is a miss, not a hit: the endpoint matches
 * a term, and a term match on a normalized value is still the cluster's
 * value, not the operator's. */
const resolveHash: Backend['resolveHash'] = async (value) => {
  const wanted = value.toLowerCase().replace(/^hassh:/, '')
  for (const kind of ['payload', 'fingerprint']) {
    const wire = await clusterCorrelation('resolveHash', kind, value)
    if (
      wire?.correlation.total &&
      wire.value.toLowerCase().replace(/^hassh:/, '') === wanted
    )
      return { kind: 'cluster', clusterKind: wire.kind, value: wire.value }
  }
  return { kind: 'not-found', value }
}

/** The one investigate/cluster fetch, shared by the two page types that
 * need it. `kind` and `value` are SEPARATE query parameters on purpose
 * (investigate.rs L604): a value such as "AS15169 Google LLC" decodes
 * differently through a packed path segment than through a query string.
 * A 400 (a kind the membership filter does not know) is a 400 for this
 * page too, not a silent empty cluster. */
const clusterCorrelation = (
  endpoint: string,
  kind: string,
  value: string,
): Promise<ClusterCorrelationWire | null> =>
  get<ClusterCorrelationWire>(endpoint, '/api/v1/investigate/cluster', {
    kind,
    value,
  })

/** GET /api/v1/sensors/catalog. A terms aggregation over a 14-day window
 * (sensors.rs `catalog`, L428): a name, an event count and a last-seen, and
 * nothing about a sensor's identity. The page's `SensorSummary` is exactly
 * that pair, so this is the whole answer — `last_seen` has no field to land
 * in and is dropped rather than invented onto the summary. */
const getSensorCatalog: Backend['getSensorCatalog'] = async () =>
  sensorCatalog(
    (await get<SensorCatalogWire>(
      'getSensorCatalog',
      '/api/v1/sensors/catalog',
    )) ?? { window: '', sensors: [] },
  )

/** A sensor no add-on manifest describes. */
const NO_READING: SensorReading = { what: '', columns: [], artefacts: [] }

/** The shared page excludes the history loaded by the Events route. */
const getSensorDetail: Backend['getSensorDetail'] = async (id) => {
  const page = await get<{
    overview: SensorOverviewWire
    feed_state: string | null
    exposure: TopologySensorWire | null
    feed: SensorFeed | null
    exposure_view: TopologySensor | null
    about?: { kind: string; what: string }
    reading?: SensorReading
    sensors: string[]
  }>(
    'getSensorDetail',
    `/api/v1/sensors/${encodeURIComponent(id)}/page`,
    { view: 'summary' },
    { user: callerOf() },
  )
  if (!page) return null
  const { overview } = page
  return {
    detail: sensorOverview(
      overview,
      sensorOf(
        id,
        overview.events,
        overview.first_seen,
        overview.last_seen,
        page.feed_state ?? undefined,
        page.exposure ?? undefined,
        page.about,
      ),
      page.reading ?? NO_READING,
    ),
    sensors: page.sensors,
    ...(page.feed ? { feed: page.feed } : {}),
    ...(page.exposure_view ? { exposure: page.exposure_view } : {}),
  }
}

const getSensorEvents: Backend['getSensorEvents'] = async (id, page) => {
  const events = await get<SensorEventsWire>(
    'getSensorEvents',
    `/api/v1/sensors/${encodeURIComponent(id)}/events`,
    { view: 'table', page },
    { user: callerOf() },
  )
  if (!events || events.sensor !== id)
    throw new ApiError('unavailable', 'getSensorEvents')
  return {
    rows: sensorPageEvents(events),
    total: events.total,
    pageable: events.pageable ?? events.rows.length,
  }
}

/** Preserve the sensor's own fields and session link. The table has no enrichment or pivots. */
const sensorPageEvents = (wire: SensorEventsWire): HoneypotEvent[] =>
  sensorEvents(wire).map((row) => {
    // The adapter's own return type cannot carry this: `HoneypotEvent`
    // extends `Record<string, unknown>`, so `Omit<HoneypotEvent, …>` has
    // `keyof` = `string | number` and omits nothing. The adapter's field
    // selection is still what runs; the Pick is only the type it earned,
    // and `sensorEvents` is the one place that lists which fields
    // the endpoint really fills.
    const filled = row as Pick<
      HoneypotEvent,
      'id' | 'timestamp' | 'sensor' | 'srcIp' | 'srcPort' | 'dstPort' | 'fields'
    >
    const name = sensorEventName(filled.fields)
    const gap: Pick<HoneypotEvent, SensorEventGap> = {
      type: TYPE_OF_EVENT[name] ?? 'connection',
      eventName: name,
      techniques: [],
    }
    return { ...filled, ...gap }
  })

/** The sensor's own event name, which each sensor writes under its own key
 * inside its `fields` object — the same two keys `eventNameOf` reads on a
 * real event row, because it is the same fleet writing them. */
const sensorEventName = (fields: SensorFields): string => {
  const name = fields.eventid ?? fields.event
  return typeof name === 'string' ? name : ''
}

/** The page's `Sensor`, from what four endpoints together can actually say.
 *
 * Deliberately empty where the wire is empty: `ports` are the topology's
 * exposure (public → host), which IS the sensor's real listening surface, so
 * the host leg is what the header lists; `status` is the health page's own
 * verdict, not an inference. `name` falls back to the id because the wire
 * carries only the id everywhere. */
const sensorOf = (
  id: string,
  events: number,
  firstSeen: string,
  lastSeen: string,
  state: string | undefined,
  exposure: TopologySensorWire | undefined,
  about: { kind: string; what: string } = { kind: '', what: '' },
): Sensor => ({
  id,
  name: id,
  kind: about.kind,
  what: about.what,
  protocols: [...new Set(exposure?.ports.map((p) => p.proto) ?? [])],
  ports: (exposure?.ports ?? []).map((p) => ({
    proto: p.proto === 'udp' ? 'udp' : 'tcp',
    port: p.host,
  })),
  location: '',
  status:
    state === 'ACTIVE'
      ? 'online'
      : state === 'QUIET' || state === 'STALE'
        ? 'degraded'
        : 'offline',
  eventsLast24h: events,
  lastSeen,
  ...(firstSeen ? { firstSeen } : {}),
})

/** GET /api/v1/alerts?offset&size=100 (stores.rs `alerts`, L376). The store
 * sorts `LastSeen` desc with a `_doc` tiebreak (L378), so one page is
 * already the newest 100 — the board does not walk further, and says so by
 * showing what the endpoint holds rather than pretending it is everything.
 *
 * One document per alert and one document per key, so the page's own
 * client-side grouping has nothing left to fold (see the adapter). */
const getAlerts: Backend['getAlerts'] = async (page) => {
  // One page of 100, newest first, in the window (APIARY#426): the cursor walks the whole list,
  // so the page reaches the oldest alert. Each row is its own group (one document per alert).
  // The backend filters before it pages and counts the window once, with the first page (#846).
  const wire = (await get<AlertPageWire>('getAlerts', '/api/v1/alerts', {
    size: 100,
    paging: 'cursor',
    after: page?.after,
    state: page?.state,
    review: page?.review,
    text: page?.text || undefined,
    aggs: page?.after ? undefined : 'counts',
    ...(page?.window ?? {}),
  })) ?? { total: 0, rows: [] }
  return {
    groups: alertPage(wire),
    total: wire.total,
    next: wire.next ?? null,
    counts: wire.counts ?? null,
    matching: wire.matching ?? null,
    waiting: wire.unassigned_by_severity ?? [],
    reviewCounts: wire.review_counts ?? null,
  }
}

/** GET /api/v1/shell/summary (#578): the shell's one read per page. The
 * backend counts the open alerts and words the bell, reads the operator's
 * toast preferences and derives the health conditions; this hands its
 * answer on. A backend without the route answers 404, which is thrown. */
const getShellSummary: Backend['getShellSummary'] = async () =>
  (await request<ShellSummary>('getShellSummary', '/api/v1/shell/summary', {
    method: 'GET',
    user: callerOf(),
    missing: 'throw',
  }))!

/** POST /api/v1/alerts/{key}/ack (stores.rs `acknowledge`, L461) — one key
 * per call, so acknowledging N is N requests. The ack direction rides in the
 * body (`{ack}`, required — no serde default), which is what makes reopen
 * the same call with the flag flipped. There is no bulk endpoint and none is
 * invented here (see the slice's gaps).
 *
 * `Acknowledged` is set without clearing `LastNotified`, and the document
 * carries no acknowledger field at all, so the count returned is what
 * changed — what the operator asked for — and the page re-reads the board
 * for the rest. A key the store does not hold answers 200 regardless
 * (the handler's `update_doc` does not read what it wrote), so a stale key
 * counts as changed rather than as a failure. */
const setAlertsAcknowledged: Backend['setAlertsAcknowledged'] = async (
  keys,
  acknowledged,
) => {
  await guardReadOnly('setAlertsAcknowledged')
  let changed = 0
  for (const key of keys) {
    await request<AckAlertWire>(
      'setAlertsAcknowledged',
      `/api/v1/alerts/${encodeURIComponent(key)}/ack`,
      { method: 'POST', body: alertAckBody(acknowledged), user: callerOf() },
    )
    changed += 1
  }
  return changed
}

/** POST /api/v1/alerts/ack-all (stores.rs `acknowledge_all`), its two steps:
 * without `as_of` it counts the window's open alerts, with it it
 * acknowledges exactly those (#429). */
const getOpenAlertCount: Backend['getOpenAlertCount'] = async (window) => {
  const wire = await postValue<{ matching: number; as_of: string }>(
    'getOpenAlertCount',
    '/api/v1/alerts/ack-all',
    window,
    { user: callerOf() },
  )
  return { matching: wire.matching, asOf: wire.as_of }
}
const acknowledgeAllAlerts: Backend['acknowledgeAllAlerts'] = async (
  window,
  asOf,
) => {
  await guardReadOnly('acknowledgeAllAlerts')
  return postValue(
    'acknowledgeAllAlerts',
    '/api/v1/alerts/ack-all',
    {
      ...window,
      as_of: asOf,
    },
    { user: callerOf() },
  )
}

/** A path segment `new URL` would resolve away, turning one record's address
 * into another route's. */
const isDotSegment = (segment: string): boolean =>
  segment === '.' || segment === '..'

/** POST /api/v1/alerts/{key}/review (alert_review.rs, APIARY#4709). The
 * backend decides what is allowed; a refusal's words reach the page. */
const changeAlertReview: Backend['changeAlertReview'] = async (key, change) => {
  await guardReadOnly('changeAlertReview')
  if (isDotSegment(key))
    throw new ApiError('invalid', 'changeAlertReview', {
      detail: 'not an alert key',
    })
  const { subject, username } = await sessionOf()
  await request(
    'changeAlertReview',
    `/api/v1/alerts/${encodeURIComponent(key)}/review`,
    {
      method: 'POST',
      search: { actor_subject: subject, actor_username: username },
      body: change,
      missing: 'throw',
    },
  )
}

/** GET /api/v1/alerts/{key} (alert_detail.rs, APIARY#5328): the alert with the
 * events, sensor, session, addresses and files behind it, every link named by
 * the backend. 404 is the page's own not-found. */
const getAlertDetail: Backend['getAlertDetail'] = async (key, tz) =>
  isDotSegment(key)
    ? null
    : get<AlertFinding>(
        'getAlertDetail',
        `/api/v1/alerts/${encodeURIComponent(key)}`,
        { tz },
        { user: callerOf() },
      )

/** The record kinds /api/v1/trail answers: a server function is called with
 * what the browser sends, and the kind is part of the path. */
const TRAIL_KINDS: ReadonlySet<string> = new Set<TrailKind>([
  'llm-analysis',
  'ml-anomaly',
  'detection',
  'agent-campaign',
  'campaign',
  'attacker',
  'file',
  'session',
  'event',
  'source',
])

/** GET /api/v1/trail/{kind}/{id} (trail.rs, APIARY#5328): where a finding comes
 * from and every finding that names it, as the backend answers it. */
const getTrail: Backend['getTrail'] = async (kind, id, tz) =>
  !TRAIL_KINDS.has(kind) || isDotSegment(id)
    ? null
    : get<Trail>(
        'getTrail',
        `/api/v1/trail/${kind}/${encodeURIComponent(id)}`,
        { tz },
        { user: callerOf() },
      )

/** GET /api/v1/source-health (health.rs `source_health`, L340) — the whole
 * document, including the webhook delivery health the page type has no field
 * for (typed and tested in contracts/operations.ts, deliberately not added
 * to types.ts — per scope). */
const getSourceHealth: Backend['getSourceHealth'] = async () =>
  sourceHealth(
    (await get<SourceHealthWire>('getSourceHealth', '/api/v1/source-health')) ??
      EMPTY_HEALTH,
  )

/** GET /api/v1/source-health/capture-coverage (apiary-dashboard#730), handed
 * on as the backend wrote it. */
const getCaptureCoverage: Backend['getCaptureCoverage'] = async (days, tz) =>
  (await request<CaptureCoverage>(
    'getCaptureCoverage',
    '/api/v1/source-health/capture-coverage',
    {
      method: 'GET',
      search: { days, tz },
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/topology/page `view`: the fleet's shape joined with each
 * sensor's feed (source health) and each container's state (services), as
 * the page draws it — the backend's join (page_compose.rs `topology_view`).
 *
 * A failed or missing view throws rather than degrading the page to a stack
 * of unknowns: a topology that renders every container as `unknown` reads as
 * "nothing is running", which is the more dangerous of the two wrong
 * answers. */
const getTopology: Backend['getTopology'] = async () => {
  // GET /api/v1/topology/page (#578): the page as drawn, joined by the
  // backend from the shape, source health and services.
  const page = await get<{ view: Topology | null }>(
    'getTopology',
    '/api/v1/topology/page',
  )
  if (!page?.view) throw new ApiError('unavailable', 'getTopology')
  return page.view
}

/** GET /api/v1/store/dead-letters — the generic, allowlisted store
 * passthrough (stores.rs `generic`, L553) with the path parameter the handler
 * expects. There is no literal `/api/v1/store/dead-letters` route: the route
 * IS `/api/v1/store/{name}` and `name` is the allowlist key, which
 * `store_config` (L540) spells `dead-letters`. The page's query box is the
 * store's own `q`, a Lucene `query_string` with `default_operator: AND`
 * (L122) — passed through verbatim, exactly as canonical's own page does.
 *
 * 404 is the store's "unknown store", so the fallback is a handler that
 * exists rather than one that does not: an empty body still maps to an empty
 * list, and anything else throws. */
const getDeadLetters: Backend['getDeadLetters'] = async (query) =>
  deadLetters(
    (await get<{ total: number; rows: DeadLetterWire[] }>(
      'getDeadLetters',
      '/api/v1/store/dead-letters',
      { offset: 0, size: 100, q: query.trim() || undefined },
    )) ?? { total: 0, rows: [] },
  )

/** GET /api/v1/alert-delivery (alertmanager.rs, APIARY#4477), unchanged. */
const getAlertDelivery: Backend['getAlertDelivery'] = async () => {
  const wire = await get<AlertDelivery>(
    'getAlertDelivery',
    '/api/v1/alert-delivery',
  )
  if (!wire) throw new ApiError('unavailable', 'getAlertDelivery', {})
  return wire
}

const setAlertSending: Backend['setAlertSending'] = async (enabled) => {
  await guardReadOnly('setAlertSending')
  const { subject, username } = await sessionOf()
  await request('setAlertSending', '/api/v1/alert-delivery', {
    method: 'PUT',
    search: { actor_subject: subject, actor_username: username },
    body: { enabled },
  })
}

const putRecipient = async (query: string, address: string, send: boolean) => {
  await guardReadOnly(query)
  const { subject, username } = await sessionOf()
  await request(query, '/api/v1/alert-delivery/recipient', {
    method: 'PUT',
    search: { actor_subject: subject, actor_username: username },
    body: { address, send },
  })
}

// The address is the session's, never the browser's.
const setMyAlertMail: Backend['setMyAlertMail'] = (send) =>
  putRecipient(
    'setMyAlertMail',
    requestScope.getStore()?.user?.email ?? '',
    send,
  )

const removeAlertRecipient: Backend['removeAlertRecipient'] = (address) =>
  putRecipient('removeAlertRecipient', address, false)

const addAlertSilence: Backend['addAlertSilence'] = async (silence) => {
  await guardReadOnly('addAlertSilence')
  const { subject, username } = await sessionOf()
  await request('addAlertSilence', '/api/v1/alert-delivery/silences', {
    method: 'POST',
    search: { actor_subject: subject, actor_username: username },
    body: silence,
  })
}

const endAlertSilence: Backend['endAlertSilence'] = async (id) => {
  await guardReadOnly('endAlertSilence')
  const { subject, username } = await sessionOf()
  await request(
    'endAlertSilence',
    `/api/v1/alert-delivery/silences/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      search: { actor_subject: subject, actor_username: username },
    },
  )
}

// Maintenance windows (alert_windows.rs, APIARY#4707), handed on unchanged.
const ALERT_WINDOWS = '/api/v1/alert-windows'

const getAlertWindows: Backend['getAlertWindows'] = async () =>
  (await request<AlertWindowsWire>('getAlertWindows', ALERT_WINDOWS, {
    method: 'GET',
    user: callerOf(),
    missing: 'throw',
  }))!

const getAlertWindowPreview: Backend['getAlertWindowPreview'] = async (scope) =>
  (await request<AlertWindowPreviewWire>(
    'getAlertWindowPreview',
    `${ALERT_WINDOWS}/preview`,
    { method: 'POST', body: scope, user: callerOf(), missing: 'throw' },
  ))!

const createAlertWindow: Backend['createAlertWindow'] = async (id, window) => {
  await guardReadOnly('createAlertWindow')
  const { subject, username } = await sessionOf()
  return (await request<AlertWindowWire>(
    'createAlertWindow',
    `${ALERT_WINDOWS}/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      search: { actor_subject: subject, actor_username: username },
      body: window,
      user: callerOf(),
      missing: 'throw',
    },
  ))!
}

const cancelAlertWindow: Backend['cancelAlertWindow'] = async (id) => {
  await guardReadOnly('cancelAlertWindow')
  const { subject, username } = await sessionOf()
  await request(
    'cancelAlertWindow',
    `${ALERT_WINDOWS}/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      search: { actor_subject: subject, actor_username: username },
      user: callerOf(),
      missing: 'throw',
    },
  )
}

/** GET /api/v1/services/{name}/logs?lines=200 (services adapter): the
 * container's last lines, as canonical's `fetchServiceLogs` read them. A
 * container that does not exist (404) or that the adapter does not serve
 * (its 403, relayed) has no logs to show: null. */
const getServiceLogs: Backend['getServiceLogs'] = async (name) => {
  const wire = await get<ServiceLogsWire>(
    'getServiceLogs',
    `/api/v1/services/${encodeURIComponent(name)}/logs`,
    { lines: 200 },
  ).catch((error: unknown) => {
    if (error instanceof ApiError && error.kind === 'forbidden') return null
    throw error
  })
  return wire ? serviceLogs(wire) : null
}

/** GET /api/v1/store/dead-letters/{id} (entity_details.rs `store_detail`,
 * APIARY#3846): the whole document, which the list cuts. 404 is null. */
const getDeadLetter: Backend['getDeadLetter'] = async (id) => {
  const wire = await get<Omit<DeadLetterWire, '_doc_id'>>(
    'getDeadLetter',
    `/api/v1/store/dead-letters/${encodeURIComponent(id)}`,
  )
  return wire ? deadLetter({ ...wire, _doc_id: id }) : null
}

/** DELETE /api/v1/store/dead-letters?q= — `generic_delete` (stores.rs
 * `generic_delete`, L601) on the SAME path-parameterised route, which the
 * handler guards: a `name` other than `dead-letters` is a 405, not a purge.
 *
 * Scoped by the query, not by ids: `delete_by_query` takes the same Lucene
 * `q` the GET searched, so this purges exactly the scope the operator was
 * looking at — the page's contract, and the dialog's own wording.
 * `purgeDeadLetters` is admin-only (authorize.ts:15), enforced before the
 * fetch by `liveQuery`. */
const purgeDeadLetters: Backend['purgeDeadLetters'] = async (query) => {
  await guardReadOnly('purgeDeadLetters')
  const wire = await request<PurgeDeadLettersWire>(
    'purgeDeadLetters',
    '/api/v1/store/dead-letters',
    {
      method: 'DELETE',
      search: { q: query.trim() || undefined },
      user: callerOf(),
    },
  )
  return purgedDeadLetters(wire ?? { deleted: 0 })
}

// ---- the reports studio (#79) -----------------------------------------------

/** The studio's whole read, fanned out over the three documents it is made
 * of: the template/element catalog (`reports_api::templates`), the saved
 * definitions (`reports_api::list_definitions`) and the generated history
 * (`GET /api/v1/store/generated-reports`, stores.rs `generic` on the
 * `generated-reports` key).
 *
 * The two lists are separate stores upstream and one page here — every one of
 * the four studio pages reads all three — so this is three requests, not a
 * round trip the backend offers. `size` is the handler's own cap (100); a
 * history longer than that is not paged by this tier, because the page has no
 * paging control for it: it filters what came back.
 *
 * `Promise.all`, like every other composite read here: a half-built studio is
 * worse than an erroring one. */
/** GET /api/v1/reports/page (#578): the template catalog, the saved
 * definitions and the newest generated reports, shaped by the backend. */
const getReports: Backend['getReports'] = async () =>
  (await get<ReportsData>('getReports', '/api/v1/reports/page')) ?? {
    templates: [],
    elements: [],
    definitions: [],
    generated: [],
  }

/** GET /api/v1/reports/history (#700): the matching reports with their labels,
 * the totals and each filter's counts, all worked out by the backend. */
const getReportHistory: Backend['getReportHistory'] = async ({
  origin,
  template,
}) => {
  const wire = await get<ReportHistory>(
    'getReportHistory',
    '/api/v1/reports/history',
    { origin, template },
  )
  // Never an empty history for a backend without the route.
  if (!wire) throw new ApiError('unavailable', 'getReportHistory')
  return wire
}

/** POST or PUT /api/v1/reports/definitions[/{id}].
 *
 * The verb is the page's empty id, not a probe: `create_definition` 400s a
 * non-empty `id` (reports_api.rs, "id is assigned by the server") and
 * `replace_definition` 400s an id that disagrees with the path — so a create
 * carrying the id and a replace carrying none both fail on the wire, and
 * sending the id in the body is what the replace route asks for ("must match
 * the path or be omitted").
 *
 * The response envelope is the stored definition, and the page re-reads the
 * studio after a save, so what comes back is not merged over the draft. */
const saveReportDefinition: Backend['saveReportDefinition'] = async (
  definition,
) => {
  await guardReadOnly('saveReportDefinition')
  const body = reportDefinitionBody(definition)
  const wire = definition.id
    ? await request<ReportDefinitionEnvelopeWire>(
        'saveReportDefinition',
        `/api/v1/reports/definitions/${encodeURIComponent(definition.id)}`,
        { method: 'PUT', body },
      )
    : await post<ReportDefinitionEnvelopeWire>(
        'saveReportDefinition',
        '/api/v1/reports/definitions',
        body,
      )
  if (!wire) throw new ApiError('unavailable', 'saveReportDefinition')
  return savedReportDefinition(wire)
}

/** DELETE /api/v1/reports/definitions/{id}. Answers `{ deleted: id }`; the
 * page's own type is `void`, so there is nothing to adapt. */
const deleteReportDefinition: Backend['deleteReportDefinition'] = async (
  id,
) => {
  await guardReadOnly('deleteReportDefinition')
  await request<ReportDeletedWire>(
    'deleteReportDefinition',
    `/api/v1/reports/definitions/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}

/** POST /api/v1/reports/definitions/{id}/generate — the "Generate now"
 * button on a saved definition. `origin` is the backend's own default
 * (`manual`), so the body is sent empty rather than repeating it; the route
 * takes `Option<Json<GenerateBody>>`, which is why an empty POST is legal. */
const generateReport: Backend['generateReport'] = async (definitionId) => {
  await guardReadOnly('generateReport')
  const wire = await postValue<GenerateReportWire>(
    'generateReport',
    `/api/v1/reports/definitions/${encodeURIComponent(definitionId)}/generate`,
    {},
  )
  return generateReportResult(wire)
}

/** DELETE /api/v1/reports/generated/{id}. As above: `{ deleted: id }` into a
 * `void`. */
const deleteGeneratedReport: Backend['deleteGeneratedReport'] = async (id) => {
  await guardReadOnly('deleteGeneratedReport')
  await request<ReportDeletedWire>(
    'deleteGeneratedReport',
    `/api/v1/reports/generated/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}

/** POST /api/v1/payloads/{hash}/report (lib.rs:670, `generate_payload_report`)
 * — the one-click "Generate PDF" on the payload page. The brief's list has no
 * endpoint for it; the route is registered, and its response is
 * `{ id, generated }`, so the id is read off the nested meta like any other.
 *
 * An ephemeral payload-scoped definition the backend builds itself and never
 * persists, so the returned report carries no `definitionId` — the history
 * page's own "one-off" label. */
const generatePayloadReport: Backend['generatePayloadReport'] = async (
  hash,
) => {
  await guardReadOnly('generatePayloadReport')
  const wire = await postValue<GenerateReportWire>(
    'generatePayloadReport',
    `/api/v1/payloads/${encodeURIComponent(hash)}/report`,
    {},
  )
  return generateReportResult(wire)
}

/**
 * The wizard's final step: generate the draft, keeping it as a reusable
 * definition when asked.
 *
 * Two wire calls, and the draft must be a SAVED definition either way:
 * `reports_api::generate` takes an id and reads the definition out of the
 * store (reports_api.rs `generate`, "no such report definition" on a miss).
 * The backend has no ephemeral path for a default template the way
 * `generate_payload_report` has one for `payload` — that is the only
 * template the renderer shortcuts, and a wizard draft is arbitrary. So a
 * one-off is created, generated, then dropped again, which leaves the store
 * as it was: a one-off keeps no definition.
 *
 * It composes the three writes above rather than repeating them, so the
 * read-only guard and the bodies are the same code: a one-off re-reads
 * `/api/v1/config` twice more, which is one config document and not a
 * correctness question.
 *
 * A live deployment has no draft preview to show: see `previewReport`. */
const generateReportFrom: Backend['generateReportFrom'] = async (
  definition,
  keep,
) => {
  // A one-off is created, so it carries no id: `create_definition` 400s one.
  const saved = await saveReportDefinition(
    keep ? definition : { ...definition, id: '' },
  )
  // `generateReport` is nullable in the contract; here the definition was
  // just saved, so a miss is a 404 it throws on, and a null cannot happen.
  const report = await generateReport(saved.id)
  if (!report) throw new ApiError('unavailable', 'generateReportFrom')
  if (keep) return { report, definition: saved }
  await deleteReportDefinition(saved.id)
  return { report }
}

const getEvents: Backend['getEvents'] = async (filters) => {
  const rows = await get<EventsPageWire>(
    'getEvents',
    '/api/v1/events',
    eventsQueryWindowed(filters, filters),
  )
  // Built here rather than with `eventsPage`, which maps the rows straight
  // through `toHoneypotEvent` and would leave the seven gap fields — the
  // explorer's Severity column among them — undefined on every live row.
  // The filter-picker vocabularies are `getFilterValues`: a vocabulary that
  // moves slowly does not ride along with every page of a live list.
  return paged(rows ?? EMPTY_PAGE)
}

/** GET /api/v1/filter-values: the sensors, countries, protocols and ports the
 * event filters offer, keys only. */
const getFilterValues: Backend['getFilterValues'] = async () =>
  filterValues(
    (await get<FilterValuesWire>('getFilterValues', '/api/v1/filter-values')) ??
      EMPTY_VALUES,
  )

const getCommands: Backend['getCommands'] = async (page) =>
  paged(
    (await get<EventsPageWire>(
      'getCommands',
      '/api/v1/events',
      commandsQuery(page),
    )) ?? EMPTY_PAGE,
  )

const searchHistory: Backend['searchHistory'] = async (query, page) => {
  // The page's query is a history search: free text over a wide window, not
  // a filter bar. `q` and `since` have no EventFilters field, so they are
  // added over the adapter's params rather than widened into it. `90d` is
  // three ASCII alphanumerics, inside events.rs's accepted `since` shape
  // (any value outside it is silently dropped for a 10-day window).
  if (!query.trim()) return { rows: [], total: 0, offset: 0 }
  const params: EventsQueryWire = {
    ...eventsQuery({}),
    ...eventsQueryWindowed({}, page ?? {}),
    q: query.trim(),
    since: '90d',
  }
  return paged(
    (await get<EventsPageWire>('searchHistory', '/api/v1/events', params)) ??
      EMPTY_PAGE,
  )
}

const getEventDetail: Backend['getEventDetail'] = async (id) => {
  // One read (#578 PR 7): the endpoint answers the event's own list row and
  // each relation's sample as list rows.
  const wire = await get<EventPageWire>(
    'getEventDetail',
    `/api/v1/event/${encodeURIComponent(id)}`,
  )
  if (!wire) return null
  const { row } = wire
  // The session's terminal recording: cowrie names it on the row that closed
  // the session, so the event's own row or any row of its session can carry it.
  const recording = [row, ...wire.session_events.events]
    .map((candidate) => candidate.pivots.tty_replay)
    .find(Boolean)
  return {
    ...eventDetail(wire, row, wire.reading ?? NO_READING),
    // `eventDetail` returns the caller's row through `toHoneypotEvent`,
    // which omits the seven gap fields; the page's own type needs them.
    event: pageEvent(row),
    session: wire.session_events.events.map(pageEvent),
    connection: wire.flow_events.events.map(pageEvent),
    source: wire.source_events.events.map(pageEvent),
    ...(recording ? { recordingShasum: recording } : {}),
  }
}

/** The row shape `toHoneypotEvent` reads, rebuilt from what
 * GET /api/v1/event/{id} actually serves.
 *
 * The detail endpoint builds its body by reading the document directly
 * rather than through `events::row_from_hit`, so it carries no pivots, no
 * port, no proto and no per-sensor detail — the four fields the row
 * conversion reads most of itself from. /api/v1/events has no id parameter,
 * so the row cannot be fetched by id either. Hence a row of the endpoint's
 * own fields with those four left empty: the event page shows the id, time,
 * sensor, source, session, hash list and full record, and its detail line
 * and kind/severity are the ones the wire cannot fill. */
const detailRow = (wire: EventPageWire): EventRow => ({
  id: wire.id,
  time: wire.time,
  sensor: wire.sensor,
  src_ip: wire.src_ip,
  country: '',
  port: '',
  proto: '',
  detail: '',
  session: wire.session,
  pivots: {
    persona: '',
    site: '',
    asset: '',
    fingerprint: '',
    fingerprint_kind: '',
    command: '',
    user: '',
    pass: '',
    path: '',
    shasum: '',
    asn: '',
    org: '',
    provider: '',
    alert: '',
    category: '',
    payload_class: '',
    tty_replay: '',
    ics_severity: '',
  },
  record: wire.record,
})

// Read as the caller: a viewer gets the addresses without their passwords.
const getSessionTransfers: Backend['getSessionTransfers'] = async (id, after) =>
  request<SessionTransfersWire>(
    'getSessionTransfers',
    `/api/v1/sessions/${encodeURIComponent(id)}/transfers`,
    { method: 'GET', search: { after }, user: callerOf() },
  )

const getSessionDetail: Backend['getSessionDetail'] = async (id) => {
  const wire = await get<SessionDetailWire>(
    'getSessionDetail',
    `/api/v1/sessions/${encodeURIComponent(id)}`,
  )
  if (!wire) return null
  const detail = sessionDetail(wire)
  // `sequences` (the two curated multi-step detections) have no page field
  // and the adapter drops them; `recordingShasum` is not on the wire at all.
  return { ...detail, events: wire.events.map(pageEvent) }
}

const getRecordings: Backend['getRecordings'] = async (ip, page) => {
  const wire = await get<RecordingsPageWire>(
    'getRecordings',
    '/api/v1/recordings',
    { ...storeSlice(page), ip },
  )
  return storePaged(wire, wire ? recordingRows(wire) : [])
}

const getReplayDetail: Backend['getReplayDetail'] = async (shasum) => {
  // GET /api/v1/recordings/{shasum}/page (#578): the replay, and the rows of
  // the newest 100 recordings that carry this shasum (one recording is shared
  // by every session that produced the same bytes), chosen by the backend.
  // The attacker block needs /api/v1/investigate/ip/{ip}, which is the sources
  // slice's seam, so it stays null.
  const page = await get<{
    replay: ReplayWire | null
    sessions: RecordingsPageWire['rows']
  }>('getReplayDetail', `/api/v1/recordings/${encodeURIComponent(shasum)}/page`)
  const sessions = page?.sessions ?? []
  return replayDetail(
    page?.replay ?? null,
    recordingRows({ total: sessions.length, rows: sessions }),
  )
}

const searchAll: Backend['searchAll'] = async (query) => {
  if (!query.trim()) return []
  // The wire groups its own hits and caps each group at 8, carrying the rest
  // as a count plus an overflow link — which is `moreHref`. It ranks nothing;
  // groups arrive in the handler's fixed order.
  const wire = await get<SearchResultWire>('searchAll', '/api/v1/search', {
    q: query.trim(),
  })
  return searchGroups(wire ?? { query, redirect: null, groups: [], total: 0 })
}

/** The session user of the request currently being served, for the mounted
 * mutations below. `liveQuery` runs each dispatch inside this scope rather
 * than widening the contract's signatures (which `queries.ts` is generated from,
 * and pages are typed against). Never client input: it comes from
 * `runForRequest`'s `resolveUser`, the same source canonical forwards the
 * actor headers from.
 *
 * A scope, not a module binding (#196): a binding assigned per request is one
 * slot for the whole process, and every write below reads it AFTER
 * `guardReadOnly`'s config read has already suspended the request — long
 * enough for another request's assignment to land. A save/restore on exit
 * does not help; the interleave is inside the await, not at the boundary. */
const requestScope = new AsyncLocalStorage<{
  user: Caller
  requestId: string
}>()

/** The operator of the request being served — undefined for the trusted
 * internal caller, which is what `actorHeaders` omits headers for. */
const callerOf = (): Caller => requestScope.getStore()?.user

// ---- Archive selections (apiary-dashboard#673) ------------------------------

const ARCHIVES = '/api/v1/workbench/archive-selections'

/** Only the mounted instance has the upload folders to compare with. */
const getUploadReceipts: Backend['getUploadReceipts'] = async () =>
  (await request<UploadReceiptsWire>(
    'getUploadReceipts',
    '/api/v1/payloads/upload/reconciliation',
    { method: 'GET', mounted: true, user: callerOf(), missing: 'throw' },
  ))!

/** Counted over the stored mail when it is asked for. */
const getMailAttachments: Backend['getMailAttachments'] = async () =>
  (await request<MailAttachmentsWire>(
    'getMailAttachments',
    '/api/v1/mail-attachments',
    { method: 'GET', user: callerOf(), missing: 'throw' },
  ))!

const getArchiveSelections: Backend['getArchiveSelections'] = async () =>
  (await get<ArchiveSelectionListWire>(
    'getArchiveSelections',
    ARCHIVES,
    {},
    { mounted: true, user: callerOf() },
  )) ?? { selections: [] }

const getArchiveSelection: Backend['getArchiveSelection'] = async (id, q) =>
  get<ArchiveSelectionWire>(
    'getArchiveSelection',
    `${ARCHIVES}/${encodeURIComponent(id)}`,
    { q },
    { mounted: true, user: callerOf() },
  )

/** A choice the backend refuses (409, 410) says why, as a 400 does. */
const archiveWrite = () => ({
  mounted: true,
  user: callerOf(),
  refused: [409, 410, 429],
})

const createArchiveSelection: Backend['createArchiveSelection'] = async (
  sha256,
) =>
  postValue<ArchiveSelectionWire>(
    'createArchiveSelection',
    ARCHIVES,
    { sha256 },
    archiveWrite(),
  )

const approveArchiveSelection: Backend['approveArchiveSelection'] = async (
  id,
  approval,
) =>
  postValue<ArchiveApprovalWire>(
    'approveArchiveSelection',
    `${ARCHIVES}/${encodeURIComponent(id)}/approve`,
    {
      revision: approval.revision,
      members: approval.members.map((m) => ({
        member: m.member,
        analyzers: m.analyzers.map((analyzer_id) => ({ analyzer_id })),
      })),
    },
    archiveWrite(),
  )

const declineArchiveSelection: Backend['declineArchiveSelection'] = async (
  id,
) => {
  await postValue(
    'declineArchiveSelection',
    `${ARCHIVES}/${encodeURIComponent(id)}/decline`,
    {},
    archiveWrite(),
  )
}

/** POST /api/v1/workbench/runs. Mounted, and it forwards the session's
 * actor: workbench_api.rs's `require_actor` rejects a missing or blank
 * `x-actor-username` with a JSON 401, and takes run ownership from it.
 *
 * The config's options are keyed by analyzer id, each the three numbers the
 * backend validates; the body adapter sends them as they are. */
const startAnalysisRun: Backend['startAnalysisRun'] = async (config) => {
  const wire = await postValue<CreateWorkbenchRunWire>(
    'startAnalysisRun',
    '/api/v1/workbench/runs',
    createWorkbenchRunBody(
      config.hash,
      config.analyzers,
      config.options,
      undefined,
      config.runOptions,
      config.privacy,
      config.wireRoutes,
      config.target,
      config.tools,
    ),
    { mounted: true, user: callerOf() },
  )
  return queuedRun(wire)
}

/** The comparison routes (APIARY#4674). The backend checks both setups, works
 * out their differences and keeps the runs together; its answers go to the
 * page as they are. */
const COMPARISONS = '/api/v1/workbench/comparisons'
const checkRunComparison: Backend['checkRunComparison'] = (config) =>
  postValue<RunComparisonPreviewWire>(
    'checkRunComparison',
    `${COMPARISONS}/preview`,
    runComparisonBody(config),
    { mounted: true, user: callerOf() },
  )
const startRunComparison: Backend['startRunComparison'] = (config) =>
  postValue<{ comparison: RunComparisonWire; reused: boolean }>(
    'startRunComparison',
    COMPARISONS,
    runComparisonBody(config),
    { mounted: true, user: callerOf() },
  )
const getRunComparison: Backend['getRunComparison'] = async (id) =>
  (
    await get<{ comparison: RunComparisonWire }>(
      'getRunComparison',
      `${COMPARISONS}/${encodeURIComponent(id)}`,
      {},
      { mounted: true, user: callerOf() },
    )
  )?.comparison ?? null
const cancelRunComparison: Backend['cancelRunComparison'] = (id) =>
  postValue<RunComparisonCancelWire>(
    'cancelRunComparison',
    `${COMPARISONS}/${encodeURIComponent(id)}/cancel`,
    {},
    { mounted: true, user: callerOf() },
  )

/** POST /api/v1/workbench/runs/{id}/again (apiary-dashboard#683): the backend
 * copies every setting and refuses what it can no longer repeat. */
const runAgain: Backend['runAgain'] = async (runId) =>
  queuedRun(
    await postValue<CreateWorkbenchRunWire>(
      'runAgain',
      `/api/v1/workbench/runs/${encodeURIComponent(runId)}/again`,
      {},
      { mounted: true, user: callerOf() },
    ),
  )

/** The answer to a queued run, new or repeated. */
function queuedRun(wire: CreateWorkbenchRunWire) {
  // APIARY#4228: each queue-time link with the token the backend signed
  // (apiary-dashboard#578); its code comes back once and is never stored here.
  const shares: QueuedShare[] = (wire.shares ?? []).map((s) =>
    s.share && s.token
      ? {
          label: s.share.label ?? '',
          shareId: s.share.id,
          expiresAt: s.share.expires_at,
          token: s.token,
          code: s.code ?? null,
        }
      : { label: s.label ?? '', error: s.error ?? 'not created' },
  )
  return { run: workbenchRun(wire.run), reused: wire.reused, shares }
}

/** APIARY#4222/#4223: an operator upload (a sample or email, or a tools
 * collection file), streamed from the browser's request to the mounted
 * backend as it arrives: nothing is buffered here. The route checks the
 * session (admin) and the size before calling this; the backend checks the
 * verified actor, the size and the rate again. */
export async function streamUpload(
  kind: 'sample' | 'tool',
  filename: string,
  submission: string,
  body: ReadableStream<Uint8Array>,
  length: number,
  user: Caller,
  signal: AbortSignal,
): Promise<Response> {
  const endpoint = kind === 'sample' ? 'uploadPayload' : 'uploadRunTool'
  const path =
    kind === 'sample' ? '/api/v1/payloads/upload' : '/api/v1/workbench/tools'
  try {
    return await limited(endpoint, () => {
      const url = backendURL(path, endpoint, true, {
        filename,
        // The backend checks its form; without one every request is its own.
        idempotency_key: submission,
      })
      return backendFetch(url.href, {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(length),
          ...credentialHeaders(user, 'POST', url, true),
        },
        body,
        // Bun and undici stream a request body only in half-duplex mode.
        duplex: 'half',
        signal,
      })
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('unavailable', endpoint)
  }
}

/** A share record on the run, then the signed token that names it (#4102). The
 * token and the access code go back once; the backend keeps only the code's
 * hash, and the record is what every open checks. */
/** APIARY#4220: a live view token (backend live_view.rs). Mounted: the
 * instance that holds the live view key, beside the sandbox spools. The
 * backend decides owner/admin and whether control is granted; the BFF only
 * forwards the session's actor. */
type LiveSessionWire = {
  token: string
  run_id: string
  analyzer_id: string
  mode: string
  interaction_allowed?: boolean
  expires_at: string
  session_ends_at: string
}
const startLiveView: Backend['startLiveView'] = async (
  runId,
  analyzerWire,
  mode,
) => {
  const wire = await postValue<LiveSessionWire>(
    'startLiveView',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/live`,
    { analyzer_id: analyzerWire, mode },
    { mounted: true, user: callerOf() },
  )
  return {
    token: wire.token,
    runId: wire.run_id,
    analyzerWire: wire.analyzer_id,
    mode: wire.mode === 'interact' ? 'interact' : 'view',
    interactionAllowed: wire.interaction_allowed === true,
    expiresAt: wire.expires_at,
    sessionEndsAt: wire.session_ends_at,
  }
}

/** APIARY#4338: a feed token for one running sandbox child (live_view.rs
 * `create_feed_session`), for the SSE relay and the stream viewer. Mounted,
 * like the live view: that instance holds the key. Never cached. */
export async function liveFeedGrant(
  runId: string,
  analyzerWire: string,
  user: Caller,
): Promise<LiveFeedGrantWire> {
  const wire = await request<LiveFeedGrantWire>(
    'liveFeedGrant',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/live/feed`,
    {
      method: 'GET',
      search: { analyzer_id: analyzerWire },
      mounted: true,
      user,
    },
  )
  if (!wire)
    throw new ApiError('invalid', 'liveFeedGrant', {
      detail: 'no such run in your scope',
    })
  return wire
}

const liveControl: Backend['liveControl'] = async (
  runId,
  analyzerWire,
  action,
  seconds = 0,
) => {
  const wire = await postValue<{ token: string }>(
    'liveControl',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/live/control`,
    { analyzer_id: analyzerWire, action, seconds },
    { mounted: true, user: callerOf() },
  )
  const { sendControl } = await import('#/server/liveSocket')
  const answer = await sendControl(wire.token)
  return {
    queued: answer.queued,
    seconds: answer.seconds,
    endsBy: answer.ends_by ?? null,
    capEndsBy: answer.cap_ends_by ?? null,
    mode: answer.mode,
  }
}

const getLiveStream: Backend['getLiveStream'] = async (
  runId,
  analyzerWire,
  conn,
) => {
  const grant = await liveFeedGrant(runId, analyzerWire, callerOf())
  const { fetchStream } = await import('#/server/liveSocket')
  const answer = (await fetchStream(grant.token, conn)) as LiveStream
  return {
    ...answer,
    messages: Array.isArray(answer.messages) ? answer.messages : [],
  }
}

/** GET /api/v1/feeds (APIARY#4339): every upstream rule and knowledge feed. */
const getFeeds: Backend['getFeeds'] = async () => {
  const wire = await get<Record<string, unknown>>('getFeeds', '/api/v1/feeds')
  return feedFreshnessOf(wire)
}

const asText = (v: unknown) => (typeof v === 'string' ? v : '')
const asNumber = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null
const asTexts = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
const FEED_STATES = ['fresh', 'failed', 'stale', 'disabled'] as const

export function feedFreshnessOf(
  wire: Record<string, unknown> | null,
): FeedFreshness {
  const rows = Array.isArray(wire?.sources)
    ? (wire.sources as Array<Record<string, unknown>>)
    : []
  return {
    checkedAt: asText(wire?.checked_at),
    available: wire?.available === true,
    stale: asTexts(wire?.stale),
    sources: rows.map((r) => ({
      source: asText(r.source),
      kind: asText(r.kind),
      upstream: asText(r.upstream),
      version: asText(r.version),
      upstreamRelease: asText(r.upstream_release),
      syncedAt: asText(r.synced_at),
      lastAttemptAt: asText(r.last_attempt_at),
      status: asText(r.status),
      lastError: asText(r.last_error),
      schedule: asText(r.schedule),
      staleAfterHours: asNumber(r.stale_after_hours) ?? 0,
      ageHours: asNumber(r.age_hours),
      state: (FEED_STATES as readonly string[]).includes(asText(r.state))
        ? (asText(r.state) as FeedSource['state'])
        : 'stale',
      licence: asText(r.licence),
      rows: asNumber(r.rows),
      counts: Object.fromEntries(
        Object.entries(
          r.counts && typeof r.counts === 'object'
            ? (r.counts as Record<string, unknown>)
            : {},
        ).filter((e): e is [string, number] => typeof e[1] === 'number'),
      ),
      quota: feedQuotaOf(r.quota),
    })),
  }
}

/** A lookup service's quota object (feeds.rs `quota`), or null for a feed that is a plain download. */
function feedQuotaOf(v: unknown): FeedQuota | null {
  if (!v || typeof v !== 'object') return null
  const q = v as Record<string, unknown>
  const limit = asNumber(q.limit)
  if (limit === null) return null
  return {
    window: asText(q.window) || 'day',
    limit,
    used: asNumber(q.used) ?? 0,
    remaining:
      asNumber(q.remaining) ?? Math.max(0, limit - (asNumber(q.used) ?? 0)),
    intervalS: asNumber(q.interval_s) ?? 0,
    backoffUntil: asText(q.backoff_until) || null,
  }
}

/** GET /api/v1/reputation (APIARY#4339 feeds-2): what every feed and lookup service says about the named indicators. */
const getReputation: Backend['getReputation'] = async (query) => {
  const search: Record<string, string> = {}
  if (query.ips?.length) search.ips = query.ips.slice(0, 100).join(',')
  if (query.hashes?.length) search.hashes = query.hashes.slice(0, 100).join(',')
  if (query.domains?.length)
    search.domains = query.domains.slice(0, 100).join(',')
  if (!Object.keys(search).length) return {}
  if (query.tz) search.tz = query.tz
  const wire = await get<ReputationWire>(
    'getReputation',
    '/api/v1/reputation',
    search,
  )
  return wire ? reputation(wire) : {}
}

/** GET /api/v1/context (APIARY#4725): local evidence only, nothing is looked up. */
const getIndicatorContext: Backend['getIndicatorContext'] = async (
  values,
  tz,
) => {
  const search = new URLSearchParams({ values: values.join(',') })
  if (tz) search.set('tz', tz)
  return (await request<IndicatorContextWire>(
    'getIndicatorContext',
    `/api/v1/context?${search}`,
    { method: 'GET', user: callerOf(), missing: 'throw' },
  ))!
}

/** GET /api/v1/detections (APIARY#4339): stored Sigma hits and the per-rule rollup. */
const getDetections: Backend['getDetections'] = async (filter) => {
  const search: SearchParams = {
    range: filter.range ?? '7d',
    size: String(filter.size ?? 100),
  }
  if (filter.sessionId) search.session_id = filter.sessionId
  if (filter.eventId) search.event_id = filter.eventId
  if (filter.ruleId) search.rule_id = filter.ruleId
  if (filter.level) search.level = filter.level
  if (filter.page) search.page = String(filter.page)
  return detectionsOf(
    await get<Record<string, unknown>>(
      'getDetections',
      '/api/v1/detections',
      search,
    ),
  )
}

export function detectionsOf(wire: Record<string, unknown> | null): Detections {
  const obj = (v: unknown): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {}
  const list = (v: unknown) =>
    Array.isArray(v) ? (v as unknown[]).map(obj) : []
  return {
    range: asText(wire?.range),
    total: asNumber(wire?.total) ?? 0,
    levels: list(wire?.levels).map((l) => ({
      key: asText(l.key),
      count: asNumber(l.count) ?? 0,
    })),
    rules: list(wire?.rules).map((r) => ({
      id: asText(r.id),
      title: asText(r.title),
      level: asText(r.level),
      attack: asTexts(r.attack),
      author: asText(r.author),
      license: asText(r.license),
      source: asText(r.source),
      package: asText(r.package),
      release: asText(r.release),
      description: asText(r.description),
      references: asTexts(r.references),
      count: asNumber(r.count) ?? 0,
      sessions: asNumber(r.sessions) ?? 0,
      sources: asNumber(r.sources) ?? 0,
      last: asText(r.last),
    })),
    paging: wire?.paging ? pagingOf(wire.paging as PagingWire) : null,
    detections: list(wire?.detections).map((d) => {
      const rule = obj(d.rule)
      const event = obj(d.event)
      const excerpt = obj(d.excerpt)
      return {
        id: asText(d.id),
        timestamp: asText(d['@timestamp']),
        ruleId: asText(rule.id),
        ruleTitle: asText(rule.title),
        level: asText(rule.level),
        attack: asTexts(rule.attack),
        eventIndex: asText(event.index),
        eventId: asText(event.id),
        sensor: asText(event.sensor),
        category: asText(event.category),
        sessionId: asText(obj(d.session).id),
        srcIp: asText(obj(d.source).ip),
        dstPort: asNumber(obj(d.destination).port),
        target: asText(obj(d.detection).target),
        excerpt: Object.fromEntries(
          Object.entries(excerpt).map(([k, v]) => [
            k,
            typeof v === 'string' ? v : JSON.stringify(v),
          ]),
        ),
      }
    }),
  }
}

/** GET /api/v1/attack/techniques (APIARY#4338): the knowledge index's rows. */
const getAttackTechniques: Backend['getAttackTechniques'] = async (ids) => {
  if (!ids.length) return []
  const wire = await get<{ techniques: Array<Record<string, unknown>> }>(
    'getAttackTechniques',
    '/api/v1/attack/techniques',
    { ids: ids.slice(0, 64).join(',') },
  )
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  return (wire?.techniques ?? []).map((t) => ({
    id: str(t.id),
    name: str(t.name),
    url: str(t.url),
    tactics: Array.isArray(t.tactic_names)
      ? t.tactic_names.filter((x): x is string => typeof x === 'string')
      : [],
  }))
}

/** GET /api/v1/intel/rdap (APIARY#4338 addendum 2): a domain's registration
 * facts. The backend sends only the registrable name upstream, caches and
 * paces; a refusal (no RDAP for the TLD, budget spent) is an answer, not an error. */
const getDomainIntel: Backend['getDomainIntel'] = async (domain) => {
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const strs = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  let wire: Record<string, unknown> | null
  try {
    wire = await get<Record<string, unknown>>(
      'getDomainIntel',
      '/api/v1/intel/rdap',
      { domain },
    )
  } catch (error) {
    const api = asApiError(error)
    if (!api) throw error
    return {
      available: false,
      domain,
      created: '',
      updated: '',
      expires: '',
      ageDays: null,
      registrar: '',
      registrant: '',
      status: [],
      nameservers: [],
      rdapServer: '',
      fromCache: false,
      reason: api.detail || `the lookup failed (${api.kind})`,
    }
  }
  return {
    available: wire?.available === true,
    domain: str(wire?.domain) || domain,
    created: str(wire?.created),
    updated: str(wire?.updated),
    expires: str(wire?.expires),
    ageDays: typeof wire?.age_days === 'number' ? wire.age_days : null,
    registrar: str(wire?.registrar),
    registrant: str(wire?.registrant),
    status: strs(wire?.status),
    nameservers: strs(wire?.nameservers),
    rdapServer: str(wire?.rdap_server),
    fromCache: wire?.from_cache === true,
    reason: str(wire?.reason) || (wire ? '' : 'no answer'),
  }
}

/** GET /api/v1/workbench/placement (APIARY#4673): the backend checks the three values as it would for a run. */
const getRunPlacement: Backend['getRunPlacement'] = async (
  route,
  startLocation,
  startSubfolder,
  workingDirectory,
) => {
  const wire = await get<RunPlacementWire>(
    'getRunPlacement',
    '/api/v1/workbench/placement',
    {
      route,
      start_location: startLocation,
      start_subfolder: startSubfolder,
      working_directory: workingDirectory,
    },
    { mounted: true, user: callerOf() },
  )
  return wire
    ? {
        sampleFolder: wire.sample_folder,
        workingDirectory: wire.working_directory,
      }
    : null
}

/** GET /api/v1/workbench/automation-profiles (APIARY#4338). */
const getAutomationProfiles: Backend['getAutomationProfiles'] = async () => {
  const wire = await get<AutomationProfilesWire>(
    'getAutomationProfiles',
    '/api/v1/workbench/automation-profiles',
    {},
    { mounted: true, user: callerOf() },
  )
  return wire ? automationProfilesOf(wire) : null
}

const saveAutomationProfile: Backend['saveAutomationProfile'] = async (
  input,
) => {
  const path = input.id
    ? `/api/v1/workbench/automation-profiles/${encodeURIComponent(input.id)}`
    : '/api/v1/workbench/automation-profiles'
  const wire = await request<{ profile: AutomationProfileWire }>(
    'saveAutomationProfile',
    path,
    {
      method: input.id ? 'PUT' : 'POST',
      body: automationProfileBody(input),
      mounted: true,
      user: callerOf(),
    },
  )
  if (!wire) throw new Error('The profile was not saved.')
  return automationProfileOf({ ...wire.profile, editable: true })
}

const deleteAutomationProfile: Backend['deleteAutomationProfile'] = async (
  id,
) => {
  const wire = await request<{ deleted: string }>(
    'deleteAutomationProfile',
    `/api/v1/workbench/automation-profiles/${encodeURIComponent(id)}`,
    { method: 'DELETE', mounted: true, user: callerOf() },
  )
  return wire ?? { deleted: id }
}

/** APIARY#4338: a run's PCAP or TLS key log, streamed from the mounted backend. */
export async function streamRunArtifact(
  runId: string,
  analyzerWire: string,
  kind: string,
  user: Caller,
  signal: AbortSignal,
  range: string | null = null,
): Promise<Response> {
  const endpoint = 'getArtifactFile'
  const path = `/api/v1/workbench/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(analyzerWire)}/${encodeURIComponent(kind)}`
  // A single byte range only (the web-page analysis reads one body); anything else is dropped.
  const ranged: Record<string, string> =
    range && /^bytes=\d{1,15}-\d{0,15}$/.test(range) ? { range } : {}
  try {
    return await limited(endpoint, () => {
      const url = backendURL(path, endpoint, true)
      return backendFetch(url.href, {
        headers: { ...credentialHeaders(user, 'GET', url, true), ...ranged },
        signal,
      })
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('unavailable', endpoint)
  }
}

/** The picture of one page of a stored PDF file (document_preview.rs,
 * APIARY#4726), handed through as the backend sends it. */
export async function streamDocumentPage(
  hash: string,
  page: string,
  user: Caller,
  signal: AbortSignal,
): Promise<Response> {
  const endpoint = 'getDocumentPages'
  const path = `/api/v1/payloads/${encodeURIComponent(hash)}/pages/${encodeURIComponent(page)}`
  try {
    return await limited(endpoint, () => {
      const url = backendURL(path, endpoint, false)
      return backendFetch(url.href, {
        headers: credentialHeaders(user, 'GET', url, false),
        signal,
      })
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('unavailable', endpoint)
  }
}

/** APIARY#4220: one sandbox child's screen recording, as the backend streams it
 * (live_view.rs `recording`): the status (200, 206, 404, 416), the range
 * headers and the body stream are handed through as they are, so the browser's
 * player can seek and nothing is buffered here. No timeout on the body: a long
 * recording may take its time; the request's own abort ends the upstream read. */
export async function streamRunRecording(
  runId: string,
  analyzerWire: string,
  range: string | null,
  user: Caller,
  signal: AbortSignal,
): Promise<Response> {
  const endpoint = 'getArtifactFile'
  const path = `/api/v1/workbench/runs/${encodeURIComponent(runId)}/recording/${encodeURIComponent(analyzerWire)}`
  try {
    return await limited(endpoint, () => {
      const url = backendURL(path, endpoint, true)
      return backendFetch(url.href, {
        headers: {
          ...credentialHeaders(user, 'GET', url, true),
          ...(range ? { range } : {}),
        },
        signal,
      })
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('unavailable', endpoint)
  }
}

const createRunShare: Backend['createRunShare'] = async (
  runId,
  expiresInDays,
  label = '',
) => {
  const wire = await postValue<{
    share?: RunShareWire
    code?: string | null
    token?: string
  }>(
    'createRunShare',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/shares`,
    { expires_in_days: expiresInDays, label },
    { user: callerOf() },
  )
  // dash#557: a refusal throws above (`missing`, `forbidden`, ...); an answer
  // without a share is the backend misbehaving, said as such, never a
  // property read off null.
  // The token is the backend's, signed with the record's expiry (#578).
  if (!wire.share?.id || !wire.share.expires_at || !wire.token)
    throw new ApiError('unavailable', 'createRunShare', {
      detail: 'the backend answered without a share link',
    })
  return {
    shareId: wire.share.id,
    expiresAt: wire.share.expires_at,
    token: wire.token,
    code: wire.code ?? null,
    label: wire.share.label ?? '',
  }
}

const revokeRunShare: Backend['revokeRunShare'] = async (runId, shareId) => {
  // dash#557: a 404 is a refusal here (the run is not the caller's), never
  // "revoked".
  const wire = await request<{ revoked: string }>(
    'revokeRunShare',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/shares/${encodeURIComponent(shareId)}`,
    { method: 'DELETE', user: callerOf(), missing: 'throw' },
  )
  return wire ?? { revoked: shareId }
}

/** The visitor's address and browser, from the request being served. */
async function visitor(): Promise<{ ip: string; userAgent: string }> {
  try {
    const { getRequest } = await import('@tanstack/react-start/server')
    const incomingRequest = getRequest()
    return {
      ip: clientIp(incomingRequest),
      userAgent: incomingRequest.headers.get('user-agent') ?? '',
    }
  } catch {
    // Outside a request (tests, scripts): one shared bucket, as clientIp does.
    return { ip: 'unknown', userAgent: '' }
  }
}

/** Counts a code attempt against the visitor's address in the session Redis.
 * Without that store (a development instance) the backend's per-link lockout
 * is the only limit. */
async function reserveAttemptFor(ip: string): Promise<boolean> {
  if (!oidcConfigured()) return true
  try {
    return await reserveCodeAttempt(redis(), ip)
  } catch {
    return true
  }
}

/** Opens a share link (#4102): the backend checks the token, the record, the
 * signed-in caller or the access code, and logs the attempt (the client's
 * network, never its address); apiary-dashboard#578. Here a visitor's code
 * attempts are only counted against their address first. */
const openSharedRun: Backend['openSharedRun'] = async (token, code = '') => {
  const user = callerOf()
  const viewer = user ? (sessionIdentityOf(user)?.username ?? user.name) : ''
  const { ip, userAgent } = await visitor()
  if (!user && code.trim() && !(await reserveAttemptFor(ip)))
    return {
      ok: false,
      reason: 'rate',
      message:
        'Too many access code attempts from this network. Try again in a few minutes.',
    }
  // APIARY#4424: a signed-in caller opens with their own signed assertion,
  // and the backend takes the viewer from it (the body's `viewer` is only
  // read by a backend that predates that). A code holder has no operator
  // behind them: the call is signed with this tier's own service identity,
  // which names no viewer.
  const answer = await request<OpenShareLinkWire>(
    'openSharedRun',
    '/api/v1/workbench/shares/open',
    {
      method: 'POST',
      user,
      missing: 'throw',
      body: {
        token,
        viewer,
        code: user ? '' : code,
        client: clientNetwork(ip),
        user_agent: userAgent.slice(0, 300),
      },
    },
  )
  if (!answer) throw new ApiError('unavailable', 'openSharedRun')
  return answer.opened
    ? { ok: true, view: sharedRunViewOf(answer.view) }
    : { ok: false, reason: answer.refused, message: answer.message }
}

/** One link's counts, lock state and access log, for the run's owner or an admin (#4102). */
const getRunShareAccess: Backend['getRunShareAccess'] = async (
  runId,
  shareId,
) => {
  const wire = await get<RunShareAccessWire>(
    'getRunShareAccess',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/shares/${encodeURIComponent(shareId)}/access`,
    {},
    { user: callerOf() },
  )
  return wire ? runShareAccessOf(wire) : null
}

/** GET /api/v1/workbench/presets: the caller's presets and autosave flag (#4102). */
const listRunPresets: Backend['listRunPresets'] = async () => {
  const wire = await get<RunPresetListWire>(
    'listRunPresets',
    '/api/v1/workbench/presets',
    {},
    { mounted: true, user: callerOf() },
  )
  return wire
    ? {
        presets: wire.presets.map(runPresetOf),
        prefs: runPresetPrefsOf(wire.prefs),
      }
    : null
}

/** POST a new preset, or PUT over one the caller owns (#4102). */
const saveRunPreset: Backend['saveRunPreset'] = async (input) => {
  const body = runPresetBody(input)
  const path = input.id
    ? `/api/v1/workbench/presets/${encodeURIComponent(input.id)}`
    : '/api/v1/workbench/presets'
  const wire = await request<RunPresetEnvelopeWire>('saveRunPreset', path, {
    method: input.id ? 'PUT' : 'POST',
    body,
    mounted: true,
    user: callerOf(),
  })
  if (!wire) throw new Error('The preset was not saved.')
  return runPresetOf(wire.preset)
}

const deleteRunPreset: Backend['deleteRunPreset'] = async (id) => {
  const wire = await request<{ deleted: string }>(
    'deleteRunPreset',
    `/api/v1/workbench/presets/${encodeURIComponent(id)}`,
    { method: 'DELETE', mounted: true, user: callerOf() },
  )
  return wire ?? { deleted: id }
}

const setRunPresetPrefs: Backend['setRunPresetPrefs'] = async (prefs) => {
  const wire = await request<RunPresetPrefsEnvelopeWire>(
    'setRunPresetPrefs',
    '/api/v1/workbench/preset-prefs',
    {
      method: 'PUT',
      body: { autosave: prefs.autosave, selected_preset: prefs.selectedPreset },
      mounted: true,
      user: callerOf(),
    },
  )
  if (!wire) throw new Error('The preference was not saved.')
  return runPresetPrefsOf(wire.prefs)
}

const setRunChild: Backend['setRunChild'] = async (runId, analyzer, action) => {
  const wire = await postValue<WorkbenchRunEnvelopeWire>(
    'setRunChild',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/children/${encodeURIComponent(analyzer)}/${encodeURIComponent(action)}`,
    {},
    { mounted: true, user: callerOf() },
  )
  return workbenchRun(wire.run)
}

const abortGpuJob: Backend['abortGpuJob'] = async (jobId) => {
  const wire = await postValue<GpuAbortWire>(
    'abortGpuJob',
    `/api/v1/gpu-queue/${encodeURIComponent(jobId)}/abort`,
    {},
    { mounted: true, user: callerOf() },
  )
  return wire.abort_requested
}

/** APIARY#4146: GET /api/v1/run-reports/{kind}/{id}/llm (run_report_llm.rs), any signed-in reader. */
const handoffPath = (kind: string, id: string) =>
  `/api/v1/run-reports/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/handoff`

// The plan depends on the settings of the instance that makes it, so the
// preview and the download ask the same one.
const getRunHandoff: Backend['getRunHandoff'] = async (kind, id) =>
  get<RunHandoffWire>(
    'getRunHandoff',
    handoffPath(kind, id),
    {},
    { user: callerOf() },
  )

/** APIARY#4700: the bundle of one previewed plan. A plan that is no longer the
 * run's answers 409 with the backend's words. */
export async function getRunHandoffZip(
  kind: string,
  id: string,
  plan: string,
  user: Caller,
): Promise<Response> {
  return raw(
    `${handoffPath(kind, id)}/zip`,
    { user, search: { plan }, passThrough: [409] },
    'serveDownload',
  )
}

const getRunReportLlm: Backend['getRunReportLlm'] = async (kind, id) =>
  runReportLlm(
    await get<RunReportLlmWire>(
      'getRunReportLlm',
      `/api/v1/run-reports/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/llm`,
      {},
      { user: callerOf() },
    ),
  )

/** APIARY#4146: POST /api/v1/run-reports/{kind}/{id}/llm/{task}. A job already queued or running is the answer. */
const requestRunReportLlm: Backend['requestRunReportLlm'] = async (
  kind,
  id,
  task,
) => {
  const wire = await postValue<RunReportLlmRequestWire>(
    'requestRunReportLlm',
    `/api/v1/run-reports/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/llm/${encodeURIComponent(task)}`,
    {},
    { user: callerOf() },
  )
  return runReportLlmJob(wire.job)
}

/** GET /api/v1/payloads. Without `text` this is the payload page's list:
 * `aggs=sources` is not optional there, because stores.rs #2179 appends the
 * per-source census (`source_buckets`) ONLY for that value, so without it the
 * page's `sources` rollup is silently empty.
 *
 * With `text` it is the analysis picker's search over the whole inventory
 * (`q` is free text on this route, stores.rs payload_search_filter): the
 * matching rows, no census. */
const getPayloads: Backend['getPayloads'] = async (text, page) => {
  const q = text?.trim()
  if (page && !q) {
    // The payloads list: one window, newest first, a cursor per page (APIARY#4091).
    // The census is asked for once, on the first page; later pages keep the first's chips.
    // The filters narrow the list; the counts for the options are asked once, on the first page, over the window (#430).
    const search = {
      size: 100,
      paging: 'cursor',
      after: page.after,
      aggs: page.after ? undefined : 'sources,kinds,platforms',
      kind: page.kinds?.length ? page.kinds.join(',') : undefined,
      platform: page.platforms?.length ? page.platforms.join(',') : undefined,
      ...(page.window ?? {}),
    }
    return capturedPayloads(
      (await get<PayloadPageWire>(
        'getPayloads',
        '/api/v1/payloads',
        search,
      )) ?? { total: 0, rows: [] },
    )
  }
  const search = q
    ? { offset: 0, size: 50, q }
    : { offset: 0, size: 100, aggs: 'sources' }
  return capturedPayloads(
    (await get<PayloadPageWire>('getPayloads', '/api/v1/payloads', search)) ?? {
      total: 0,
      rows: [],
    },
  )
}

/** GET /api/v1/payloads/{hash}. The detail doc is its own envelope — the
 * inventory row and the static-analysis and yara docs beside it — so the
 * page's `CapturedPayload` is rebuilt from `inventory` and the analysis is
 * reduced over the whole envelope. `risk` is the risk the static-analysis
 * doc itself carries; there is no endpoint that scores it separately. */
const getPayloadAnalysis: Backend['getPayloadAnalysis'] = async (hash) => {
  const wire = await get<PayloadDetailWire>(
    'getPayloadAnalysis',
    `/api/v1/payloads/${encodeURIComponent(hash)}`,
    {},
    { user: callerOf() },
  )
  if (!wire) return null
  // No inventory row is not "no such payload": the backend answers 404 for that. It means the file left the
  // store while its analyses stayed (APIARY#4078), so the page renders them with a note instead of not-found.
  const payload = wire.inventory
    ? capturedPayload({ ...wire.inventory, _doc_id: hash })
    : absentPayload(wire.hash || hash, wire.size_bytes)
  return payloadAnalysis(
    wire,
    payload,
    wire.analysis?.Analysis?.StaticRiskScore ?? 0,
  )
}

/** GET /api/v1/sandbox/{job}, and for a Windows run the golden image it
 * ran on (GET /api/v1/sandbox/golden-image-status, sandbox_submit.rs): the
 * page notes a stale or unverified image beside the verdict. Both are
 * mounted reads. An unconfigured image, or one the backend cannot answer
 * for, leaves the note off. */
/** The full CAPE report for one payload, verbatim (detail.rs `cape_raw`). Not mounted: the main backend serves it. */
const getCapeRaw: Backend['getCapeRaw'] = (sha) =>
  get<Record<string, unknown>>(
    'getCapeRaw',
    `/api/v1/cape/${encodeURIComponent(sha)}/raw`,
  )

const getSandboxRun: Backend['getSandboxRun'] = async (job) => {
  const wire = await get<SandboxRunDetailWire>(
    'getSandboxRun',
    `/api/v1/sandbox/${encodeURIComponent(job)}`,
    {},
    { mounted: true, user: callerOf() },
  )
  if (!wire) return null
  const run = sandboxRun(wire)
  if (run.route.name !== 'windows-kvm') return run
  const status = await get<Record<string, unknown> & { configured: boolean }>(
    'getSandboxRun',
    '/api/v1/sandbox/golden-image-status',
    {},
    { mounted: true },
  ).catch(() => null)
  const image = status ? goldenImageStatus(status) : undefined
  return image ? { ...run, goldenImage: image } : run
}

/** The Windows sandbox's live detonation (sandbox_submit.rs `/api/v1/sandbox/vnc`).
 * Mounted: it reads the spool straight off the host's disk. The endpoint
 * answers 404 for three different "nothing is running" reasons — no VNC
 * bridge configured, no request dir, no live detonation — so a 404 reads
 * as not-running rather than as an error, which is what it means. */
const getSandboxLiveStatus: Backend['getSandboxLiveStatus'] = async () => {
  const wire = await get<SandboxVncStatusWire>(
    'getSandboxLiveStatus',
    '/api/v1/sandbox/vnc',
    {},
    { mounted: true },
  )
  return wire ? { running: true, job: wire.sha256 } : { running: false }
}

/** The same endpoint's bridge WebSocket, for the noVNC viewer (dash#305).
 * Admin-only (authorize.ts): watching a live detonation is at least as
 * sensitive as downloading the sample, so only an admin's page learns where
 * the bridge is. The bridge itself drops keyboard, pointer and clipboard
 * messages; the viewer is view-only on top. */
const getSandboxVncBridge: Backend['getSandboxVncBridge'] = async () => {
  const wire = await get<SandboxVncStatusWire>(
    'getSandboxVncBridge',
    '/api/v1/sandbox/vnc',
    {},
    { mounted: true },
  )
  return wire?.bridge_ws ? { job: wire.sha256, bridge: wire.bridge_ws } : null
}

/** The admin-only credential pairs (D4). The BFF refuses the query to a viewer
 * (authorize.ts); the backend answers the pairs with their counts. */
type CredentialPairsWire = {
  pairs: Array<{ username: string; password: string; count: number }>
}
const getCredentialPairs: Backend['getCredentialPairs'] = async () => {
  const wire = await get<CredentialPairsWire>(
    'getCredentialPairs',
    '/api/v1/overview/credential-pairs',
  )
  return (wire?.pairs ?? []).map((pair) => ({
    username: pair.username,
    password: pair.password,
    count: pair.count,
  }))
}

const getPortDemand: Backend['getPortDemand'] = async () =>
  (await get<PortDemand>('getPortDemand', '/api/v1/port-demand')) ?? null

const getGhidraAnalysis: Backend['getGhidraAnalysis'] = async (sha) => {
  const wire = await get<GhidraRunDetailWire>(
    'getGhidraAnalysis',
    `/api/v1/ghidra/${encodeURIComponent(sha)}`,
    undefined,
    { mounted: true },
  )
  return wire ? ghidraAnalysis(wire) : null
}

const getCapeRun: Backend['getCapeRun'] = async (sha) => {
  const wire = await get<CapeRunWire>(
    'getCapeRun',
    `/api/v1/cape/${encodeURIComponent(sha)}`,
  )
  return wire ? capeRun(wire) : null
}

const getCapeRuns: Backend['getCapeRuns'] = async () =>
  capeRuns(
    (await get<CapeRunPageWire>('getCapeRuns', '/api/v1/store/cape', {
      offset: 0,
      size: 25,
    })) ?? { total: 0, rows: [] },
  )

const getGithubAnalysis: Backend['getGithubAnalysis'] = async (sha) => {
  const wire = await get<GithubAnalysisWire>(
    'getGithubAnalysis',
    `/api/v1/github-analysis/${encodeURIComponent(sha)}`,
    undefined,
    { mounted: true },
  )
  return wire ? githubAnalysis(wire) : null
}

const getGithubAnalyses: Backend['getGithubAnalyses'] = async () =>
  githubAnalysisPage(
    (await get<GithubAnalysisPageWire>(
      'getGithubAnalyses',
      '/api/v1/store/github-analysis',
      { offset: 0, size: 25 },
    )) ?? { total: 0, rows: [] },
  )

/** GET /api/v1/revdeck/{sha} (detail.rs `revdeck_run`) serves the doc's
 * `revdeck` field, which is the producer's own output (`{exit_status,
 * revdeck: {...answer}, sha256, requested_at, completed_at, …}`) nested under
 * that label by the importer. So the response is that wrapper and the answer is
 * its `revdeck`. The page read one level too deep and answered "RevDeck has not
 * analyzed this sample" for every run (APIARY#4078); a response with the extra
 * level (`{revdeck: wrapper}`) is still read. A failed run has `revdeck: null`
 * and no answer. */
type RevDeckWrapperWire = {
  revdeck?: RevDeckRunWire | null
  sha256?: string
  requested_at?: string
  completed_at?: string
}
const hasRevDeckAnswer = (value: unknown): value is RevDeckWrapperWire =>
  typeof value === 'object' && value !== null && 'revdeck' in value
const getRevDeckRun: Backend['getRevDeckRun'] = async (sha) => {
  const wire = await get<RevDeckWrapperWire>(
    'getRevDeckRun',
    `/api/v1/revdeck/${encodeURIComponent(sha)}`,
  )
  const wrapper = hasRevDeckAnswer(wire?.revdeck) ? wire.revdeck : wire
  const run = wrapper?.revdeck
  if (wire)
    return run
      ? revDeckRun(
          run,
          wrapper.sha256 ?? sha,
          wrapper.completed_at ?? wrapper.requested_at ?? '',
        )
      : null
  // APIARY#4338 part C: most runs are the Rev·Deck part of a Ghidra analysis
  // (the GPU queue's `embedded` mode), which revdeck-analysis-v1 never holds.
  const ghidra = await get<GhidraRunDetailWire>(
    'getRevDeckRun',
    `/api/v1/ghidra/${encodeURIComponent(sha)}`,
    undefined,
    { mounted: true },
  )
  const g = ghidra?.ghidra
  return g?.revdeck?.answer
    ? revDeckRun(g.revdeck, sha, g.completed_at || g.requested_at, 'embedded')
    : null
}

/** APIARY#4338 part C: steer a Rev·Deck run. The backend validates the action
 * and drops a marker into the Ghidra request spool; the analysis worker queues
 * the turn on the GPU queue. Administrators only (backend `revdeck_actions.rs`). */
const revDeckAction: Backend['revDeckAction'] = async (sha, target, action) => {
  if (!/^[0-9a-f]{64}$/.test(sha))
    throw new ApiError('invalid', 'revDeckAction', {
      detail: 'not a sample hash',
    })
  const body =
    action.action === 'approve' || action.action === 'skip'
      ? {
          action: action.action,
          target,
          step: {
            tool: action.step.tool,
            ...(action.step.function ? { function: action.step.function } : {}),
            ...(action.step.args ? { args: action.step.args } : {}),
          },
        }
      : { ...action, target }
  await post<{ queued: boolean }>(
    'revDeckAction',
    `/api/v1/revdeck/${sha}/actions`,
    body,
    { mounted: true, user: callerOf() },
  )
  const labels: Record<RevDeckAction['action'], string> = {
    ask: 'Question queued for Rev·Deck',
    approve: 'Step approved',
    skip: 'Step skipped',
    continue: 'Rev·Deck continues automatically',
    finish: 'Verdict requested',
    stop: 'Rev·Deck run stopped',
    mode: 'Follow-up mode changed',
    budget: 'Follow-up budget changed',
  }
  return labels[action.action]
}

/** One whole tool output of a Rev·Deck run (APIARY#4173). The transcript keeps
 * a preview and the key; the whole text sits in the run's transcript artifact
 * (`{sha}_revdeck_transcript.json` or `{sha}_ghidra_revdeck_transcript.json`,
 * ghidra-report-artifacts-v1), served by artifacts.rs `download`. The file name
 * and key come from the record, so both are checked against the only shapes
 * the worker writes before they reach a URL. */
const REVDECK_ARTIFACT = /^[0-9a-f]{64}_(?:ghidra_)?revdeck_transcript\.json$/
const getRevDeckOutput: Backend['getRevDeckOutput'] = async (
  sha,
  filename,
  ref,
) => {
  if (
    !/^[0-9a-f]{64}$/.test(sha) ||
    !REVDECK_ARTIFACT.test(filename) ||
    !filename.startsWith(sha) ||
    !/^o\d{1,6}$/.test(ref)
  )
    return null
  const response = await raw(
    `/api/v1/artifacts/ghidra/${sha}/${filename}`,
    {},
    'getRevDeckOutput',
  )
  if (response.status === 404) return null
  const doc = (await response.json()) as { outputs?: Record<string, unknown> }
  const output = doc.outputs?.[ref]
  return typeof output === 'string' ? output : null
}

const getRevDeckRuns: Backend['getRevDeckRuns'] = async () =>
  revDeckRuns(
    (await get<RevDeckRunPageWire>('getRevDeckRuns', '/api/v1/store/revdeck', {
      offset: 0,
      size: 25,
    })) ?? { total: 0, rows: [] },
  )

const getArtifacts: Backend['getArtifacts'] = async (kind, key) => {
  const wire = await get<ArtifactListWire>(
    'getArtifacts',
    `/api/v1/artifacts/${encodeURIComponent(kind)}/${encodeURIComponent(key)}`,
  )
  return wire ? artifactRows(wire) : null
}

/** One artifact's bytes. `GET /api/v1/artifacts/{kind}/{key}/{filename}`
 * answers the reassembled body directly with the stored content-type in a
 * header (artifacts.rs `download`), not a JSON envelope — so this is one
 * request read as a blob, and the page's `contentType` comes off that
 * header rather than a second lookup. A 404 is the store's own "no such
 * artifact", which is this query's null. */
const getArtifactFile: Backend['getArtifactFile'] = async (
  kind,
  key,
  filename,
) => {
  const response = await raw(
    `/api/v1/artifacts/${encodeURIComponent(kind)}/${encodeURIComponent(key)}/${encodeURIComponent(filename)}`,
  )
  if (response.status === 404) return null
  return {
    filename,
    kind,
    contentType:
      response.headers.get('content-type') ?? 'application/octet-stream',
    body: new Uint8Array(await response.arrayBuffer()),
  }
}

/** GET /api/v1/analysis/runs (apiary-dashboard#578): the results page's runs,
 * one page at a time. The backend reads every source, merges, filters,
 * counts and formats them; this hands its answer on as it comes. Mounted
 * and scoped to the caller like the workbench run list. A backend without
 * the route answers 404, which is thrown, not read as "no runs". */
const getAnalysisRuns: Backend['getAnalysisRuns'] = async (query) =>
  (await request<AnalysisRunsPage>('getAnalysisRuns', '/api/v1/analysis/runs', {
    method: 'GET',
    search: {
      ...eventWindow(query.range ?? 'all'),
      tab: query.tab,
      path: query.path,
      status: query.status,
      hash: query.hash,
      page: query.page,
      cursor: query.cursor,
      tz: query.tz,
    },
    mounted: true,
    user: callerOf(),
    missing: 'throw',
  }))!

/** GET /api/v1/analysis/performance, for the caller's own scope. */
const getAnalysisPerformance: Backend['getAnalysisPerformance'] = async (
  range,
  by,
) =>
  (await request<PerformanceWire>(
    'getAnalysisPerformance',
    '/api/v1/analysis/performance',
    {
      method: 'GET',
      search: { ...eventWindow(range), by },
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/payloads/{hash}/static (dash#596): the payload's whole static
 * analysis as display regions, handed on as the backend wrote it. */
const getPayloadStatic: Backend['getPayloadStatic'] = async (hash, query) =>
  (await request<PayloadStaticPage>(
    'getPayloadStatic',
    `/api/v1/payloads/${encodeURIComponent(hash)}/static`,
    {
      method: 'GET',
      search: { strings_page: query.stringsPage, tz: query.tz },
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/payloads/{hash}/runs (dash#596, #580): the payload's runs for
 * the run view and the selected run, handed on as the backend wrote them. */
const getPayloadRuns: Backend['getPayloadRuns'] = async (hash, query) =>
  (await request<PayloadRunsPage>(
    'getPayloadRuns',
    `/api/v1/payloads/${encodeURIComponent(hash)}/runs`,
    {
      method: 'GET',
      search: { run: query.run, kind: query.kind, tz: query.tz },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/records/{analyzer_id} (APIARY#4182): what
 * one sandbox analyzer of a run recorded, handed on as the backend wrote it. */
const getRunRecords: Backend['getRunRecords'] = async (runId, analyzerId, tz) =>
  (await request<RunRecords>(
    'getRunRecords',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/records/${encodeURIComponent(analyzerId)}`,
    {
      method: 'GET',
      search: { tz },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/related (apiary-dashboard#732): other
 * samples' runs with evidence in common, handed on as the backend wrote it. */
const getDerivations: Backend['getDerivations'] = async (
  hash,
  direction,
  after,
) =>
  (await request<DerivationsWire>(
    'getDerivations',
    `/api/v1/payloads/${encodeURIComponent(hash)}/derivations`,
    {
      method: 'GET',
      search: { direction, after },
      user: callerOf(),
      missing: 'throw',
    },
  ))!

const getDocumentPages: Backend['getDocumentPages'] = async (hash) =>
  request<DocumentPagesWire>(
    'getDocumentPages',
    `/api/v1/payloads/${encodeURIComponent(hash)}/pages`,
    { method: 'GET', user: callerOf() },
  )

/** GET /api/v1/dns/history (APIARY#4734), handed on as the backend wrote it. */
const getDnsHistory: Backend['getDnsHistory'] = async (name, page, tz) =>
  (await request<DnsHistory>('getDnsHistory', '/api/v1/dns/history', {
    method: 'GET',
    search: { name, page, tz },
    mounted: true,
    user: callerOf(),
    missing: 'throw',
  }))!

const getRelatedRuns: Backend['getRelatedRuns'] = async (runId, page, tz) =>
  (await request<RelatedRuns>(
    'getRelatedRuns',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/related`,
    {
      method: 'GET',
      search: { page, tz },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}
 * (apiary-dashboard#612): the run viewer's shell, handed on as the backend
 * wrote it. */
const getRunViewer: Backend['getRunViewer'] = async (runId, analyzerId, tz) =>
  (await request<RunViewer>(
    'getRunViewer',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}`,
    {
      method: 'GET',
      search: { tz },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/results
 * (apiary-dashboard#612): the run viewer's Results menu, handed on. */
const getRunViewerResults: Backend['getRunViewerResults'] = async (
  runId,
  analyzerId,
) =>
  (await request<RunViewerResults>(
    'getRunViewerResults',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/results`,
    {
      method: 'GET',
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/processes
 * (apiary-dashboard#612, step 2): one page of the process tree from payload
 * start, filtered by the backend, handed on. */
const getRunViewerProcesses: Backend['getRunViewerProcesses'] = async (
  runId,
  analyzerId,
  q,
  important,
  page,
) =>
  (await request<RunViewerProcesses>(
    'getRunViewerProcesses',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/processes`,
    {
      method: 'GET',
      search: {
        q: q || undefined,
        important: important ? 'true' : undefined,
        page: page > 1 ? String(page) : undefined,
      },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/processes/{pid}
 * (apiary-dashboard#612, step 2a): one process for the details drawer,
 * handed on. */
const getRunViewerProcess: Backend['getRunViewerProcess'] = async (
  runId,
  analyzerId,
  pid,
) =>
  (await request<RunViewerProcessDetail>(
    'getRunViewerProcess',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/processes/${encodeURIComponent(String(pid))}`,
    {
      method: 'GET',
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/processes/{pid}/detail
 * (apiary-dashboard#612, step 7): one process in full, handed on. */
const getRunViewerProcessDetail: Backend['getRunViewerProcessDetail'] = async (
  runId,
  analyzerId,
  pid,
) =>
  (await request<RunViewerProcessFull>(
    'getRunViewerProcessDetail',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/processes/${encodeURIComponent(String(pid))}/detail`,
    {
      method: 'GET',
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET .../processes/{pid}/events/{kind} (apiary-dashboard#612, step 8):
 * one events table of the process, segment, filter and page handed to the
 * backend, its answer handed on. */
const getRunViewerProcessEvents: Backend['getRunViewerProcessEvents'] = async (
  runId,
  analyzerId,
  pid,
  kind,
  from,
  to,
  q,
  view,
  page,
) =>
  (await request<RunViewerProcessEvents>(
    'getRunViewerProcessEvents',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/processes/${encodeURIComponent(String(pid))}/events/${encodeURIComponent(kind)}`,
    {
      method: 'GET',
      search: {
        from: from === null ? undefined : String(from),
        to: to === null ? undefined : String(to),
        q: q || undefined,
        view: view === 'raw' ? 'raw' : undefined,
        page: page > 1 ? String(page) : undefined,
      },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET .../processes/{pid}/behaviours/{behaviour}?event=N
 * (apiary-dashboard#612, step 9): one behaviour at one of its events, handed
 * on. */
const getRunViewerBehaviour: Backend['getRunViewerBehaviour'] = async (
  runId,
  analyzerId,
  pid,
  behaviour,
  event,
) =>
  (await request<RunViewerBehaviour>(
    'getRunViewerBehaviour',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/processes/${encodeURIComponent(String(pid))}/behaviours/${encodeURIComponent(behaviour)}`,
    {
      method: 'GET',
      search: { event: event > 1 ? String(event) : undefined },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/network/{tab}/{row}
 * (apiary-dashboard#612, steps 3a, 3b, 3d): one row's detail dialog, handed
 * on. */
const getRunViewerRow: Backend['getRunViewerRow'] = async (
  runId,
  analyzerId,
  tab,
  row,
  streamIndex,
  page,
  all,
) =>
  (await request<RunViewerRowDetail>(
    'getRunViewerRow',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/network/${encodeURIComponent(tab)}/${encodeURIComponent(String(row))}`,
    {
      method: 'GET',
      search: {
        stream: streamIndex > 1 ? String(streamIndex) : undefined,
        page: page > 1 ? String(page) : undefined,
        all: all ? 'true' : undefined,
      },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/network/{tab}
 * (apiary-dashboard#612, step 3): one tab of the Network section, filtered
 * and paged by the backend, handed on. */
const getRunViewerNetwork: Backend['getRunViewerNetwork'] = async (
  runId,
  analyzerId,
  tab,
  q,
  important,
  page,
) =>
  (await request<RunViewerNetwork>(
    'getRunViewerNetwork',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/network/${encodeURIComponent(tab)}`,
    {
      method: 'GET',
      search: {
        q: q || undefined,
        important: important ? 'true' : undefined,
        page: page > 1 ? String(page) : undefined,
      },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/{files|debug}
 * (apiary-dashboard#612, step 4): the Files or Debug section, filtered and
 * paged by the backend, handed on. */
const viewerRecordsTable =
  <T = RunViewerRecordsTable>(
    name:
      | 'getRunViewerFiles'
      | 'getRunViewerDebug'
      | 'getRunViewerPages'
      | 'getRunViewerBehaviours',
    section: 'files' | 'debug' | 'pages' | 'behaviours',
  ) =>
  async (
    runId: string,
    analyzerId: string,
    q: string,
    important: boolean,
    page: number,
    unresolved = false,
  ) =>
    (await request<T>(
      name,
      `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/${section}`,
      {
        method: 'GET',
        search: {
          q: q || undefined,
          unresolved: section === 'pages' && unresolved ? 'true' : undefined,
          important: important ? 'true' : undefined,
          page: page > 1 ? String(page) : undefined,
        },
        mounted: true,
        user: callerOf(),
        missing: 'throw',
      },
    ))!
const getRunViewerFiles: Backend['getRunViewerFiles'] = viewerRecordsTable(
  'getRunViewerFiles',
  'files',
)
const getRunViewerDebug: Backend['getRunViewerDebug'] = viewerRecordsTable(
  'getRunViewerDebug',
  'debug',
)
/** GET .../viewer/{analyzer_id}/pages and .../behaviours (#612, step 5). */
const getRunViewerPages: Backend['getRunViewerPages'] =
  viewerRecordsTable<RunViewerPages>('getRunViewerPages', 'pages')
const getRunViewerBehaviours: Backend['getRunViewerBehaviours'] =
  viewerRecordsTable('getRunViewerBehaviours', 'behaviours')

/** GET .../viewer/{analyzer_id}/navigation (#735), handed on. */
const getRunViewerNavigation: Backend['getRunViewerNavigation'] = async (
  runId,
  analyzerId,
  order,
) =>
  (await request<RunViewerNavigation>(
    'getRunViewerNavigation',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzerId)}/navigation`,
    {
      method: 'GET',
      search: { order },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** How many of the operator's runs the workbench tab lists (the rest are in
 * the merged run list below it). */
const RECENT_RUNS = 10

/** The workbench tab's "My recent runs": the newest page of the run list
 * (dash#554 cursor paging), and its total. */
const getRecentWorkbenchRuns: Backend['getRecentWorkbenchRuns'] = async (
  range,
  view,
) => {
  const wire = await get<WorkbenchRunListWire>(
    'getRecentWorkbenchRuns',
    '/api/v1/workbench/runs',
    {
      limit: view?.size ?? RECENT_RUNS,
      paging: 'cursor',
      ...eventWindow(range ?? 'all'),
      archived: view?.archived,
      order: view?.order,
      mine: view?.mine ? 'true' : undefined,
    },
    { mounted: true, user: callerOf() },
  )
  if (!wire) return { runs: [], total: 0, quota: null }
  const runs = workbenchRuns(wire)
  return { runs, total: wire.total ?? runs.length, quota: wire.quota ?? null }
}

/** POST /api/v1/workbench/runs/archive (apiary-dashboard#607): the backend
 * scopes, changes, audits and counts. */
const archiveRuns: Backend['archiveRuns'] = async (ids, archived) =>
  (await request<ArchiveRunsWire>(
    'archiveRuns',
    '/api/v1/workbench/runs/archive',
    {
      method: 'POST',
      body: { ids, archived },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/targets (#578): the new-run dialog's sample picker,
 * as the backend lists and labels it. */
const getRunTargets: Backend['getRunTargets'] = async (query) =>
  (await request<RunTargets>('getRunTargets', '/api/v1/workbench/targets', {
    method: 'GET',
    search: { q: query.q?.trim() || undefined, selected: query.selected },
    user: callerOf(),
    missing: 'throw',
  }))!

/** GET /api/v1/workbench/recipes on the mounted instance: the saved recipes
 * the caller can see, for the new-run dialog. */
const getWorkbenchRecipes: Backend['getWorkbenchRecipes'] = async () =>
  savedWorkbenchRecipes(
    (await get<WorkbenchRecipeListWire>(
      'getWorkbenchRecipes',
      '/api/v1/workbench/recipes',
      {},
      { mounted: true, user: callerOf() },
    )) ?? { recipes: [] },
  )

/** GET /api/v1/gpu-queue/page (#578): one page of the jobs waiting for,
 * holding or done with the GPU, as the backend pages, counts and formats it. */
const getGpuQueuePage: Backend['getGpuQueuePage'] = async (query) =>
  (await request<GpuQueuePage>('getGpuQueuePage', '/api/v1/gpu-queue/page', {
    method: 'GET',
    search: {
      status: query.status,
      page: query.page,
      cursor: query.cursor,
      tz: query.tz,
    },
    user: callerOf(),
    missing: 'throw',
  }))!

const getAnalyzerCatalog: Backend['getAnalyzerCatalog'] = async (hash, url) => {
  // APIARY#4221: the catalog for a URL target (checked by the backend, never fetched).
  const wire = await get<AnalyzerCatalogWire>(
    'getAnalyzerCatalog',
    '/api/v1/workbench/analyzers',
    url ? { url } : { hash },
    { mounted: true },
  )
  return wire ? analyzerCatalog(wire) : null
}

/** The queueing half of a payload's follow-up actions. `sandbox` and
 * `ghidra` submit to their own spool-mounted endpoints; `github` submits
 * for publication (mounted, `confirm: 'publish'` is the backend's own
 * required literal). `pdf` has no submit endpoint in the canonical list —
 * the report route is the generated-reports store, a different thing —
 * so that one action is refused as unavailable rather than claiming it
 * started (the menu shows it disabled). */
const queuePayloadAction: Backend['queuePayloadAction'] = async (
  hash,
  action,
) => {
  if (action === 'pdf')
    throw new ApiError('unavailable', 'queuePayloadAction', {
      detail:
        'PDF report generation has no backend endpoint yet: nothing was queued',
    })
  const mounted = { mounted: true, user: callerOf() }
  if (action === 'sandbox')
    await post<SandboxSubmitWire>(
      'queuePayloadAction',
      '/api/v1/sandbox/submit',
      { hash },
      mounted,
    )
  else
    await post<GhidraSubmitWire>(
      'queuePayloadAction',
      '/api/v1/ghidra/submit',
      { hash },
      mounted,
    )
  const labels = {
    sandbox: 'Sandbox detonation queued',
    ghidra: 'Ghidra decompilation queued on the GPU queue',
  } as const
  return labels[action]
}

/** GET /api/v1/analysis/runs/paths (#579): one payload's analysis paths,
 * each with its newest run or why it has none. The backend merges the runs
 * and reads the payload's readiness catalog; this hands its answer on. */
const getAnalysisPaths: Backend['getAnalysisPaths'] = async (hash, tz) =>
  (await request<PayloadAnalysisPaths>(
    'getAnalysisPaths',
    '/api/v1/analysis/runs/paths',
    {
      method: 'GET',
      search: { hash, tz },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/workbench/runs/{id}: one run with its children, scoped by the
 * backend to the caller (every account's for an administrator). */
const getWorkbenchRun: Backend['getWorkbenchRun'] = async (id) => {
  const wire = await get<WorkbenchRunEnvelopeWire>(
    'getWorkbenchRun',
    `/api/v1/workbench/runs/${encodeURIComponent(id)}`,
    {},
    { mounted: true, user: callerOf() },
  )
  return wire ? workbenchRun(wire.run) : null
}

/** APIARY#4399: the administrators' tags on a run. The backend's answer is
 * handed on as it is. */
const runTagsPath = (runId: string) =>
  `/api/v1/workbench/runs/${encodeURIComponent(runId)}/tags`

// Following finished runs (APIARY#4705), handed on as the backend wrote it.
const SUBSCRIPTIONS = '/api/v1/workbench/subscriptions'
const subscriptionPath = (id: string) =>
  `${SUBSCRIPTIONS}/${encodeURIComponent(id)}`

const getRunSubscriptions: Backend['getRunSubscriptions'] = async (tz) =>
  (await request<RunSubscriptions>('getRunSubscriptions', SUBSCRIPTIONS, {
    method: 'GET',
    search: { tz },
    user: callerOf(),
    missing: 'throw',
  }))!

const getRunSubscriptionPreview: Backend['getRunSubscriptionPreview'] = async (
  filter,
) =>
  (await request<RunSubscriptionPreview>(
    'getRunSubscriptionPreview',
    `${SUBSCRIPTIONS}/preview`,
    {
      method: 'GET',
      search: { ...filter },
      user: callerOf(),
      missing: 'throw',
    },
  ))!

const getRunUpdates: Backend['getRunUpdates'] = async (q, tz) =>
  (await request<RunUpdates>('getRunUpdates', `${SUBSCRIPTIONS}/updates`, {
    method: 'GET',
    search: { ...q, unread: q.unread ? 'true' : undefined, tz },
    user: callerOf(),
    missing: 'throw',
  }))!

const saveRunSubscription: Backend['saveRunSubscription'] = async ({
  id,
  ...body
}) =>
  (await request<{ id: string; revision: number }>(
    'saveRunSubscription',
    id ? subscriptionPath(id) : SUBSCRIPTIONS,
    {
      method: id ? 'PUT' : 'POST',
      body,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

const deleteRunSubscription: Backend['deleteRunSubscription'] = async (id) =>
  (await request<{ deleted: string }>(
    'deleteRunSubscription',
    subscriptionPath(id),
    { method: 'DELETE', user: callerOf(), missing: 'throw' },
  ))!

const markRunUpdatesRead: Backend['markRunUpdatesRead'] = async (ids) =>
  (await request<{ marked: number }>(
    'markRunUpdatesRead',
    `${SUBSCRIPTIONS}/updates/read`,
    { method: 'POST', body: { ids }, user: callerOf(), missing: 'throw' },
  ))!

const getRunTags: Backend['getRunTags'] = (runId) =>
  get<RunTagsWire>(
    'getRunTags',
    runTagsPath(runId),
    {},
    { mounted: true, user: callerOf() },
  )

const addRunTag: Backend['addRunTag'] = async (runId, label) =>
  (await request<RunTagsWire>('addRunTag', runTagsPath(runId), {
    method: 'POST',
    body: { label },
    mounted: true,
    user: callerOf(),
    missing: 'throw',
  }))!

const removeRunTag: Backend['removeRunTag'] = async (runId, tagId) =>
  (await request<RunTagsWire>(
    'removeRunTag',
    `${runTagsPath(runId)}/${encodeURIComponent(tagId)}`,
    { method: 'DELETE', mounted: true, user: callerOf(), missing: 'throw' },
  ))!

/** APIARY#4666: notes on moments of a run's recording. The backend that
 * holds the run's files answers, and its answer is handed on as it is. */
const runNotesPath = (runId: string, analyzer: string) =>
  `/api/v1/workbench/runs/${encodeURIComponent(runId)}/viewer/${encodeURIComponent(analyzer)}/notes`

const getRunNotes: Backend['getRunNotes'] = (runId, analyzer) =>
  get<RunNotesWire>(
    'getRunNotes',
    runNotesPath(runId, analyzer),
    {},
    { mounted: true, user: callerOf() },
  )

const addRunNote: Backend['addRunNote'] = async (runId, analyzer, note) =>
  (await request<RunNotesWire>('addRunNote', runNotesPath(runId, analyzer), {
    method: 'POST',
    body: note satisfies NewRunNote,
    mounted: true,
    user: callerOf(),
    missing: 'throw',
  }))!

const editRunNote: Backend['editRunNote'] = async (
  runId,
  analyzer,
  noteId,
  text,
  version,
) =>
  (await request<RunNotesWire>(
    'editRunNote',
    `${runNotesPath(runId, analyzer)}/${encodeURIComponent(noteId)}`,
    {
      method: 'PUT',
      body: { text, version },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

const removeRunNote: Backend['removeRunNote'] = async (
  runId,
  analyzer,
  noteId,
) =>
  (await request<RunNotesWire>(
    'removeRunNote',
    `${runNotesPath(runId, analyzer)}/${encodeURIComponent(noteId)}`,
    { method: 'DELETE', mounted: true, user: callerOf(), missing: 'throw' },
  ))!

/** APIARY#4399: the backend's answer is handed on as it is. */
const getRunFamilyHints: Backend['getRunFamilyHints'] = (runId) =>
  get<FamilyHintsWire>(
    'getRunFamilyHints',
    `/api/v1/workbench/runs/${encodeURIComponent(runId)}/family-hints`,
    {},
    { mounted: true, user: callerOf() },
  )

/** APIARY#4399: the backend reads the request itself; the page only names it. */
const explanationPath = (runId: string, analyzer: string) =>
  `/api/v1/workbench/runs/${encodeURIComponent(runId)}/explanations/${encodeURIComponent(analyzer)}`

const getRequestExplanation: Backend['getRequestExplanation'] = (
  runId,
  analyzer,
  row,
) =>
  get<RequestExplanationWire>(
    'getRequestExplanation',
    explanationPath(runId, analyzer),
    { request: row },
    { mounted: true, user: callerOf() },
  )

const requestExplanation: Backend['requestExplanation'] = async (
  runId,
  analyzer,
  row,
) =>
  (await request<RequestExplanationWire>(
    'requestExplanation',
    explanationPath(runId, analyzer),
    {
      method: 'POST',
      body: { request: row },
      mounted: true,
      user: callerOf(),
      missing: 'throw',
    },
  ))!

/** GET /api/v1/payloads/{hash}/analysis (#579): the payload analysis page's
 * summary, written out by the backend. Null when no payload has the hash. */
const getPayloadAnalysisSummary: Backend['getPayloadAnalysisSummary'] = async (
  hash,
  tz,
) =>
  await request<PayloadAnalysisSummary>(
    'getPayloadAnalysisSummary',
    `/api/v1/payloads/${encodeURIComponent(hash)}/analysis`,
    { method: 'GET', search: { tz }, user: callerOf() },
  )

/** GET /api/v1/payloads/{hash}/analysis/indicators (#579): one page of the
 * latest analysis's indicators, paged by the backend's cursor. */
const getPayloadAnalysisIndicators: Backend['getPayloadAnalysisIndicators'] =
  async (hash, query) =>
    (await request<CursorPage<PayloadIndicatorRow>>(
      'getPayloadAnalysisIndicators',
      `/api/v1/payloads/${encodeURIComponent(hash)}/analysis/indicators`,
      {
        method: 'GET',
        search: { cursor: query.cursor },
        user: callerOf(),
        missing: 'throw',
      },
    ))!

const RECORD_KINDS: ReadonlySet<string> = new Set<RecordKind>([
  'payload',
  'sandbox',
  'ghidra',
  'revdeck',
  'cape',
  'github-analysis',
  'llm-analysis',
  'ml-anomaly',
])

/** GET /api/v1/record-fields/{kind}/{id} (APIARY#4373): the answer is handed
 * on unchanged. The kind is one of the eight, checked here: a server function
 * is called with whatever a browser sends, and encoding would not stop `..`
 * from naming another path. */
const getRecordFields: Backend['getRecordFields'] = async (kind, id, query) => {
  if (!RECORD_KINDS.has(kind))
    throw new ApiError('invalid', 'getRecordFields', {
      detail: 'not a record kind',
    })
  return (await request<RecordFields>(
    'getRecordFields',
    `/api/v1/record-fields/${kind}/${encodeURIComponent(id)}`,
    {
      method: 'GET',
      search: { offset: query.offset, q: query.q, tz: query.tz },
      user: callerOf(),
      missing: 'throw',
    },
  ))!
}

/** GET /api/v1/payloads/{hash}/analysis/history (#579): one page of the
 * payload's deterministic runs, paged by the backend's cursor. */
const getPayloadAnalysisHistory: Backend['getPayloadAnalysisHistory'] = async (
  hash,
  query,
) =>
  (await request<CursorPage<PayloadAnalysisRunRow>>(
    'getPayloadAnalysisHistory',
    `/api/v1/payloads/${encodeURIComponent(hash)}/analysis/history`,
    {
      method: 'GET',
      search: { cursor: query.cursor, tz: query.tz },
      user: callerOf(),
      missing: 'throw',
    },
  ))!

// ---- the Monitor slice: overview, ML, LLM, campaigns, auth ------------------

/** GET /api/v1/overview/page (#578): one region of the overview's live
 * view. The backend composes the tiles, the timeline, the recent events,
 * the heatmap of the selected sensors, the map pins and the attack vectors,
 * filters them by the selection and writes every value out; this asks it
 * once and hands the answer on unchanged. */
const getOverviewPage = (async (query: OverviewPageQuery) =>
  (await request<unknown>('getOverviewPage', '/api/v1/overview/page', {
    method: 'GET',
    search: { ...query },
    user: callerOf(),
    missing: 'throw',
    // `sensors=` is a selection of none; absent is every sensor.
    keepEmpty: true,
  }))!) as Backend['getOverviewPage']

/** GET /api/v1/overview/dashboard — the four of the eighteen views tabs.
 *
 * `getOverviewViews` returns the whole `OverviewViews`, and the eighteen
 * slices of this one endpoint cover fifteen of its fields. The other twenty
 * come from elsewhere: ml-backlog, netflow, conformance (`anomaly-trend`),
 * CVEs and the OS/TCP/ICS/decoy/JA4/TLS/SSH/endlessh breakdowns are the
 * `/api/v1/charts/*` routes, read here through the chart proxy's own
 * `liveChart`. The attack vectors are not in this read: `getAttackVectors`
 * reads one sensor at a time (the panel shows one), where this used to make
 * one call per sensor that reported in the last 24 h, up to forty.
 *
 * `campaigns` and `payloads` are the two views the dashboard DOES carry, but
 * not in the shape the table renders: `payloads` is `DashboardPayloadRow`
 * (shasum, download path, count, a drill-down link and a VirusTotal link) and
 * the table wants kind/platform/size/verdict/sources/copies; `campaigns` is
 * not a dashboard slice at all. Both are filled from the endpoints that serve
 * them properly — `/api/v1/payloads?aggs=sources` (evidence's own query) and
 * `/api/v1/campaigns?size=15` — which is the same move the evidence and
 * sources slices already make. */
const getOverviewViews: Backend['getOverviewViews'] = async (view, section) => {
  // GET /api/v1/overview/views (#578): the deep-dive views' read. With a view
  // and section the backend reads only what that region draws; the rest comes
  // back empty (APIARY#4679).
  const page = await get<{
    dashboard: Dashboard | null
    payloads: PayloadPageWire | null
    campaigns: CampaignPageWire | null
    charts: { [TChart in ChartName]?: Charts[TChart] | null }
  }>('getOverviewViews', '/api/v1/overview/views', { view, section })
  const chart = <TChart extends ChartName>(name: TChart) =>
    page?.charts[name] ?? null
  const dashboard = page?.dashboard ?? null
  const payloads = page?.payloads ?? null
  const campaigns = page?.campaigns ?? null
  const osDistribution = chart('os-distribution')
  const tcpClusters = chart('tcp-stack-clusters')
  const icsFunctions = chart('ics-functions')
  const decoyRequests = chart('decoy-requests')
  const decoyClients = chart('decoy-client-fingerprints')
  const ja4h = chart('ja4h-fingerprints')
  const ja4l = chart('ja4l-fingerprints')
  const ja4x = chart('ja4x-fingerprints')
  const tls = chart('tls-fingerprints')
  const ssh = chart('ssh-fingerprints')
  const endlessh = chart('endlessh-held-histogram')
  const cves = chart('dionaea-cves')
  const mlBacklog = chart('ml-backlog')
  const netflowBytes = chart('netflow-bytes')
  const netflowPackets = chart('netflow-packets')
  const anomalyTrend = chart('anomaly-trend')
  return {
    // A missing dashboard leaves every field it fills unavailable.
    ...(dashboard ? toOverviewViews(dashboard) : DASHBOARD_GAPS),
    payloads: payloads ? capturedPayloads(payloads).payloads : null,
    campaigns: campaigns ? networkCampaigns(campaigns) : null,
    // charts.rs `anomaly_trend`: protocol-conformance violations per claimed
    // app protocol, hourly over 48 h (suricata anomaly events).
    conformance: mapped(anomalyTrend, seriesPoints),
    // A chart route with no answer (`null`) is unavailable, never an empty series.
    mlBacklog: mapped(mlBacklog, seriesPoints),
    netflowBytes: mapped(netflowBytes, seriesPoints),
    netflowPackets: mapped(netflowPackets, seriesPoints),
    cves: mapped(cves, barRows),
    osDistribution: mapped(osDistribution, pieRows),
    tcpClusters: mapped(tcpClusters, pieRows),
    icsFunctions: mapped(icsFunctions, barRows),
    decoyRequests: mapped(decoyRequests, barRows),
    decoyClients: mapped(decoyClients, barRows),
    ja4h: mapped(ja4h, barRows),
    ja4l: mapped(ja4l, barRows),
    ja4x: mapped(ja4x, barRows),
    tls: mapped(tls, barRows),
    ssh: mapped(ssh, barRows),
    endlessh: mapped(endlessh, barRows),
  }
}

/** Maps a chart the route answered, and passes its `null` (no route) through as unavailable. */
const mapped = <TWire, TRow>(
  wire: TWire | null,
  map: (w: TWire) => TRow,
): TRow | null => (wire === null ? null : map(wire))

/** The dashboard-endpoint fields, all unavailable when that endpoint has no answer. */
const DASHBOARD_GAPS: { [K in keyof DashboardViews]: null } = {
  heatmap: null,
  mapPoints: null,
  feeds: null,
  protocols: null,
  topIps: null,
  topPorts: null,
  countries: null,
  asns: null,
  providers: null,
  credentials: null,
  commands: null,
  clients: null,
  fingerprints: null,
  paths: null,
  alerts: null,
  alertCategories: null,
}

/** GET /api/v1/store/ml-anomalies + the ML documents the page needs, fanned out as one read.
 *
 * The ack sidecar and the stats rollup are the two things that cannot be
 * derived from the rows: `status` lives on the anomaly document but
 * `acknowledged` lives only in `/acks`, so the two stores are merged here
 * (the adapter owns the precedence), and `open` in `/stats` is an ALL-TIME
 * backlog, which is why it feeds its own labelled tile.
 *
 * The 24 h figures are a windowed read (`q`, the store's Lucene query).
 * `total24h` is the exact count in the window. The three breakdowns are
 * counted over the window's first rows, and `breakdownRows` says how many
 * when that is fewer than the total. A failed read is unavailable, not zero. */
const getMlAnomalies: Backend['getMlAnomalies'] = async () => {
  // GET /api/v1/ml-anomalies/page (#578): the page, acknowledgements, stats,
  // model health, the score timeline one row per instant, and the 24-hour
  // figures counted by the backend over the whole window.
  const page = await get<{
    page: StorePage<MlAnomalyRow> | null
    acks: MlAcks | null
    stats: MlAnomalyStats | null
    health: MlModelHealth[] | null
    scores: Array<{
      time: string
      isolation_forest: number
      lstm_ae: number
      hbos: number
    }>
    day: {
      total: number
      by_severity: KeyCountWire[]
      top_sources: KeyCountWire[]
      event_types: KeyCountWire[]
    } | null
  }>('getMlAnomalies', '/api/v1/ml-anomalies/page')
  const anomalies = toMlAnomalies(
    page?.page ?? { total: 0, rows: [] },
    page?.acks ?? {},
  )
  const day = page?.day ?? null
  return {
    // `folded` is the page's own client-side grouping (same address and
    // second), which the adapter omits by type. Against live rows it is 1 for
    // every row: each stored document is one anomaly, so no row is claimed to
    // stand for more than it is. `MlAnomaly extends Record<string, unknown>`,
    // so `Omit<MlAnomaly, 'folded'>` is structurally vacuous, which is why
    // the adapter's own return type cannot carry the field this adds.
    anomalies: anomalies.map((a) => ({ ...a, folded: 1 }) as MlAnomaly),
    total24h: day ? day.total : null,
    openBacklog: toOpenBacklog(page?.stats ?? { total: 0, open: 0 }),
    bySeverity: day && countRows(day.by_severity),
    topSources: day && countRows(day.top_sources),
    eventTypes: day && day.event_types.map((row) => row.key),
    scoreTimeline: (page?.scores ?? []).map((row) => ({
      time: row.time,
      isolationForest: row.isolation_forest,
      lstmAe: row.lstm_ae,
      hbos: row.hbos,
    })),
    modelHealth: (page?.health ?? []).map(toModelHealth),
  }
}

/** POST /api/v1/ml-anomalies/ack-all (detail.rs `ml_anomaly_ack_all`, L754).
 * The handler takes a JSON body even though every field has a default, so
 * `{}` is sent at minimum; the actor rides in it when there is one. The
 * sweep is the WHOLE index — every open anomaly, not the loaded page — so the
 * returned `changed` is what the backend says it changed and the page re-reads
 * the list for the rest. Admin-only by `authorize`, before this runs.
 *
 * One deliberate divergence from the page's own rule: a row carrying a DISPOSITION is
 * refused by this endpoint (the handler will not overwrite an operator
 * verdict with an acknowledgement), so a live `changed` can be lower than the
 * number of open rows on screen. That is the backend's own answer, not a
 * count of what was skipped. */
const acknowledgeAllAnomalies: Backend['acknowledgeAllAnomalies'] =
  async () => {
    await guardReadOnly('acknowledgeAllAnomalies')
    const actor = await actorOf()
    const wire = await postValue<MlAckAllResponse>(
      'acknowledgeAllAnomalies',
      '/api/v1/ml-anomalies/ack-all',
      actor ? { actor } : {},
    )
    return toAckAllCount(wire)
  }

/** The actor `detail.rs` stamps onto the ack and disposition documents. The
 * Rust tier has no session concept, so it is a body field on the stated trust
 * model that this process is the only caller and the service token gates it —
 * the same shape the settings slice's writes use (`actor_subject` /
 * `actor_username`), and for the same reason: read from the session this
 * process already holds, never from client input. A session that does not
 * resolve sends no actor at all, which records a blank actor — worse than no
 * attribution, never worse than a fabricated one.
 *
 * One store read per WRITE, not per id, so acking a page of 25 is one read and
 * twenty-five POSTs. */
const actorOf = async (): Promise<string> => (await sessionOf()).username

/** POST /api/v1/ml-anomalies/ack (detail.rs `ml_anomaly_ack`, L630) — one
 * anomaly per call, so N ids is N requests. `ack: false` un-acks, which is how
 * the anomaly panel's toggle reopens a row; the page's signature
 * `acknowledgeAnomalies(ids)` carries no flag, so the seam reads the intent
 * off the ids it was handed — every id is acked, which is what that query
 * means and what its only call site does. Returns how many
 * changed, read back off the records the POST wrote. */
const acknowledgeAnomalies: Backend['acknowledgeAnomalies'] = async (ids) => {
  await guardReadOnly('acknowledgeAnomalies')
  const actor = await actorOf()
  const records: MlAckRecord[] = []
  for (const key of ids)
    records.push(
      await post<MlAckRecord>(
        'acknowledgeAnomalies',
        '/api/v1/ml-anomalies/ack',
        mlAckBody(key, true, actor),
      ),
    )
  return toAckedCount(records)
}

/** POST /api/v1/ml-anomalies/disposition (detail.rs `ml_anomaly_disposition`,
 * L857) — the operator's verdict, written ONTO the anomaly document. The
 * response echoes what was sent, so the seam's `void` return drops it and the
 * page re-reads the anomaly. `mlDispositionBody`
 * refuses 'acknowledged': the backend's closed set is the three verdicts plus
 * the 'open' retraction, and the ack lives only in the sidecar, so nothing the
 * page can send is lost. */
const setAnomalyDisposition: Backend['setAnomalyDisposition'] = async (
  ids,
  status,
  reason,
) => {
  await guardReadOnly('setAnomalyDisposition')
  const actor = await actorOf()
  for (const key of ids)
    await post<MlDispositionResponse>(
      'setAnomalyDisposition',
      '/api/v1/ml-anomalies/disposition',
      mlDispositionBody(key, status, reason, actor),
    )
}

/** GET /api/v1/store/llm-analysis — one page, newest first. */
const getLlmAnalyses: Backend['getLlmAnalyses'] = async (page) => {
  const wire = await get<StorePage<LlmAnalysisRow>>(
    'getLlmAnalyses',
    '/api/v1/store/llm-analysis',
    storeSlice(page),
  )
  return storePaged(wire, wire?.rows.map(toLlmAnalysis) ?? [])
}

/** GET /api/v1/llm-search?q= (llm_search.rs `search`) — always HTTP 200, and
 * `available: false` is an ANSWER about the deployment (embeddings not
 * configured), not a failure: the page renders the backend's own reason. An
 * empty-but-configured search is `available: true` with no hits and stays one.
 *
 * An empty query never reaches the backend: `q` is required and a blank one
 * answers an error, so the page's no-search-yet state is returned here rather
 * than as a failed call. */
const semanticSearch: Backend['semanticSearch'] = async (query) => {
  if (!query.trim()) return { available: true, hits: [] }
  return toSemanticSearch(
    (await get<LlmSearchResponse>('semanticSearch', '/api/v1/llm-search', {
      q: query.trim(),
    })) ?? { available: false, reason: 'the backend returned no body' },
  )
}

/** GET /api/v1/store/agent-campaigns — one page, newest first, of one
 * category or all; `counts` holds every category's campaigns either way. */
const getAgentCampaigns: Backend['getAgentCampaigns'] = async (
  page,
  category,
) => {
  const wire = await get<StorePage<AgentCampaignRow>>(
    'getAgentCampaigns',
    '/api/v1/store/agent-campaigns',
    { ...storeSlice(page), aggs: 'counts', facet: category },
  )
  return {
    ...storePaged(wire, wire?.rows.map(toAgentCampaign) ?? []),
    counts: wire?.counts ?? [],
  }
}

/** GET /api/v1/store/agent-campaigns/{id}. PR #3535 did not add the brief's
 * `/campaigns/{id}/events`; the nested evidence stays on `campaign.events`,
 * while the full-event tab remains empty rather than making one call per id. */
const getAgentCampaign: Backend['getAgentCampaign'] = async (id) => {
  const row = await get<AgentCampaignRow>(
    'getAgentCampaign',
    `/api/v1/store/agent-campaigns/${encodeURIComponent(id)}`,
  )
  if (!row) return null
  return { campaign: toAgentCampaign(row), events: [] }
}

/** GET /api/v1/store/llm-analysis/{id}. Related evidence keeps using the
 * existing session/events endpoints according to the analysis scope. */
const getLlmAnalysis: Backend['getLlmAnalysis'] = async (id) => {
  const row = await get<LlmAnalysisRow>(
    'getLlmAnalysis',
    `/api/v1/store/llm-analysis/${encodeURIComponent(id)}`,
  )
  if (!row) return null
  const analysis = toLlmAnalysis({ ...row, _doc_id: id })
  if (analysis.sessionId)
    return {
      analysis,
      events: (await getSessionDetail(analysis.sessionId))?.events ?? [],
    }
  const search = analysis.payloadSha256
    ? { shasum: analysis.payloadSha256 }
    : analysis.srcIp
      ? { ip: analysis.srcIp }
      : null
  const events = search
    ? paged(
        (await get<EventsPageWire>('getLlmAnalysis', '/api/v1/events', {
          offset: 0,
          size: 100,
          ...search,
        })) ?? EMPTY_PAGE,
      ).rows
    : []
  return { analysis, events }
}

/** GET /api/v1/store/ml-anomalies/{id}. The acknowledgement remains in its
 * sidecar, and the source event remains on the existing event endpoint. */
const getAnomaly: Backend['getAnomaly'] = async (id) => {
  // GET /api/v1/ml-anomalies/{id}/page (#578): the anomaly document, the
  // acknowledgements and its source event, in one read; 404 is no anomaly.
  const page = await get<{
    row: MlAnomalyRow | null
    acks: MlAcks | null
    event: EventPageWire | null
  }>('getAnomaly', `/api/v1/ml-anomalies/${encodeURIComponent(id)}/page`)
  const row = page?.row
  if (!row) return null
  const acks = page.acks
  const detail = page.event
  const [anomaly] = toMlAnomalies(
    { total: 1, rows: [{ ...row, _doc_id: id }] },
    acks ?? {},
  )
  return {
    anomaly: { ...anomaly, folded: 1 } as MlAnomaly,
    event: detail ? pageEvent(detailRow(detail)) : null,
  }
}

/** GET /api/v1/auth-events/page (#578): the newest 100 failures, and the
 * 24-hour total, top clients and top sources, counted by the backend over the
 * whole window. */
type KeyCountWire = { key: string; count: number }
const countRows = (rows: KeyCountWire[]): CountRow[] =>
  rows.map(({ key, count }) => ({ id: key, label: key, count }))
const getAuthEvents: Backend['getAuthEvents'] = async () => {
  const page = await get<{
    page: StorePage<AuthEventRow> | null
    day: {
      total: number
      by_client: KeyCountWire[]
      top_sources: KeyCountWire[]
    } | null
  }>('getAuthEvents', '/api/v1/auth-events/page')
  const day = page?.day ?? null
  return {
    events: (page?.page ?? { total: 0, rows: [] }).rows.map(toAuthFailure),
    failed24h: day ? day.total : null,
    byClient: day && countRows(day.by_client),
    topSources: day && countRows(day.top_sources),
  }
}

/** A list read's answer, or an error when there is none. A 404 on a list is a
 * route this tier calls that the backend does not register; it must never
 * read as an empty list. */
const listOf = <T>(endpoint: string, wire: T | null): T => {
  if (wire === null)
    throw new ApiError('unavailable', endpoint, {
      detail: 'the list did not answer',
    })
  return wire
}

/** The events list, as the source and session reads want it: one page of at
 * most 100 rows (the handler's own clamp), newest first. */
const EVENT_LIST_SIZE = 100
/** The `since` window for a read that takes the presets only (sessions, entity
 * timelines): All time and a custom span read as the widest preset, 30 days. An
 * omitted or unparseable `since` would fall back to the handler's 10 days
 * (events.rs `since_to_range`), so the preset is always sent. */
const sinceOf = (range?: string): { since: string } => ({
  since: presetRange(range),
})

/** GET /api/v1/events — the wire page the source and session reads derive from. */
const eventsWire = async (
  endpoint: string,
  search: EventsQueryWire,
): Promise<EventsPageWire> =>
  listOf(
    endpoint,
    await get<EventsPageWire>(endpoint, '/api/v1/events', {
      offset: 0,
      size: EVENT_LIST_SIZE,
      ...search,
    }),
  )

/** GET /api/v1/events?ip=&since= — the source's events. The page's list, and
 * the most recent 100 of them: the handler's ceiling. */
const getSourceEvents: Backend['getSourceEvents'] = async (ip, range) =>
  paged(await eventsWire('getSourceEvents', { ip, ...eventWindow(range) })).rows

/** GET /api/v1/sources/{ip}/sessions (APIARY#3557) — the server-side session
 * aggregation, so a session whose events fall past the 100-row event window
 * is neither lost nor under-counted — joined with the same events read for
 * the per-kind detail the buckets do not carry (`sessionBuckets`).
 *
 * The aggregation takes the five page ranges only (1h…30d): All time and a
 * custom span read as 30 days here, and the page's own scope says so. */
const getSourceSessions: Backend['getSourceSessions'] = async (ip, range) => {
  const window = sinceOf(range)
  const events = eventsWire('getSourceSessions', { ip, ...window })
  const [buckets, rows] = await Promise.all([
    get<SourceSessionsWire>(
      'getSourceSessions',
      `/api/v1/sources/${encodeURIComponent(ip)}/sessions`,
      { range: window.since },
    ),
    events,
  ])
  return sessionBuckets(
    listOf('getSourceSessions', buckets).rows,
    paged(rows).rows,
    ip,
  )
}

/** GET /api/v1/investigate/session/{id}/summary (APIARY#3557) — one session's
 * aggregation. No page reads it today (the session page reads the session
 * document); it is wired so the query answers real data rather than none.
 * The summary counts events, sensors and distinct commands, not event kinds,
 * so the per-kind counts are absent. 404 is "no such session". */
const getSessionSummary: Backend['getSessionSummary'] = async (id) => {
  const wire = await get<SessionSummaryWire>(
    'getSessionSummary',
    `/api/v1/investigate/session/${encodeURIComponent(id)}/summary`,
  )
  if (!wire) return null
  return {
    id: wire.id,
    srcIp: wire.sources[0] ? String(wire.sources[0].key) : '',
    sensors: wire.sensors.map((row) => String(row.key)),
    first: wire.first ?? '',
    last: wire.last ?? '',
    events: wire.events,
  }
}

/** GET /api/v1/events?session= — one session's events. */
const getSessionEvents: Backend['getSessionEvents'] = async (sessionId) =>
  paged(
    await eventsWire('getSessionEvents', { session: sessionId, since: '365d' }),
  ).rows

/** GET /api/v1/payloads/{id}/delivery (APIARY#3557) — the exact sessions and
 * sources that carried a payload, aggregated server-side — and
 * GET /api/v1/events?shasum= for the event list itself: the delivery
 * document's `events` are raw `_source` documents, not event rows. The
 * sessions are the ones that downloaded it, not the wider sessions they
 * belong to. A 404 on the delivery document (no event carries the hash)
 * falls back to the rows, which are then empty too. */
const getPayloadDelivery: Backend['getPayloadDelivery'] = async (hash) => {
  // GET /api/v1/payloads/{id}/delivery/page (#578): the rows carrying the
  // hash, and the sessions and sources the backend counted.
  const page = await get<{
    events: EventRow[]
    sessions: SessionSummary[]
    sources: CountRow[]
  }>(
    'getPayloadDelivery',
    `/api/v1/payloads/${encodeURIComponent(hash)}/delivery/page`,
  )
  return {
    events: (page?.events ?? []).map(pageEvent),
    sessions: page?.sessions ?? [],
    sources: page?.sources ?? [],
  }
}

/** The /24 an IPv4 address belongs to, named as the correlator names its
 * campaigns (correlator.rs `ip_prefix` at 24). Null for anything else. */
const cidr24 = (ip: string): string | null =>
  /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip)
    ? `${ip.split('.').slice(0, 3).join('.')}.0/24`
    : null

/** GET /api/v1/sources/{ip}/network (APIARY#3557: AS number, organization,
 * country), GET /api/v1/sources (the addresses in the same /24) and
 * GET /api/v1/campaigns (the correlator's campaign for that /24).
 *
 * The network document is the one answer that carries the AS number. On a
 * backend that 404s it (no event from the address, or a backend older than
 * #3557) the page falls back to the ip profile, whose organization and
 * `as_number` (APIARY#3696) it reads instead; a number neither names is left
 * absent and the page shows the organization without a link. The
 * neighbours come from the top 1000 addresses by events, so a neighbour
 * outside that list is not shown. */
const getSourceNetwork: Backend['getSourceNetwork'] = async (ip) => {
  const cidr = cidr24(ip)
  if (!cidr) return null
  const path = encodeURIComponent(ip)
  const [network, sources, campaigns] = await Promise.all([
    get<SourceNetworkWire>(
      'getSourceNetwork',
      `/api/v1/sources/${path}/network`,
    ),
    get<SourcesPageWire>('getSourceNetwork', '/api/v1/sources', {
      offset: 0,
      size: 1000,
    }),
    get<CampaignPageWire>('getSourceNetwork', '/api/v1/campaigns', {
      size: 100,
    }),
  ])
  const profile = network
    ? null
    : await get<IpProfileWire>(
        'getSourceNetwork',
        `/api/v1/investigate/ip/${path}`,
      )
  if (!network && !profile) return null
  const asn = network ? asLabel(network.asn) : asLabel(profile?.as_number)
  const org = network
    ? network.organization
    : (profile?.as_organization ?? profile?.asn)
  const country = network ? network.country : profile?.country
  const neighbours = sourceProfiles(listOf('getSourceNetwork', sources)).filter(
    (p) => p.ip !== ip && cidr24(p.ip) === cidr,
  )
  const campaign = networkCampaigns(listOf('getSourceNetwork', campaigns)).find(
    (c) => c.cidr === cidr,
  )
  // Absent attributes are left out, never carried as '' or a placeholder.
  return {
    cidr,
    ...(asn ? { asn } : {}),
    ...(org ? { org } : {}),
    ...(country ? { country } : {}),
    neighbours,
    ...(campaign ? { campaign } : {}),
  }
}

/** GET /api/v1/sources/{ip}/identities — the attacker document the address
 * belongs to. A 404 is "no identity for this address", which is the answer. */
const getSourceIdentity: Backend['getSourceIdentity'] = async (ip) => {
  const row = await get<AttackerEntityWire>(
    'getSourceIdentity',
    `/api/v1/sources/${encodeURIComponent(ip)}/identities`,
  )
  return row ? attacker(row) : null
}

/** GET /api/v1/investigate/blocked-ips → the addresses whose block holds now. */
const getBlockedIps: Backend['getBlockedIps'] = async () =>
  activeBlockIps(
    listOf(
      'getBlockedIps',
      await get<BlockedIpsWire>(
        'getBlockedIps',
        '/api/v1/investigate/blocked-ips',
      ),
    ),
  )

// ---- queries with no backend route yet: they throw, they never answer empty ----

/** GET /api/v1/entities/{id}/timeline (APIARY#3572) — the entity's events,
 * alerts, captures, canary triggers, ML anomalies and LLM analyses, newest
 * first, as the backend already merges them. 500 items, the handler's cap.
 * A 404 (an identity or campaign that does not exist) is an empty timeline:
 * the entity page itself answers not-found for it. */
const TIMELINE_PAGE = 50

const getEntityTimeline: Backend['getEntityTimeline'] = async (
  kind,
  id,
  range,
) => {
  const wire = await get<EntityTimelineWire>(
    'getEntityTimeline',
    `/api/v1/entities/${encodeURIComponent(entityId(kind, id))}/timeline`,
    { ...entityRange(range), limit: 500 },
  )
  return wire ? entityTimeline(wire) : []
}

/** The same timeline 50 entries at a time (#450). The backend merges, filters
 * by kind, counts and cuts; the newest 500 entries are what it pages. A
 * source's timeline takes every range the page offers, custom spans and All
 * time included; the other entities read what `entityRange` says. */
const getTimelinePage: Backend['getTimelinePage'] = async (
  kind,
  id,
  range,
  move,
) => {
  const wire = await get<EntityTimelinePageWire>(
    'getTimelinePage',
    `/api/v1/entities/${encodeURIComponent(entityId(kind, id))}/timeline`,
    {
      ...(kind === 'source'
        ? { range: range ?? DEFAULT_RANGE }
        : entityRange(range)),
      size: TIMELINE_PAGE,
      kind: move.kind,
      page: move.page,
      ...(move.cursor ? { cursor: move.cursor } : {}),
    },
  )
  return wire ? timelinePage(wire) : null
}

/** GET /api/v1/entities/{id}/related (APIARY#3572), over the backend's own
 * default window (7d). The widest one (30d) took 6-13 s cold and reached the
 * 30 s backend timeout under load on production (2026-11-14: AS21859 at
 * 29.2 s and 30.0 s, a 502); 7d answers in 2-7 s cold. An event is not a backend entity, so its related panel is
 * the event's own source, session and sensor, then what is related to its
 * source address (GET /api/v1/event/{id} names both). */
const getRelated: Backend['getRelated'] = async (kind, id) => {
  if (kind === 'event') {
    const event = await get<EventPageWire>(
      'getRelated',
      `/api/v1/event/${encodeURIComponent(id)}`,
    )
    if (!event) return []
    const own: RelatedGroup[] = [
      {
        kind: 'source',
        label: 'Source IP',
        items: event.src_ip ? [{ id: event.src_ip }] : [],
      },
      {
        kind: 'session',
        label: 'Session',
        items: event.session ? [{ id: event.session }] : [],
      },
      {
        kind: 'sensor',
        label: 'Sensor',
        items: event.sensor ? [{ id: event.sensor }] : [],
      },
    ].filter((group) => group.items.length > 0)
    return event.src_ip
      ? [
          ...own,
          ...(await relatedOf('source', event.src_ip)).filter(
            (group) => group.kind !== 'sensor',
          ),
        ]
      : own
  }
  return relatedOf(kind, id)
}

/** The related panel's window; the panel names it (components/Related.tsx `RELATED_TITLE`). */
const RELATED_RANGE = '7d'

const relatedOf = async (
  kind: TimelineEntity,
  id: string,
): Promise<RelatedGroup[]> => {
  const wire = await get<EntityRelatedWire>(
    'getRelated',
    `/api/v1/entities/${encodeURIComponent(entityId(kind, id))}/related`,
    { range: RELATED_RANGE },
  )
  return wire ? entityRelated(wire) : []
}

/** GET /api/v1/ioc/{kind}/{value} (APIARY#3572) — one indicator over the
 * backend's widest window (30d): its exact counts, its newest 20 events and
 * sessions, the payloads seen with it and its top 20 sources, which are
 * profiled into the page's group as the identity page's members are. The
 * group's totals and first/last are the aggregation's own. 404 (not seen)
 * is the page's not-found. */
const getIoc: Backend['getIoc'] = async (kind, value) => {
  if (!IOC_KINDS.includes(kind as IocHubKind)) return null
  const wire = await get<IocDetailWire>(
    'getIoc',
    `/api/v1/ioc/${encodeURIComponent(kind)}/${encodeURIComponent(value)}`,
    { range: '30d' },
  )
  if (!wire) return null
  const events = wire.recent_events.map((row) => pageEvent(summaryRow(row)))
  // The addresses, profiled, are their own read (getIocMembers): the page's
  // frame and its other tabs no longer wait for them (apiary-dashboard#634).
  const group = membersGroup([], events, wire.events)
  return {
    kind: wire.kind,
    value: wire.value,
    events,
    group: {
      ...group,
      ...(wire.first_seen ? { first: wire.first_seen } : {}),
      ...(wire.last_seen ? { last: wire.last_seen } : {}),
    },
    sessions: sessionBuckets(wire.sessions, events),
    payloads: keyCounts(wire.payloads),
    eventsTotal: wire.events,
    sourcesTotal: wire.sources_total,
    sessionsTotal: wire.sessions_total,
    ...(wire.first_seen ? { firstSeen: wire.first_seen } : {}),
    ...(wire.last_seen ? { lastSeen: wire.last_seen } : {}),
    ...(wire.recorded_by_runs ? { recordedByRuns: wire.recorded_by_runs } : {}),
  }
}

/** GET /api/v1/ioc/{kind}/{value}/members (apiary-dashboard#634): the
 * indicator's top 20 source addresses, each profiled by the backend, and
 * their networks. A kind the hub does not list, or an indicator not seen in
 * the window (404), is null. */
const getIocMembers: Backend['getIocMembers'] = async (kind, value) => {
  if (!IOC_KINDS.includes(kind as IocHubKind)) return null
  const wire = await get<IocMembersWire>(
    'getIocMembers',
    `/api/v1/ioc/${encodeURIComponent(kind)}/${encodeURIComponent(value)}/members`,
    { range: '30d' },
  )
  if (!wire) return null
  return {
    members: sourceProfiles(wire),
    networks: wire.networks,
    ...(wire.recorded_by_runs ? { recordedByRuns: wire.recorded_by_runs } : {}),
  }
}

/** GET /api/v1/ioc/catalog (APIARY#3572) — every kind, the 100 busiest values
 * of each (the handler's cap) over 30 days. */
const getIocCatalog: Backend['getIocCatalog'] = async () => {
  const wire = await get<IocCatalogWire>(
    'getIocCatalog',
    '/api/v1/ioc/catalog',
    { size: 100, range: '30d' },
  )
  if (!wire) throw new ApiError('unavailable', 'getIocCatalog')
  return iocCatalog(wire)
}

/** GET /api/v1/facets/events (APIARY#3569) — every value each filter can
 * take, over the same filters and window /api/v1/events lists. */
const getFacets: Backend['getFacets'] = async (
  kind = 'events',
  filters = {},
) => {
  const wire = await get<FacetsWire>(
    'getFacets',
    `/api/v1/facets/${encodeURIComponent(kind)}`,
    eventsQuery(filters),
  )
  if (!wire) throw new ApiError('unavailable', 'getFacets')
  return facets(wire)
}

/** POST /api/v1/reports/preview (APIARY#3569) — what a draft definition would
 * cover, rendered without saving it. The body is the one the save sends. An
 * artifact template has no telemetry to preview and is a 422; the wizard
 * reads that as no preview (`null`) and shows the structure only. */
const previewReport: Backend['previewReport'] = async (definition) => {
  try {
    const wire = await post<ReportPreviewWire | null>(
      'previewReport',
      '/api/v1/reports/preview',
      reportDefinitionBody(definition),
    )
    return wire ? reportPreview(wire) : null
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'invalid') return null
    throw error
  }
}

/** Every query of the contract (src/data/queries.contract.ts), each with its
 * signature exactly — `queries.ts` is generated from the contract and pages
 * are typed against it.
 *
 * DELIBERATELY ABSENT, and the reason is the one thing in this slice worth
 * reading before changing anything:
 *
 * - The reports gap list (`sandbox-runs` / payload search for the artifact
 *   pickers) is in contracts/reports.ts, typed and deliberately unadapted: no
 *   page type exists to adapt them to.
 *
 * Gaps that are wired anyway, and why, are in the slice's own tests: the
 * lossy scope filters, the scope keys with no page field, `schedule.enabled`
 * and `schedule.failures`, the wire fields the page types do not carry, and
 * the `{ deleted }` responses nothing adapts. */
const LIVE: Backend = {
  getEvents,
  getFilterValues,
  getCommands,
  searchHistory,
  getEventDetail,
  getSessionDetail,
  getSessionTransfers,
  getSessionEvents,
  getRecordings,
  getReplayDetail,
  searchAll,
  getSettings,
  getPreferences,
  savePreferences,
  getShellConfig,
  validateConfig,
  saveConfigSection,
  rollbackConfig,
  runServiceAction,
  getMail,
  getProblemReports,
  getProblemReport,
  submitProblemReport,
  setProblemStatus,
  getPayloads,
  getPayloadDelivery,
  getPayloadAnalysis,
  getAnalysisPaths,
  getWorkbenchRun,
  getRequestExplanation,
  requestExplanation,
  getRunFamilyHints,
  getRunSubscriptions,
  getRunSubscriptionPreview,
  getRunUpdates,
  saveRunSubscription,
  deleteRunSubscription,
  markRunUpdatesRead,
  getRunTags,
  addRunTag,
  removeRunTag,
  getRunNotes,
  addRunNote,
  editRunNote,
  removeRunNote,
  getPayloadAnalysisSummary,
  getPayloadAnalysisIndicators,
  getPayloadAnalysisHistory,
  getRecordFields,
  getAnalysisRuns,
  getAnalysisPerformance,
  getPayloadStatic,
  getPayloadRuns,
  getDerivations,
  getDocumentPages,
  getRelatedRuns,
  getDnsHistory,
  getRunRecords,
  getRunViewer,
  getRunViewerResults,
  getRunViewerProcesses,
  getRunViewerProcess,
  getRunViewerProcessDetail,
  getRunViewerProcessEvents,
  getRunViewerBehaviour,
  getRunViewerRow,
  getRunViewerNetwork,
  getRunViewerFiles,
  getRunViewerDebug,
  getRunViewerNavigation,
  getRunViewerPages,
  getRunViewerBehaviours,
  getRecentWorkbenchRuns,
  getGpuQueuePage,
  getRunTargets,
  getWorkbenchRecipes,
  getAnalyzerCatalog,
  getMailAttachments,
  getUploadReceipts,
  getArchiveSelections,
  getArchiveSelection,
  createArchiveSelection,
  approveArchiveSelection,
  declineArchiveSelection,
  startAnalysisRun,
  runAgain,
  listRunPresets,
  saveRunPreset,
  deleteRunPreset,
  setRunPresetPrefs,
  createRunShare,
  revokeRunShare,
  archiveRuns,
  openSharedRun,
  getRunShareAccess,
  setRunChild,
  checkRunComparison,
  startRunComparison,
  getRunComparison,
  cancelRunComparison,
  startLiveView,
  liveControl,
  getAttackTechniques,
  getDomainIntel,
  getIndicatorContext,
  getReputation,
  getLiveStream,
  getAutomationProfiles,
  getRunPlacement,
  saveAutomationProfile,
  deleteAutomationProfile,
  abortGpuJob,
  getRunHandoff,
  getRunReportLlm,
  requestRunReportLlm,
  getSandboxRun,
  getCapeRaw,
  getSandboxLiveStatus,
  getSandboxVncBridge,
  getCredentialPairs,
  getGhidraAnalysis,
  getCapeRuns,
  getCapeRun,
  getGithubAnalyses,
  getGithubAnalysis,
  getRevDeckRuns,
  getRevDeckRun,
  getRevDeckOutput,
  getArtifacts,
  getArtifactFile,
  queuePayloadAction,
  revDeckAction,
  // Operations (#77)
  getSensorCatalog,
  getSensorDetail,
  getSensorEvents,
  getAlerts,
  getShellSummary,
  setAlertsAcknowledged,
  getOpenAlertCount,
  acknowledgeAllAlerts,
  getAlertDetail,
  changeAlertReview,
  getTrail,
  getSourceHealth,
  getCaptureCoverage,
  getPortDemand,
  getFeeds,
  getDetections,
  getTopology,
  getAlertDelivery,
  setAlertSending,
  setMyAlertMail,
  removeAlertRecipient,
  addAlertSilence,
  endAlertSilence,
  getAlertWindows,
  getAlertWindowPreview,
  createAlertWindow,
  cancelAlertWindow,
  getDeadLetters,
  getDeadLetter,
  getServiceLogs,
  purgeDeadLetters,
  // Sources and correlation (#76)
  getSourcesPage,
  getSourcesGeography,
  getSourceEvents,
  getSourceSessions,
  getSessionSummary,
  getSourceNetwork,
  getSourceIdentity,
  getAttackersPage,
  getPayloadsPage,
  getNetworkCampaigns,
  getInfraClusters,
  getKillChain,
  getExploits,
  getIpProfile,
  setIpBlocked,
  getNetwork,
  getAsn,
  getCampaign,
  getIdentity,
  getIdentityIndicators,
  getCluster,
  getIdentityFusion,
  getEntityTimeline,
  getTimelinePage,
  getRelated,
  getIoc,
  getIocMembers,
  getIocCatalog,
  getFacets,
  getBlockedIps,
  resolveHash,
  // Tools (#80)
  getCanarytokens,
  createCanarytoken,
  getCanarytoken,
  placeCanarytoken,
  retireCanarytoken,
  unplaceCanarytoken,
  getCredentials,
  provisionCredential,
  rotateCredential,
  linkCredentialToken,
  // Reports (#79)
  getReports,
  getReportHistory,
  saveReportDefinition,
  deleteReportDefinition,
  generateReport,
  deleteGeneratedReport,
  generatePayloadReport,
  generateReportFrom,
  previewReport,
  // Monitor (#74)
  getOverviewPage,
  getOverviewViews,
  getMlAnomalies,
  getAnomaly,
  acknowledgeAnomalies,
  acknowledgeAllAnomalies,
  setAnomalyDisposition,
  getLlmAnalyses,
  getLlmAnalysis,
  semanticSearch,
  getAgentCampaigns,
  getAgentCampaign,
  getAuthEvents,
  // Public queries that run before sign-in: the session user is already
  // resolved by runForRequest and stored in the request scope, so this
  // returns the caller (or null for unauthenticated) without calling the
  // backend — letting the auth redirect in _layout.tsx fire before any
  // backend-dependent query runs.
  getSessionUser: async () => callerOf() ?? null,
}

/** The guarded live implementation of `name`, or undefined for a name that
 * is not a query.
 *
 * The authorization decision (src/server/authorize.ts) is applied before
 * anything is fetched, so a refused call never reaches the backend. */
export function liveQuery(
  name: string,
  user: Caller,
  requestId: string = crypto.randomUUID(),
): ((...args: unknown[]) => Promise<unknown>) | undefined {
  if (!Object.hasOwn(LIVE, name)) return undefined
  const query = LIVE[name as keyof Backend] as (
    ...args: unknown[]
  ) => Promise<unknown>
  return async (...args) => {
    if (user !== undefined) {
      const decision = authorize(name, user)
      if (decision === 'sign-in') throw new ApiError('expired', name)
      if (decision === 'admin-only') throw new ApiError('forbidden', name)
    }
    if (!isLiveBackend())
      throw new ApiError('unavailable', name, {
        detail: 'BACKEND_URL is not configured',
      })
    // The mounted mutations read the actor off the request's scope rather
    // than taking it as a parameter: the contract's signatures carry no
    // caller. run(), not an assignment — see requestScope.
    return requestScope.run({ user, requestId }, () => query(...args))
  }
}

/** The names this module answers, for the report and the tests. */
export const liveQueryNames = (): string[] => Object.keys(LIVE)

/** Re-exported for the test that asserts the response handling degrades
 * rather than throwing on a body the endpoints really send. */
export const __testing = { paged, pageEvent, get, EMPTY_PAGE }
