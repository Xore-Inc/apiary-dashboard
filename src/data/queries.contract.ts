// The data seam's contract: every query the pages make, with its arguments
// and its answer. The server functions (./queries.ts, generated from this
// file by scripts/gen-queries.ts) are typed by it, and the live adapters
// (./api.ts) implement it: `LIVE` must answer every query here, so a query
// the backend cannot answer does not exist. Types only; nothing runs here.
import type {
  AlertWindowPreviewWire,
  AlertWindowScope,
  AlertWindowWire,
  AlertWindowsWire,
  NewAlertWindow,
} from './contracts/operations'
import type {
  AlertDelivery,
  RecordFields,
  RecordFieldsQuery,
  RecordKind,
  AttackTechnique,
  DetectionFilter,
  Detections,
  FeedFreshness,
  Reputation,
  AutomationProfile,
  AutomationProfiles,
  LiveControlResult,
  LiveStream,
  AgentCampaign,
  RunPlacement,
  RunPreset,
  RunPresetPrefs,
  SaveRunPresetInput,
  RunShareAccess,
  SharedRunResult,
  ServiceLogs,
  CapeRun,
  GhidraAnalysis,
  OpenAlertCount,
  PageRequest,
  Paged,
  GithubAnalysis,
  PayloadAnalysis,
  RevDeckRun,
  RevDeckAction,
  SandboxRun,
  CountedPage,
  DeadLetter,
  DeadLetterList,
  EventDetail,
  IpProfile,
  Preferences,
  ProblemReport,
  ProblemStatus,
  ReplayDetail,
  SearchGroup,
  SessionDetail,
  SettingsData,
  SettingsPart,
  AlertPageData,
  AlertReviewFilter,
  AlertState,
  PayloadAnalysisPaths,
  PayloadAnalysisSummary,
  CursorPage,
  CursorPageQuery,
  PayloadIndicatorRow,
  PayloadAnalysisRunRow,
  AnalysisRunsPage,
  CaptureCoverage,
  RunFilter,
  RunSubscriptionPreview,
  RunSubscriptions,
  RunUpdates,
  AnalysisRunsQuery,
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
  RunViewerEventKind,
  RunViewerBehaviour,
  RunViewerNetwork,
  RunViewerRecordsTable,
  RunViewerNavigation,
  RunViewerPages,
  PayloadRunsQuery,
  PayloadStaticPage,
  PayloadStaticQuery,
  GpuQueuePage,
  GpuQueuePageQuery,
  RunTargets,
  RunTargetsQuery,
  AttackersPage,
  AttackersPageQuery,
  PayloadsListPage,
  PayloadsPageQuery,
  SourcesGeography,
  SourcesListPage,
  SourcesPageQuery,
  WorkbenchRecipe,
  RecentWorkbenchRuns,
  RunListView,
  ArchiveRunsResult,
  ShellSummary,
  AnalysisRunConfig,
  RunComparisonConfig,
  AnalyzerCatalog,
  WorkbenchRun,
  LiveViewGrant,
  BaitCredential,
  CanaryDetail,
  CanaryPlacement,
  CanaryToken,
  CanaryTokenType,
  CanaryTrigger,
  CapturedPayload,
  GeneratedReport,
  ReportDefinition,
  Facets,
  ReportPreview,
  ReportHistory,
  ReportHistoryFilters,
  ReportsData,
  SourceHealth,
  Topology,
  AttackerEntity,
  CredEdge,
  EventFilters,
  EventsPage,
  FilterValues,
  InfraCluster,
  KillChainData,
  NetworkCampaign,
  Recording,
  SensorPage,
  SensorSummary,
  AuthEventsData,
  CountRow,
  FacetOption,
  Disposition,
  LlmAnalysis,
  MlAnomaliesData,
  SemanticSearchResult,
  HoneypotEvent,
  OverviewPageAnswer,
  OverviewPageQuery,
  OverviewPart,
  OverviewViews,
  SessionSummary,
  SourceNetwork,
  TimelineItem,
  TimelineMove,
  TimelinePage,
  SessionUser,
  AsnEntity,
  CampaignEntity,
  ClusterEntity,
  IdentityEntity,
  IdentityIndicatorPage,
  IndicatorKind,
  IdentityFusion,
  NetworkEntity,
  MlAnomaly,
  IocEntity,
  IocMembers,
  IocHubKind,
  IocRow,
  TimelineEntity,
  RelatedGroup,
  CapturedMail,
  ConfigProblems,
  ShellConfig,
  ConfigSection,
  DashboardConfig,
  CredentialPair,
  QueuedShare,
  Exploits,
  DomainIntel,
  RunReportKind,
  RunReportLlm,
  RunReportLlmJob,
  RunReportTask,
} from './types'
import type { SessionTransfersWire } from './contracts/explorer'
import type { WindowParams } from '#/lib/range'
import type {
  AlertFinding,
  AlertReviewChange,
  Trail,
  TrailKind,
} from './contracts/findings'
import type {
  ArchiveApproval,
  ArchiveApprovalWire,
  ArchiveSelectionListWire,
  MailAttachmentsWire,
  IndicatorContextWire,
  UploadReceiptsWire,
  ArchiveSelectionWire,
  DerivationDirection,
  DerivationsWire,
  DocumentPagesWire,
  FamilyHintsWire,
  PerformanceSplit,
  PerformanceWire,
  RequestExplanationWire,
  RunComparisonCancelWire,
  RunComparisonPreviewWire,
  RunComparisonWire,
  RunHandoffWire,
  RunTagsWire,
  RunNotesWire,
  NewRunNote,
} from './contracts/evidence'

export type LookupTarget =
  | { kind: 'payload'; value: string }
  | { kind: 'cluster'; clusterKind: string; value: string }
  | { kind: 'not-found'; value: string }

export type ProblemReportInput = {
  page: string
  expected: string
  actual: string
  actionTrail: string[]
  consoleErrors: string[]
  networkFailures: string[]
  apiCalls: Array<{ method: string; path: string; status: number }>
  domSnapshot?: string
  userAgent: string
}

export type PayloadAction = 'sandbox' | 'ghidra' | 'pdf'

export type ArtifactRow = {
  filename: string
  kind: string
  contentType: string
  sizeBytes: number
  importedAt: string
}

/** A file of an analysis run (its decompilation, call graph, capture), as
 * the artifact routes serve it. */
export interface ArtifactFile {
  filename: string
  kind: string
  contentType: string
  body: string | Uint8Array
}

export type PortDemandDay = {
  day: string
  /** covered / partial / blind / not_computed */
  state: string
  covered_hours: number
  capture_loss: number | null
  capture_measured_hours: number
}

export type PortDemandRow = {
  transport: string
  port: number
  source_days: number
  attempts: number
  peak_sources: number
  days_asked: number
  days_answered: number
  covered_hours: number
  sources_per_covered_hour: number
}

export type PortDemand = {
  window_days: number
  days: PortDemandDay[]
  ports: PortDemandRow[]
}

/** Every query, by name. */
export interface Queries {
  getSessionUser: () => Promise<SessionUser | null>
  /** One region of the overview's live view, written out by the backend
   * (GET /api/v1/overview/page, #578). The tiles follow the range (APIARY#426). */
  getOverviewPage: <TPart extends OverviewPart>(
    query: OverviewPageQuery & { part: TPart },
  ) => Promise<OverviewPageAnswer[TPart]>
  getMlAnomalies: () => Promise<MlAnomaliesData>
  acknowledgeAnomalies: (ids: string[]) => Promise<number>
  acknowledgeAllAnomalies: () => Promise<number>
  setAnomalyDisposition: (
    ids: string[],
    status: Disposition | 'open',
    reason: string,
  ) => Promise<void>
  getLlmAnalyses: (page?: PageRequest) => Promise<Paged<LlmAnalysis>>
  semanticSearch: (query: string) => Promise<SemanticSearchResult>
  getAgentCampaigns: (
    page?: PageRequest,
    category?: string,
  ) => Promise<CountedPage<AgentCampaign>>
  getAuthEvents: () => Promise<AuthEventsData>
  getEvents: (filters: EventFilters & PageRequest) => Promise<EventsPage>
  getFilterValues: () => Promise<FilterValues>
  getSourcesPage: (query: SourcesPageQuery) => Promise<SourcesListPage>
  getSourcesGeography: (tz?: string) => Promise<SourcesGeography>
  getNetworkCampaigns: () => Promise<{
    campaigns: NetworkCampaign[]
    credReuse: CredEdge[]
  }>
  getInfraClusters: (page?: PageRequest) => Promise<Paged<InfraCluster>>
  getAttackersPage: (query: AttackersPageQuery) => Promise<AttackersPage>
  getPayloadsPage: (query: PayloadsPageQuery) => Promise<PayloadsListPage>
  /** The kill-chain analytics over a window (`since`: 1h, 6h, 24h, 7d, all; capped at seven days). Unset, the last 48 hours. */
  getKillChain: (since?: string) => Promise<KillChainData>
  /** APIARY#4076: every validated CVE and the observed ATT&CK techniques, with
   * the reference data versions. `range` is 24h, 7d, 21d or 30d (default). */
  getExploits: (range?: string) => Promise<Exploits>
  getCommands: (page?: PageRequest) => Promise<Paged<HoneypotEvent>>
  getSensorCatalog: () => Promise<SensorSummary[]>
  getSensorEvents: (
    id: string,
    page: number,
  ) => Promise<{ rows: HoneypotEvent[]; total: number; pageable: number }>
  getSensorDetail: (id: string) => Promise<SensorPage | null>
  getRecordings: (ip?: string, page?: PageRequest) => Promise<Paged<Recording>>
  resolveHash: (value: string) => Promise<LookupTarget>
  /** One page of the alert list, newest first, in the window; `after` is the cursor of the next page (APIARY#426).
   * The backend keeps `state` and the text found in message or key before it
   * pages, and counts the window by state with the first page (dash#846). */
  getAlerts: (page?: {
    window?: WindowParams
    after?: string
    state?: AlertState
    review?: AlertReviewFilter
    text?: string
  }) => Promise<AlertPageData>
  /** The shell's one read per page: the bell, the toast preferences and
   * the health conditions (GET /api/v1/shell/summary, #578). */
  getShellSummary: () => Promise<ShellSummary>
  /** Takes, hands over, gives up, resolves or reopens an alert's review. */
  changeAlertReview: (key: string, change: AlertReviewChange) => Promise<void>
  setAlertsAcknowledged: (
    keys: string[],
    acknowledged: boolean,
  ) => Promise<number>
  /** Counts the window's open alerts; acknowledgeAllAlerts takes exactly these (#429). */
  getOpenAlertCount: (window: WindowParams) => Promise<OpenAlertCount>
  acknowledgeAllAlerts: (
    window: WindowParams,
    asOf: string,
  ) => Promise<{ acknowledged: number; remaining: number }>
  getSourceHealth: () => Promise<SourceHealth>
  /** The complete files each sensor captured, alone and with others, over 1, 7
   * or 30 days (apiary-dashboard#730). */
  getCaptureCoverage: (days: number, tz?: string) => Promise<CaptureCoverage>
  /** APIARY#4339: version, age, last sync and state of every upstream rule and knowledge feed. */
  getFeeds: () => Promise<FeedFreshness>
  /** APIARY#4339 feeds-2: per indicator, what every upstream feed and lookup service says (hashes, IPs and domains only). */
  getReputation: (query: {
    ips?: string[]
    hashes?: string[]
    domains?: string[]
    /** For the times in the texts. */
    tz?: string
  }) => Promise<Record<string, Reputation>>
  /** APIARY#4725: what is known here about several indicators (`kind:value`), in one read. */
  getIndicatorContext: (
    values: string[],
    tz?: string,
  ) => Promise<IndicatorContextWire>
  /** APIARY#4339: Sigma detections (upstream rules over the event indices), newest first with a per-rule rollup. */
  getDetections: (filter: DetectionFilter) => Promise<Detections>
  getTopology: () => Promise<Topology>
  searchHistory: (
    query: string,
    page?: PageRequest,
  ) => Promise<Paged<HoneypotEvent>>
  getReports: () => Promise<ReportsData>
  getReportHistory: (filters: ReportHistoryFilters) => Promise<ReportHistory>
  saveReportDefinition: (
    definition: ReportDefinition,
  ) => Promise<ReportDefinition>
  deleteReportDefinition: (id: string) => Promise<void>
  generateReport: (definitionId: string) => Promise<GeneratedReport | null>
  deleteGeneratedReport: (id: string) => Promise<void>
  getFacets: (kind?: string, filters?: EventFilters) => Promise<Facets>
  previewReport: (definition: ReportDefinition) => Promise<ReportPreview | null>
  generatePayloadReport: (hash: string) => Promise<GeneratedReport | null>
  generateReportFrom: (
    definition: ReportDefinition,
    keep: boolean,
  ) => Promise<{ report: GeneratedReport; definition?: ReportDefinition }>
  getCanarytokens: () => Promise<{
    types: CanaryTokenType[]
    tokens: CanaryToken[]
    /** The backend left the tokens and the firings out for this caller: both
     * are for administrators. */
    tokensRestricted?: boolean
    triggers: CanaryTrigger[]
    triggersRestricted?: boolean
    /** The current places of all tokens, and the counts over all of them
     * (APIARY#4474); absent for a viewer. */
    placements?: CanaryPlacement[]
    totals?: {
      minted: number
      retired: number
      placed: number
      placementUnknown: number
      placements: number
      targets: number
      complete: boolean
      asOf: string
    }
    totalsText?: string
    triggersTotal?: number
  }>
  getCanarytoken: (id: string) => Promise<CanaryDetail | null>
  placeCanarytoken: (
    id: string,
    place: { category: string; label: string; team: string },
  ) => Promise<{ changed: boolean }>
  unplaceCanarytoken: (
    id: string,
    placementId: string,
  ) => Promise<{ changed: boolean }>
  retireCanarytoken: (id: string, reason: string) => Promise<CanaryToken>
  createCanarytoken: (input: {
    type: string
    memo: string
    snippet?: string
    image?: { name: string; contentType: string; base64: string }
    /** The id of the token this one takes the place of (APIARY#4475). */
    replaces?: string
  }) => Promise<CanaryToken>
  getCredentials: () => Promise<{
    credentials: BaitCredential[]
    tokens: CanaryToken[]
    targets: string[]
  }>
  provisionCredential: (
    input: Pick<
      BaitCredential,
      'path' | 'target' | 'username' | 'password' | 'memo' | 'template'
    >,
  ) => Promise<BaitCredential>
  rotateCredential: (id: string, password?: string) => Promise<void>
  linkCredentialToken: (id: string, tokenId?: string) => Promise<void>
  /** The payload inventory. `text` is the analysis picker's search (no window, 50 rows). `page` is the payloads list: the window it shows, and `after`, the `next` cursor of the page before (newest first, 100 rows a page). */
  /** The payload inventory: one window, newest first, a cursor per page. `kinds` and `platforms` narrow it (#430); the first page carries the option counts of the window. */
  getPayloads: (
    text?: string,
    page?: {
      window?: WindowParams
      after?: string
      kinds?: string[]
      platforms?: string[]
    },
  ) => Promise<{
    payloads: CapturedPayload[]
    sources: CountRow[]
    kinds: FacetOption[]
    platforms: FacetOption[]
    total: number
    next: string | null
  }>
  /** One payload's analysis paths, each with its newest run or why it has
   * none, written out by the backend (GET /api/v1/analysis/runs/paths, #579). */
  getAnalysisPaths: (hash: string, tz?: string) => Promise<PayloadAnalysisPaths>
  /** One workbench run with its children (GET /api/v1/workbench/runs/{id});
   * null when the caller cannot see it. */
  getWorkbenchRun: (id: string) => Promise<WorkbenchRun | null>
  /** The payload analysis page's summary (GET /api/v1/payloads/{hash}/analysis,
   * #579); null when no payload has the hash. */
  getPayloadAnalysisSummary: (
    hash: string,
    tz?: string,
  ) => Promise<PayloadAnalysisSummary | null>
  /** One page of the latest analysis's indicators, by cursor (#579). */
  getPayloadAnalysisIndicators: (
    hash: string,
    query: CursorPageQuery,
  ) => Promise<CursorPage<PayloadIndicatorRow>>
  /** Every stored field of a record (GET /api/v1/record-fields/{kind}/{id},
   * APIARY#4373), searched and paged by the backend. */
  getRecordFields: (
    kind: RecordKind,
    id: string,
    query: RecordFieldsQuery,
  ) => Promise<RecordFields>
  /** One page of the payload's deterministic runs, by cursor (#579). */
  getPayloadAnalysisHistory: (
    hash: string,
    query: CursorPageQuery,
  ) => Promise<CursorPage<PayloadAnalysisRunRow>>
  /** One page of every analysis path's runs, merged, filtered, counted and
   * formatted by the backend (GET /api/v1/analysis/runs, #578). */
  getAnalysisRuns: (query: AnalysisRunsQuery) => Promise<AnalysisRunsPage>
  /** How long the attempts of a time range waited and worked (APIARY#4708). */
  getAnalysisPerformance: (
    range: string,
    by?: PerformanceSplit,
  ) => Promise<PerformanceWire>
  /** The operator's newest workbench runs (every account's for an administrator), and their count. */
  getRecentWorkbenchRuns: (
    range?: string,
    view?: RunListView,
  ) => Promise<RecentWorkbenchRuns>
  /** The GPU queue: the jobs waiting for, holding or done with the GPU. */
  getGpuQueuePage: (query: GpuQueuePageQuery) => Promise<GpuQueuePage>
  getRunTargets: (query: RunTargetsQuery) => Promise<RunTargets>
  getWorkbenchRecipes: () => Promise<WorkbenchRecipe[]>
  getAnalyzerCatalog: (
    hash: string,
    url?: string,
  ) => Promise<AnalyzerCatalog | null>
  /** Upload receipts against the stored files, counts only (APIARY#4698). */
  getUploadReceipts: () => Promise<UploadReceiptsWire>
  /** All stored mail's attachments against the payload inventory (APIARY#4716). */
  getMailAttachments: () => Promise<MailAttachmentsWire>
  /** apiary-dashboard#673: list an archive, choose members, then queue them. */
  getArchiveSelections: () => Promise<ArchiveSelectionListWire>
  getArchiveSelection: (
    id: string,
    q: string,
  ) => Promise<ArchiveSelectionWire | null>
  createArchiveSelection: (sha256: string) => Promise<ArchiveSelectionWire>
  approveArchiveSelection: (
    id: string,
    approval: ArchiveApproval,
  ) => Promise<ArchiveApprovalWire>
  declineArchiveSelection: (id: string) => Promise<void>
  startAnalysisRun: (config: AnalysisRunConfig) => Promise<{
    run: WorkbenchRun
    reused: boolean
    shares?: QueuedShare[]
  } | null>
  /** What a comparison of two setups would run, and why it cannot
   * (APIARY#4674). Stores and starts nothing; admin only. */
  checkRunComparison: (
    config: RunComparisonConfig,
  ) => Promise<RunComparisonPreviewWire>
  startRunComparison: (
    config: RunComparisonConfig,
  ) => Promise<{ comparison: RunComparisonWire; reused: boolean }>
  getRunComparison: (id: string) => Promise<RunComparisonWire | null>
  cancelRunComparison: (id: string) => Promise<RunComparisonCancelWire>
  /** Repeats a run with exactly its settings, or says why it cannot
   * (apiary-dashboard#683). */
  runAgain: (runId: string) => Promise<{
    run: WorkbenchRun
    reused: boolean
    shares?: QueuedShare[]
  }>
  listRunPresets: () => Promise<{
    presets: RunPreset[]
    prefs: RunPresetPrefs
  } | null>
  saveRunPreset: (input: SaveRunPresetInput) => Promise<RunPreset>
  deleteRunPreset: (id: string) => Promise<{ deleted: string }>
  setRunPresetPrefs: (prefs: RunPresetPrefs) => Promise<RunPresetPrefs>
  /** A new link: its token and, once, its access code (null when none could be issued). */
  createRunShare: (
    runId: string,
    expiresInDays: number,
    label?: string,
  ) => Promise<{
    shareId: string
    expiresAt: string
    token: string
    code: string | null
    label: string
  }>
  revokeRunShare: (
    runId: string,
    shareId: string,
  ) => Promise<{ revoked: string }>
  /** The administrators' tags on a run, and adding or removing one (APIARY#4399). */
  /** Following finished runs (APIARY#4705): the caller's filters, what one
   * would follow, and the inbox. */
  getRunSubscriptions: (tz?: string) => Promise<RunSubscriptions>
  getRunSubscriptionPreview: (
    filter: RunFilter,
  ) => Promise<RunSubscriptionPreview>
  getRunUpdates: (
    q: { subscription?: string; unread?: boolean; page?: number },
    tz?: string,
  ) => Promise<RunUpdates>
  /** A new one without `id`. */
  saveRunSubscription: (input: {
    id?: string
    name: string
    filter: RunFilter
    paused: boolean
  }) => Promise<{ id: string; revision: number }>
  deleteRunSubscription: (id: string) => Promise<{ deleted: string }>
  markRunUpdatesRead: (ids: string[]) => Promise<{ marked: number }>
  getRunTags: (runId: string) => Promise<RunTagsWire | null>
  addRunTag: (runId: string, label: string) => Promise<RunTagsWire>
  removeRunTag: (runId: string, tagId: string) => Promise<RunTagsWire>
  getRunNotes: (runId: string, analyzer: string) => Promise<RunNotesWire | null>
  addRunNote: (
    runId: string,
    analyzer: string,
    note: NewRunNote,
  ) => Promise<RunNotesWire>
  editRunNote: (
    runId: string,
    analyzer: string,
    noteId: string,
    text: string,
    version: number,
  ) => Promise<RunNotesWire>
  removeRunNote: (
    runId: string,
    analyzer: string,
    noteId: string,
  ) => Promise<RunNotesWire>
  /** What the analyses of a run's sample name it (APIARY#4399). */
  getRunFamilyHints: (runId: string) => Promise<FamilyHintsWire | null>
  /** A local model's explanation of one request of a run, and asking for one (APIARY#4399). */
  getRequestExplanation: (
    runId: string,
    analyzer: string,
    request: string,
  ) => Promise<RequestExplanationWire | null>
  requestExplanation: (
    runId: string,
    analyzer: string,
    request: string,
  ) => Promise<RequestExplanationWire>
  /** Archives (true) or restores (false) runs, one or a selection (apiary-dashboard#607). */
  archiveRuns: (ids: string[], archived: boolean) => Promise<ArchiveRunsResult>
  /** Opens a share link: a signed-in caller without a code, a visitor with the link's access code. Logged on the link. */
  openSharedRun: (token: string, code?: string) => Promise<SharedRunResult>
  getRunShareAccess: (
    runId: string,
    shareId: string,
  ) => Promise<RunShareAccess | null>
  setRunChild: (
    runId: string,
    /** The backend's own analyzer id. */
    analyzer: string,
    action: 'retry' | 'cancel',
  ) => Promise<WorkbenchRun | null>
  /** APIARY#4220: a short-lived token to watch (and, where the run allows it, control) one running sandbox child live. Admin only. */
  startLiveView: (
    runId: string,
    analyzerWire: string,
    mode: 'view' | 'interact',
  ) => Promise<LiveViewGrant>
  /** APIARY#4338: one live control action (take control, hand back, add time, stop) on a manual or hybrid run. The run's owner or an admin. */
  liveControl: (
    runId: string,
    analyzerWire: string,
    action: 'take' | 'release' | 'extend' | 'stop',
    seconds?: number,
  ) => Promise<LiveControlResult>
  /** APIARY#4338: one connection's data, both directions, from the run's live capture. */
  getLiveStream: (
    runId: string,
    analyzerWire: string,
    conn: string,
  ) => Promise<LiveStream>
  /** APIARY#4338: ATT&CK reference rows for ids derived from observed behaviour; unknown ids are absent. */
  getAttackTechniques: (ids: string[]) => Promise<AttackTechnique[]>
  getDomainIntel: (domain: string) => Promise<DomainIntel>
  /** APIARY#4673: where a file run would put the sample and start it. */
  getRunPlacement: (
    route: string,
    startLocation: string,
    startSubfolder: string,
    workingDirectory: string,
  ) => Promise<RunPlacement | null>
  /** APIARY#4338: the team's automation profiles and each payload type's default. */
  getAutomationProfiles: () => Promise<AutomationProfiles | null>
  saveAutomationProfile: (
    input: Pick<
      AutomationProfile,
      | 'name'
      | 'description'
      | 'actions'
      | 'timing'
      | 'analyzersAfter'
      | 'defaultsFor'
    > & { id?: string },
  ) => Promise<AutomationProfile>
  deleteAutomationProfile: (id: string) => Promise<{ deleted: string }>
  abortGpuJob: (jobId: string) => Promise<boolean>
  /** APIARY#4146: the run report's local-LLM summary and Sigma rule jobs, with their results. Any signed-in reader. */
  getRunReportLlm: (kind: RunReportKind, id: string) => Promise<RunReportLlm>
  /** What a run's small bundle would hold and leave out (APIARY#4700); null
   * where the backend offers none. */
  getRunHandoff: (
    kind: RunReportKind,
    id: string,
  ) => Promise<RunHandoffWire | null>
  /** APIARY#4146: queue the summary or the Sigma rules on the GPU queue. Administrators (viewers are read-only). */
  requestRunReportLlm: (
    kind: RunReportKind,
    id: string,
    task: RunReportTask,
  ) => Promise<RunReportLlmJob>
  getEventDetail: (id: string) => Promise<EventDetail | null>
  getSessionDetail: (id: string) => Promise<SessionDetail | null>
  /** One page of a session's reported transfers (APIARY#4664); null where the
   * backend has no history for it. */
  getSessionTransfers: (
    id: string,
    after: string,
  ) => Promise<SessionTransfersWire | null>
  getIpProfile: (ip: string) => Promise<IpProfile | null>
  getBlockedIps: () => Promise<string[]>
  setIpBlocked: (
    ip: string,
    blocked: boolean,
    expiresDays?: number,
  ) => Promise<void>
  getReplayDetail: (shasum: string) => Promise<ReplayDetail | null>
  searchAll: (query: string, limit?: number) => Promise<SearchGroup[]>
  /** Alertmanager sending: settings, service, alerts, silences (APIARY#4477). */
  getAlertDelivery: () => Promise<AlertDelivery>
  setAlertSending: (enabled: boolean) => Promise<void>
  /** The signed-in account's own address, filled in by the server. */
  setMyAlertMail: (send: boolean) => Promise<void>
  removeAlertRecipient: (address: string) => Promise<void>
  addAlertSilence: (silence: {
    feed: string | null
    hours: number
    reason: string
  }) => Promise<void>
  endAlertSilence: (id: string) => Promise<void>
  /** Maintenance windows for alert sending (APIARY#4707). */
  getAlertWindows: () => Promise<AlertWindowsWire>
  /** The recent alerts a window of this scope would have held. */
  getAlertWindowPreview: (
    scope: AlertWindowScope,
  ) => Promise<AlertWindowPreviewWire>
  /** The same id with the same content changes nothing. */
  createAlertWindow: (
    id: string,
    window: NewAlertWindow,
  ) => Promise<AlertWindowWire>
  cancelAlertWindow: (id: string) => Promise<void>
  getDeadLetters: (query: string) => Promise<DeadLetterList>
  getDeadLetter: (id: string) => Promise<DeadLetter | null>
  purgeDeadLetters: (query: string) => Promise<number>
  getProblemReports: (page?: PageRequest) => Promise<CountedPage<ProblemReport>>
  getProblemReport: (id: string) => Promise<ProblemReport | null>
  getMail: (sessionId: string) => Promise<CapturedMail | null>
  submitProblemReport: (input: ProblemReportInput) => Promise<{ id: string }>
  setProblemStatus: (id: string, status: ProblemStatus) => Promise<void>
  /** The named parts of the settings answer; all of them without a name. */
  getSettings: (parts?: SettingsPart[]) => Promise<SettingsData>
  savePreferences: (next: Preferences) => Promise<void>
  getPreferences: () => Promise<Preferences>
  getShellConfig: () => Promise<ShellConfig>
  validateConfig: <TSection extends ConfigSection>(
    section: TSection,
    value: DashboardConfig[TSection],
    fields?: string[],
  ) => Promise<ConfigProblems>
  saveConfigSection: <TSection extends ConfigSection>(
    section: TSection,
    value: DashboardConfig[TSection],
    fields?: string[],
  ) => Promise<
    { ok: true; revision: number } | { ok: false; problems: ConfigProblems }
  >
  runServiceAction: (
    name: string,
    action: 'start' | 'stop' | 'restart',
  ) => Promise<void>
  getServiceLogs: (name: string) => Promise<ServiceLogs | null>
  rollbackConfig: (revisionId: string) => Promise<void>
  getPayloadAnalysis: (hash: string) => Promise<PayloadAnalysis | null>
  /** The payload's whole static analysis as display regions, one backend read
   * (GET /api/v1/payloads/{hash}/static, dash#596). */
  getPayloadStatic: (
    hash: string,
    query: PayloadStaticQuery,
  ) => Promise<PayloadStaticPage>
  /** The payload's runs for the run view and the selected run, one backend
   * read (GET /api/v1/payloads/{hash}/runs, dash#596, #580). */
  getPayloadRuns: (
    hash: string,
    query: PayloadRunsQuery,
  ) => Promise<PayloadRunsPage>
  /** What one sandbox analyzer of a run recorded, for the run view: output
   * excerpts, created or changed files with previews, exported files with
   * their downloads (APIARY#4182). */
  getRunRecords: (
    runId: string,
    analyzerId: string,
    tz?: string,
  ) => Promise<RunRecords>
  /** One page of the runs that produced a file, or of the files its runs
   * produced (APIARY#4663). */
  getDerivations: (
    hash: string,
    direction: DerivationDirection,
    after: string,
  ) => Promise<DerivationsWire>
  /** The pages of a stored PDF file; null when the file is not stored
   * (APIARY#4726). */
  getDocumentPages: (hash: string) => Promise<DocumentPagesWire | null>
  /** The runs of other samples that share exact evidence with this one
   * (apiary-dashboard#732). */
  getRelatedRuns: (
    runId: string,
    page: number,
    tz?: string,
  ) => Promise<RelatedRuns>
  /** What the runs this account may open recorded about a DNS name
   * (APIARY#4734). */
  getDnsHistory: (
    name: string,
    page: number,
    tz?: string,
  ) => Promise<DnsHistory>
  /** The sandbox run viewer's shell for one analyzer of a run: header,
   * verdict, tags, actions, counts, status line and Key findings
   * (apiary-dashboard#612). */
  getRunViewer: (
    runId: string,
    analyzerId: string,
    tz?: string,
  ) => Promise<RunViewer>
  /** The run viewer's Results menu (apiary-dashboard#612). */
  getRunViewerResults: (
    runId: string,
    analyzerId: string,
  ) => Promise<RunViewerResults>
  /** The run viewer's process tree from payload start, filtered and paged
   * by the backend (apiary-dashboard#612, step 2). */
  getRunViewerProcesses: (
    runId: string,
    analyzerId: string,
    q: string,
    important: boolean,
    page: number,
  ) => Promise<RunViewerProcesses>
  /** One process of the tree for its details drawer (apiary-dashboard#612,
   * step 2a). */
  getRunViewerProcess: (
    runId: string,
    analyzerId: string,
    pid: number,
  ) => Promise<RunViewerProcessDetail>
  /** One process in full, for the run viewer's process detail
   * (apiary-dashboard#612, step 7). */
  getRunViewerProcessDetail: (
    runId: string,
    analyzerId: string,
    pid: number,
  ) => Promise<RunViewerProcessFull>
  /** One events table of the process detail, filtered to a time segment,
   * by text and paged by the backend (apiary-dashboard#612, step 8). */
  getRunViewerProcessEvents: (
    runId: string,
    analyzerId: string,
    pid: number,
    kind: RunViewerEventKind,
    from: number | null,
    to: number | null,
    q: string,
    view: 'simple' | 'raw',
    page: number,
  ) => Promise<RunViewerProcessEvents>
  /** One behaviour of a process at one of its events, for the Behavior
   * activities dialog (apiary-dashboard#612, step 9). */
  getRunViewerBehaviour: (
    runId: string,
    analyzerId: string,
    pid: number,
    behaviour: string,
    event: number,
  ) => Promise<RunViewerBehaviour>
  /** One row's detail dialog in the run viewer's Network section: Network
   * stream, Request details or Threat details (apiary-dashboard#612). */
  getRunViewerRow: (
    runId: string,
    analyzerId: string,
    tab: 'connections' | 'http' | 'threats',
    row: number,
    stream: number,
    page: number,
    all: boolean,
  ) => Promise<RunViewerRowDetail>
  /** One tab of the run viewer's Network section, filtered and paged by the
   * backend (apiary-dashboard#612, step 3). */
  getRunViewerNetwork: (
    runId: string,
    analyzerId: string,
    tab: RunViewerNetwork['tab'],
    q: string,
    important: boolean,
    page: number,
  ) => Promise<RunViewerNetwork>
  /** The run viewer's Files section, filtered and paged by the backend
   * (apiary-dashboard#612, step 4). */
  getRunViewerFiles: (
    runId: string,
    analyzerId: string,
    q: string,
    important: boolean,
    page: number,
  ) => Promise<RunViewerRecordsTable>
  /** The run viewer's Browser data tab: the pages a URL run opened
   * (apiary-dashboard#612, step 5). */
  getRunViewerPages: (
    runId: string,
    analyzerId: string,
    q: string,
    important: boolean,
    page: number,
    unresolved?: boolean,
  ) => Promise<RunViewerPages>
  /** The steps between a URL run's pages (apiary-dashboard#735). */
  getRunViewerNavigation: (
    runId: string,
    analyzerId: string,
    order: 'tree' | 'time',
  ) => Promise<RunViewerNavigation>
  /** The run viewer's Actions tab: the detected behaviours by priority
   * (apiary-dashboard#612, step 5). */
  getRunViewerBehaviours: (
    runId: string,
    analyzerId: string,
    q: string,
    important: boolean,
    page: number,
  ) => Promise<RunViewerRecordsTable>
  /** The run viewer's Debug section, filtered and paged by the backend
   * (apiary-dashboard#612, step 4). */
  getRunViewerDebug: (
    runId: string,
    analyzerId: string,
    q: string,
    important: boolean,
    page: number,
  ) => Promise<RunViewerRecordsTable>
  queuePayloadAction: (hash: string, action: PayloadAction) => Promise<string>
  /** APIARY#4338 part C: steer a Rev·Deck run (administrators). Resolves to what was queued. */
  revDeckAction: (
    sha: string,
    target: 'standalone' | 'embedded',
    action: RevDeckAction,
  ) => Promise<string>
  getSandboxRun: (job: string) => Promise<SandboxRun | null>
  /** CAPE's full report for one payload (`cape-analysis-v1`), verbatim: the run report reads its process tree from it (#4102). */
  getCapeRaw: (sha: string) => Promise<Record<string, unknown> | null>
  getSandboxLiveStatus: () => Promise<{
    running: boolean
    job?: string
    since?: string
  }>
  getSandboxVncBridge: () => Promise<{ job: string; bridge: string } | null>
  /** Admin-only (authorize.ts): ports asked for while nothing answers
   * (APIARY#4661), as the backend ranks them. */
  getPortDemand: () => Promise<PortDemand | null>
  /** Admin-only (authorize.ts): the top credential pairs with counts (D4). */
  getCredentialPairs: () => Promise<CredentialPair[]>
  getGhidraAnalysis: (
    sha: string,
    tz?: string,
  ) => Promise<GhidraAnalysis | null>
  getArtifacts: (kind: string, key: string) => Promise<ArtifactRow[] | null>
  getArtifactFile: (
    kind: string,
    key: string,
    filename: string,
  ) => Promise<ArtifactFile | null>
  getRevDeckRuns: () => Promise<RevDeckRun[]>
  getRevDeckRun: (sha: string) => Promise<RevDeckRun | null>
  /** Admin-only (authorize.ts): one Rev·Deck tool output whole, from the run's transcript artifact (APIARY#4173). Null when the artifact or the key is gone. */
  getRevDeckOutput: (
    sha: string,
    filename: string,
    ref: string,
  ) => Promise<string | null>
  getCapeRuns: () => Promise<CapeRun[]>
  getCapeRun: (sha: string) => Promise<CapeRun | null>
  getGithubAnalyses: () => Promise<GithubAnalysis[]>
  getGithubAnalysis: (sha: string) => Promise<GithubAnalysis | null>
  getOverviewViews: (view: string, section: string) => Promise<OverviewViews>
  getSourceEvents: (ip: string, range?: string) => Promise<HoneypotEvent[]>
  getSourceSessions: (ip: string, range?: string) => Promise<SessionSummary[]>
  getSourceNetwork: (ip: string) => Promise<SourceNetwork | null>
  getSourceIdentity: (ip: string) => Promise<AttackerEntity | null>
  getSessionSummary: (id: string) => Promise<SessionSummary | null>
  getSessionEvents: (id: string) => Promise<HoneypotEvent[]>
  getPayloadDelivery: (hash: string) => Promise<{
    events: HoneypotEvent[]
    sessions: SessionSummary[]
    sources: CountRow[]
  }>
  getNetwork: (cidr: string) => Promise<NetworkEntity | null>
  getAsn: (asn: string) => Promise<AsnEntity | null>
  getCampaign: (cidr: string) => Promise<CampaignEntity | null>
  getCluster: (kind: string, value: string) => Promise<ClusterEntity | null>
  getIdentity: (id: string) => Promise<IdentityEntity | null>
  getIdentityIndicators: (
    id: string,
    kind: IndicatorKind,
    offset: number,
    limit: number,
    query: string,
  ) => Promise<IdentityIndicatorPage | null>
  getIdentityFusion: (id: string) => Promise<IdentityFusion | null>
  getAlertDetail: (key: string, tz?: string) => Promise<AlertFinding | null>
  getTrail: (kind: TrailKind, id: string, tz?: string) => Promise<Trail | null>
  getAnomaly: (
    id: string,
  ) => Promise<{ anomaly: MlAnomaly; event: HoneypotEvent | null } | null>
  getLlmAnalysis: (
    id: string,
  ) => Promise<{ analysis: LlmAnalysis; events: HoneypotEvent[] } | null>
  getAgentCampaign: (
    id: string,
  ) => Promise<{ campaign: AgentCampaign; events: HoneypotEvent[] } | null>
  getIocCatalog: () => Promise<Record<IocHubKind, IocRow[]>>
  getIoc: (kind: string, value: string) => Promise<IocEntity | null>
  getIocMembers: (kind: string, value: string) => Promise<IocMembers | null>
  getEntityTimeline: (
    kind: TimelineEntity,
    id: string,
    range?: string,
  ) => Promise<TimelineItem[]>
  getTimelinePage: (
    kind: TimelineEntity,
    id: string,
    range: string | undefined,
    move: TimelineMove,
  ) => Promise<TimelinePage | null>
  getRelated: (
    kind: TimelineEntity | 'event',
    id: string,
  ) => Promise<RelatedGroup[]>
}
