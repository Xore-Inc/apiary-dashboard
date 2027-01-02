// One query per backend resource (#309): the server function of
// src/data/queries.ts it reads through, and how fast its answer moves
// (lib/query.ts FRESHNESS). The key is the function's name plus its
// arguments, so the same entity read on two pages is one cache entry and one
// call. Mutations invalidate by these names (`queryKey: [name]` matches every
// argument list).
import { backendGapOf } from '#/lib/backendGap'
import { orRefused } from '#/lib/refusal'
import { resource } from '#/lib/query'
import type { Freshness } from '#/lib/query'
import { shareRowsById } from '#/lib/rowIdentity'
import { DEFAULT_PREFERENCES_WIRE, preferences } from './adapters/settings'
import { asApiError } from './errors'
import type { OverviewPageQuery, OverviewPart, SessionUser } from './types'
import {
  getAgentCampaign,
  getAgentCampaigns,
  getAlertDetail,
  getTrail,
  getAlerts,
  getAnalysisPaths,
  getArchiveSelection,
  getMailAttachments,
  getUploadReceipts,
  getArchiveSelections,
  getWorkbenchRun,
  getRunSubscriptions,
  getRunSubscriptionPreview,
  getRunUpdates,
  getRunTags,
  getRunNotes,
  getPayloadAnalysisSummary,
  getPayloadAnalysisIndicators,
  getPayloadAnalysisHistory,
  getRecordFields,
  getAnalysisRuns,
  getAnalysisPerformance,
  getGpuQueuePage,
  getRunTargets,
  getWorkbenchRecipes,
  getRecentWorkbenchRuns,
  getAnalyzerCatalog,
  listRunPresets,
  getAutomationProfiles,
  getRunPlacement,
  getLiveStream,
  getAttackTechniques,
  getDomainIntel,
  getIndicatorContext,
  getReputation,
  getAnomaly,
  getArtifacts,
  getAsn,
  getAttackersPage,
  getPayloadsPage,
  getAuthEvents,
  getCampaign,
  getCanarytoken,
  getCanarytokens,
  getCapeRun,
  getCapeRuns,
  getCluster,
  getCommands,
  getCredentials,
  getDeadLetter,
  getAlertDelivery,
  getAlertWindows,
  getAlertWindowPreview,
  getDeadLetters,
  getEntityTimeline,
  getTimelinePage,
  getEventDetail,
  getEvents,
  getFacets,
  getGhidraAnalysis,
  getGithubAnalyses,
  getGithubAnalysis,
  getIdentity,
  getIdentityFusion,
  getIdentityIndicators,
  getInfraClusters,
  getIoc,
  getIocMembers,
  getIocCatalog,
  getIpProfile,
  getKillChain,
  getExploits,
  getFeeds,
  getDetections,
  getLlmAnalyses,
  getLlmAnalysis,
  getMail,
  getMlAnomalies,
  getOpenAlertCount,
  getNetwork,
  getNetworkCampaigns,
  getShellSummary,
  getOverviewPage,
  getOverviewViews,
  getCredentialPairs,
  getPortDemand,
  getFilterValues,
  getPayloadAnalysis,
  getPayloadRuns,
  getDerivations,
  getDocumentPages,
  getDnsHistory,
  getRelatedRuns,
  getRunRecords,
  getRunFamilyHints,
  getRequestExplanation,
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
  getPayloadStatic,
  getPayloadDelivery,
  getPayloads,
  getPreferences,
  getProblemReport,
  getProblemReports,
  getRecordings,
  getRelated,
  getReplayDetail,
  getReportHistory,
  getReports,
  getRevDeckOutput,
  getRevDeckRun,
  getRevDeckRuns,
  getSandboxLiveStatus,
  getSandboxRun,
  getRunHandoff,
  getRunReportLlm,
  getCapeRaw,
  getSensorCatalog,
  getSensorDetail,
  getSensorEvents,
  getSessionDetail,
  getSessionTransfers,
  getSessionUser,
  getRunShareAccess,
  checkRunComparison,
  getRunComparison,
  getSettings,
  getShellConfig,
  getSourceEvents,
  getSourceHealth,
  getCaptureCoverage,
  getSourceIdentity,
  getSourceNetwork,
  getSourcesGeography,
  getSourcesPage,
  getSourceSessions,
  getTopology,
  searchAll,
  searchHistory,
} from './queries'

// ---- the shell: every page reads these -----------------------------------

/** A read refused for want of a session (401): the server gives a caller
 * with no session nothing at all (server/authorize.ts), so the shell reads
 * the refusal as "signed out" and uses `signedOut` instead. Any other failure
 * still throws. */
const orSignedOut =
  <T>(read: () => Promise<T>, signedOut: () => T) =>
  async (): Promise<T> => {
    try {
      return await read()
    } catch (error) {
      if (asApiError(error)?.kind === 'expired') return signedOut()
      throw error
    }
  }

/** Who is signed in. Every data call still checks the session on the
 * server; this is the navigation guard's read, reused for 30 s. Signed out,
 * the server refuses it and the guard sends the browser to sign in. */
export const sessionUserQuery = resource(
  'getSessionUser',
  orSignedOut(getSessionUser, () => null),
  'normal',
)
/** The operator's preferences: shape the whole document. Signed out (the
 * sign-in pages), the built-in defaults: the server answers no one without a
 * session. */
export const preferencesQuery = resource(
  'getPreferences',
  orSignedOut(getPreferences, () => preferences(DEFAULT_PREFERENCES_WIRE)),
  'normal',
)
/** One share link's counts and access log, read when its panel opens (#4102). */
export const runShareAccessQuery = resource(
  'getRunShareAccess',
  getRunShareAccess,
  'live',
)
/** Presentation, map tiles, feature switches: deployment configuration. */
export const shellConfigQuery = resource(
  'getShellConfig',
  getShellConfig,
  'slow',
)
/** What the event filters offer (sensors, countries, protocols, ports): a
 * vocabulary that moves over days, so it is not asked again with every
 * visit to the live event list. */
export const filterValuesQuery = resource(
  'getFilterValues',
  getFilterValues,
  'slow',
)

// ---- live: asked again on every visit, and on focus/reconnect ----------

export const alertsQuery = resource(
  'getAlerts',
  (query?: Parameters<typeof getAlerts>[0]) =>
    orRefused(query?.text, getAlerts(query)),
  'live',
)
export const openAlertCountQuery = resource(
  'getOpenAlertCount',
  getOpenAlertCount,
  'live',
)
/** The event explorer and live feed: one entry per filter set and page. */
// Refreshed every 3 s while live: unchanged rows stay the same objects, so
// only the rows that arrived render (lib/rowIdentity.ts, #578).
export const eventsQuery = resource(
  'getEvents',
  getEvents,
  'live',
  shareRowsById,
)
export const sourceHealthQuery = resource(
  'getSourceHealth',
  getSourceHealth,
  'live',
)
/** Attachments of the stored mail against the inventory (APIARY#4716). */
export const mailAttachmentsQuery = resource(
  'getMailAttachments',
  getMailAttachments,
  'normal',
)
/** Upload receipts against the stored files (#963). */
export const uploadReceiptsQuery = resource(
  'getUploadReceipts',
  getUploadReceipts,
  'normal',
)
export const sandboxLiveStatusQuery = resource(
  'getSandboxLiveStatus',
  getSandboxLiveStatus,
  'live',
)

// ---- normal: lists and aggregates, reused for 30 s --------------------------

/** What each sensor captured alone and with others (apiary-dashboard#730). */
export const captureCoverageQuery = resource(
  'getCaptureCoverage',
  getCaptureCoverage,
  'normal',
)

/** The shell's summary (the bell, the toasts' preferences and conditions):
 * refreshed on the bell's own minute and by acknowledging, so a navigation
 * reuses it for 30 s. */
export const shellSummaryQuery = resource(
  'getShellSummary',
  getShellSummary,
  'normal',
)
/** One region of the overview's live view (#578): the backend's answer for
 * that region, its selection and range; each region its own cache entry. */
const overviewPart = <TPart extends OverviewPart>(
  freshness: Freshness = 'normal',
) =>
  resource(
    'getOverviewPage',
    (query: OverviewPageQuery & { part: TPart }) => getOverviewPage(query),
    freshness,
  )
export const overviewPageQuery = {
  description: overviewPart<'description'>('live'),
  // The headline numbers, timeline and recent events follow the live stream;
  // the other regions and the deep-dive views move slowly and are asked again
  // only once their own freshness has run out (dash#344).
  head: overviewPart<'head'>('live'),
  activity: overviewPart<'activity'>(),
  origins: overviewPart<'origins'>(),
  vectors: overviewPart<'vectors'>(),
}
export const overviewViewsQuery = resource(
  'getOverviewViews',
  getOverviewViews,
  'normal',
)
/** APIARY#4661: administrators only. */
export const portDemandQuery = resource(
  'getPortDemand',
  getPortDemand,
  'normal',
)
/** The admin-only credential pairs (D4): read only by an administrator's overview. */
export const credentialPairsQuery = resource(
  'getCredentialPairs',
  getCredentialPairs,
  'normal',
)
/** The Attack sources page (#578): one backend page, filtered and totalled there. */
export const sourcesPageQuery = resource(
  'getSourcesPage',
  getSourcesPage,
  'normal',
)
/** The map and the country totals, which the backend renews every five
 * minutes: one read for every filter and page of the list (#715). */
export const sourcesGeographyQuery = resource(
  'getSourcesGeography',
  getSourcesGeography,
  'slow',
)
export const networkCampaignsQuery = resource(
  'getNetworkCampaigns',
  getNetworkCampaigns,
  'normal',
)
/** The Attacker identities page (#578): one backend page with the real totals. */
export const attackersPageQuery = resource(
  'getAttackersPage',
  getAttackersPage,
  'normal',
)
/** The Captured payloads page (#578): one backend page, its picks and counts. */
export const payloadsPageQuery = resource(
  'getPayloadsPage',
  getPayloadsPage,
  'normal',
)
export const infraClustersQuery = resource(
  'getInfraClusters',
  getInfraClusters,
  'normal',
)
export const killChainQuery = resource('getKillChain', getKillChain, 'normal')
export const exploitsQuery = resource('getExploits', getExploits, 'slow')
/** APIARY#4339: upstream feed freshness and the Sigma detections. */
export const feedsQuery = resource('getFeeds', getFeeds, 'normal')
export const detectionsQuery = resource(
  'getDetections',
  getDetections,
  'normal',
)
/** APIARY#4339 feeds-2: the per-source reputation of one address, hash or domain. */
export const commandsQuery = resource('getCommands', getCommands, 'normal')
export const recordingsQuery = resource(
  'getRecordings',
  getRecordings,
  'normal',
)
export const authEventsQuery = resource(
  'getAuthEvents',
  getAuthEvents,
  'normal',
)
export const credentialsQuery = resource(
  'getCredentials',
  getCredentials,
  'normal',
)
export const canarytokenQuery = resource(
  'getCanarytoken',
  getCanarytoken,
  'normal',
)
export const canarytokensQuery = resource(
  'getCanarytokens',
  getCanarytokens,
  'normal',
)
export const payloadsQuery = resource('getPayloads', getPayloads, 'normal')
export const alertDeliveryQuery = resource(
  'getAlertDelivery',
  getAlertDelivery,
  'normal',
)
/** Maintenance windows for alert sending (#731). */
export const alertWindowsQuery = resource(
  'getAlertWindows',
  getAlertWindows,
  'live',
)
export const alertWindowPreviewQuery = resource(
  'getAlertWindowPreview',
  getAlertWindowPreview,
  'live',
)
export const deadLettersQuery = resource(
  'getDeadLetters',
  getDeadLetters,
  'normal',
)
export const problemReportsQuery = resource(
  'getProblemReports',
  getProblemReports,
  'normal',
)
export const problemReportQuery = resource(
  'getProblemReport',
  getProblemReport,
  'normal',
)
export const mlAnomaliesQuery = resource(
  'getMlAnomalies',
  getMlAnomalies,
  'normal',
)
export const llmAnalysesQuery = resource(
  'getLlmAnalyses',
  getLlmAnalyses,
  'normal',
)
export const agentCampaignsQuery = resource(
  'getAgentCampaigns',
  getAgentCampaigns,
  'normal',
)
export const capeRunsQuery = resource('getCapeRuns', getCapeRuns, 'normal')
export const revDeckRunsQuery = resource(
  'getRevDeckRuns',
  getRevDeckRuns,
  'normal',
)
export const githubAnalysesQuery = resource(
  'getGithubAnalyses',
  getGithubAnalyses,
  'normal',
)
/** One payload's analysis paths, each with its newest run (#579). */
export const analysisPathsQuery = resource(
  'getAnalysisPaths',
  getAnalysisPaths,
  'normal',
)
/** One workbench run with its children, for its workspace page. */
export const workbenchRunQuery = resource(
  'getWorkbenchRun',
  getWorkbenchRun,
  'live',
)
/** APIARY#4399: the tags on a run. */
/** Following finished runs (APIARY#4705). */
export const runSubscriptionsQuery = resource(
  'getRunSubscriptions',
  getRunSubscriptions,
  'live',
)
export const runSubscriptionPreviewQuery = resource(
  'getRunSubscriptionPreview',
  getRunSubscriptionPreview,
  'live',
)
export const runUpdatesQuery = resource('getRunUpdates', getRunUpdates, 'live')
export const runTagsQuery = resource('getRunTags', getRunTags, 'normal')
/** APIARY#4666: the notes on a run's recording (administrators). */
/** What a run's small bundle would hold and leave out (#725). */
export const runHandoffQuery = resource(
  'getRunHandoff',
  getRunHandoff,
  'normal',
)
export const runNotesQuery = resource('getRunNotes', getRunNotes, 'normal')
/** APIARY#4399: one request's explanation job. */
export const requestExplanationQuery = resource(
  'getRequestExplanation',
  getRequestExplanation,
  'normal',
)
/** APIARY#4399: family hints of a run's sample. */
export const runFamilyHintsQuery = resource(
  'getRunFamilyHints',
  getRunFamilyHints,
  'normal',
)
/** The payload analysis page's sub-pages, one backend read each (#579). */
export const payloadAnalysisSummaryQuery = resource(
  'getPayloadAnalysisSummary',
  getPayloadAnalysisSummary,
  'normal',
)
export const payloadAnalysisIndicatorsQuery = resource(
  'getPayloadAnalysisIndicators',
  getPayloadAnalysisIndicators,
  'slow',
)
export const payloadAnalysisHistoryQuery = resource(
  'getPayloadAnalysisHistory',
  getPayloadAnalysisHistory,
  'normal',
)
/** The results page's runs, one page per answer (#578). */
export const analysisRunsQuery = resource(
  'getAnalysisRuns',
  getAnalysisRuns,
  'normal',
)
/** Waiting, working and the time to the first result (#729). */
export const analysisPerformanceQuery = resource(
  'getAnalysisPerformance',
  getAnalysisPerformance,
  'normal',
)
/** The payload's Static tab: one backend read of every static record (dash#596). */
export const payloadStaticQuery = resource(
  'getPayloadStatic',
  getPayloadStatic,
  'slow',
)
/** The payload's run view: its runs and the selected one (dash#596, #580). */
export const payloadRunsQuery = resource(
  'getPayloadRuns',
  getPayloadRuns,
  'normal',
)
/** One sandbox analyzer's records in the run view (APIARY#4182). */
export const runRecordsQuery = resource(
  'getRunRecords',
  getRunRecords,
  'normal',
)
/** One page of a file's origins, or of what its runs produced (#664). */
export const derivationsQuery = resource(
  'getDerivations',
  getDerivations,
  'normal',
)
/** The pages of a stored PDF file (APIARY#4726). */
export const documentPagesQuery = resource(
  'getDocumentPages',
  getDocumentPages,
  'normal',
)
/** The runs of other samples related to one run, one page of them
 * (apiary-dashboard#732). */
export const relatedRunsQuery = resource(
  'getRelatedRuns',
  getRelatedRuns,
  'normal',
)
/** What the runs recorded about a DNS name (APIARY#4734). */
export const dnsHistoryQuery = resource(
  'getDnsHistory',
  getDnsHistory,
  'normal',
)
/** The sandbox run viewer's shell (apiary-dashboard#612). */
export const runViewerQuery = resource('getRunViewer', getRunViewer, 'normal')
/** The run viewer's Results menu, read when the menu opens
 * (apiary-dashboard#612). */
export const runViewerResultsQuery = resource(
  'getRunViewerResults',
  getRunViewerResults,
  'normal',
)
/** The run viewer's process tree, one page of it (apiary-dashboard#612). */
export const runViewerProcessesQuery = resource(
  'getRunViewerProcesses',
  getRunViewerProcesses,
  'normal',
)
/** One process for the tree's details drawer (apiary-dashboard#612). */
export const runViewerProcessQuery = resource(
  'getRunViewerProcess',
  getRunViewerProcess,
  'normal',
)
/** One process in full, for the process detail (apiary-dashboard#612). */
export const runViewerProcessDetailQuery = resource(
  'getRunViewerProcessDetail',
  getRunViewerProcessDetail,
  'normal',
)
/** One events table of the process detail (apiary-dashboard#612). */
export const runViewerProcessEventsQuery = resource(
  'getRunViewerProcessEvents',
  getRunViewerProcessEvents,
  'normal',
)
/** One behaviour of a process, for its dialog (apiary-dashboard#612). */
export const runViewerBehaviourQuery = resource(
  'getRunViewerBehaviour',
  getRunViewerBehaviour,
  'normal',
)
/** One row's detail dialog in the Network section (apiary-dashboard#612). */
export const runViewerRowQuery = resource(
  'getRunViewerRow',
  getRunViewerRow,
  'normal',
)
/** One tab of the run viewer's Network section (apiary-dashboard#612). */
export const runViewerNetworkQuery = resource(
  'getRunViewerNetwork',
  getRunViewerNetwork,
  'normal',
)
/** The run viewer's Files section (apiary-dashboard#612). */
export const runViewerFilesQuery = resource(
  'getRunViewerFiles',
  getRunViewerFiles,
  'normal',
)
/** The run viewer's Browser data tab (apiary-dashboard#612). */
export const runViewerPagesQuery = resource(
  'getRunViewerPages',
  getRunViewerPages,
  'normal',
)
/** The steps between a URL run's pages (apiary-dashboard#735). */
export const runViewerNavigationQuery = resource(
  'getRunViewerNavigation',
  getRunViewerNavigation,
  'normal',
)
/** The run viewer's Actions tab (apiary-dashboard#612). */
export const runViewerBehavioursQuery = resource(
  'getRunViewerBehaviours',
  getRunViewerBehaviours,
  'normal',
)
/** The run viewer's Debug section (apiary-dashboard#612). */
export const runViewerDebugQuery = resource(
  'getRunViewerDebug',
  getRunViewerDebug,
  'normal',
)
/** apiary-dashboard#673. */
export const archiveSelectionsQuery = resource(
  'getArchiveSelections',
  getArchiveSelections,
  'live',
)
export const archiveSelectionQuery = resource(
  'getArchiveSelection',
  getArchiveSelection,
  'slow',
)

/** The workbench tab's own regions: the operator's newest runs, and the GPU
 * queue they wait in (live: a run's progress is why the tab is open). */
export const recentWorkbenchRunsQuery = resource(
  'getRecentWorkbenchRuns',
  getRecentWorkbenchRuns,
  'live',
)
/** APIARY#4674: a comparison (its runs move while it is open), and what one
 * would run. */
export const runComparisonQuery = resource(
  'getRunComparison',
  getRunComparison,
  'live',
)
export const runComparisonCheckQuery = resource(
  'checkRunComparison',
  checkRunComparison,
  'live',
)
/** The new-run dialog's sample picker (#578): the backend's options for the
 * operator's text. */
export const runTargetsQuery = resource(
  'getRunTargets',
  (query: Parameters<typeof getRunTargets>[0]) =>
    orRefused(query.q, getRunTargets(query)),
  'normal',
)
/** The saved recipes the new-run dialog offers. */
export const workbenchRecipesQuery = resource(
  'getWorkbenchRecipes',
  getWorkbenchRecipes,
  'normal',
)
/** One page of the GPU queue (#578): the backend pages, counts and formats it. */
export const gpuQueuePageQuery = resource(
  'getGpuQueuePage',
  getGpuQueuePage,
  'live',
)
export const runPresetsQuery = resource(
  'listRunPresets',
  listRunPresets,
  'normal',
)
/** APIARY#4673: the run dialog's preview; a refusal is an answer, shown at the field. */
export const runPlacementQuery = resource(
  'getRunPlacement',
  (...args: Parameters<typeof getRunPlacement>) =>
    orRefused(args[0], getRunPlacement(...args)),
  'slow',
)
/** APIARY#4338: ATT&CK rows for technique ids. */
export const attackTechniquesQuery = resource(
  'getAttackTechniques',
  getAttackTechniques,
  'normal',
)
export const domainIntelQuery = resource(
  'getDomainIntel',
  getDomainIntel,
  'slow',
)
/** What is known here about the indicators of one table (APIARY#4725). */
export const indicatorContextQuery = resource(
  'getIndicatorContext',
  getIndicatorContext,
  'normal',
)
export const reputationQuery = resource('getReputation', getReputation, 'slow')
/** APIARY#4338: the team's automation profiles. */
export const automationProfilesQuery = resource(
  'getAutomationProfiles',
  getAutomationProfiles,
  'normal',
)
/** APIARY#4338: one live connection's stream (fetched when its row is opened). */
export const liveStreamQuery = resource(
  'getLiveStream',
  getLiveStream,
  'normal',
)
export const topologyQuery = resource('getTopology', getTopology, 'normal')
export const searchHistoryQuery = resource(
  'searchHistory',
  (...args: Parameters<typeof searchHistory>) =>
    orRefused(args[0], searchHistory(...args)),
  'normal',
)
export const searchAllQuery = resource(
  'searchAll',
  (...args: Parameters<typeof searchAll>) =>
    orRefused(args[0], searchAll(...args)),
  'normal',
)
/** The counted facets: the explorer and the report pickers run without
 * them until the backend serves them (APIARY#3524), so a refusal is a gap. */
export const facetsQuery = resource(
  'getFacets',
  (...args: Parameters<typeof getFacets>) => backendGapOf(getFacets(...args)),
  'normal',
)
/** A source's own events, sessions and timeline over the chosen range. */
export const sourceEventsQuery = resource(
  'getSourceEvents',
  getSourceEvents,
  'normal',
)
export const sourceSessionsQuery = resource(
  'getSourceSessions',
  getSourceSessions,
  'normal',
)
export const alertDetailQuery = resource(
  'getAlertDetail',
  getAlertDetail,
  'normal',
)
export const trailQuery = resource('getTrail', getTrail, 'normal')

// ---- slow: detail pages, catalogs, configuration, reports: minutes ---------

export const ipProfileQuery = resource('getIpProfile', getIpProfile, 'slow')
export const asnQuery = resource('getAsn', getAsn, 'slow')
export const campaignQuery = resource('getCampaign', getCampaign, 'slow')
export const networkQuery = resource('getNetwork', getNetwork, 'slow')
export const clusterQuery = resource('getCluster', getCluster, 'slow')
export const identityQuery = resource('getIdentity', getIdentity, 'slow')
export const identityIndicatorsQuery = resource(
  'getIdentityIndicators',
  getIdentityIndicators,
  'slow',
)
export const identityFusionQuery = resource(
  'getIdentityFusion',
  getIdentityFusion,
  'slow',
)
export const iocQuery = resource('getIoc', getIoc, 'slow')
export const iocMembersQuery = resource('getIocMembers', getIocMembers, 'slow')
export const iocCatalogQuery = resource('getIocCatalog', getIocCatalog, 'slow')
export const eventDetailQuery = resource(
  'getEventDetail',
  getEventDetail,
  'slow',
)
export const sessionDetailQuery = resource(
  'getSessionDetail',
  getSessionDetail,
  'slow',
)
/** One page of a session's reported transfers (#663). */
export const sessionTransfersQuery = resource(
  'getSessionTransfers',
  getSessionTransfers,
  'normal',
)
export const replayDetailQuery = resource(
  'getReplayDetail',
  getReplayDetail,
  'slow',
)
export const mailQuery = resource('getMail', getMail, 'slow')
export const anomalyQuery = resource('getAnomaly', getAnomaly, 'slow')
export const llmAnalysisQuery = resource(
  'getLlmAnalysis',
  getLlmAnalysis,
  'slow',
)
export const agentCampaignQuery = resource(
  'getAgentCampaign',
  getAgentCampaign,
  'slow',
)
export const deadLetterQuery = resource('getDeadLetter', getDeadLetter, 'slow')
export const payloadAnalysisQuery = resource(
  'getPayloadAnalysis',
  getPayloadAnalysis,
  'slow',
)
export const payloadDeliveryQuery = resource(
  'getPayloadDelivery',
  getPayloadDelivery,
  'slow',
)
export const capeRunQuery = resource('getCapeRun', getCapeRun, 'slow')
export const revDeckRunQuery = resource('getRevDeckRun', getRevDeckRun, 'slow')
export const revDeckOutputQuery = resource(
  'getRevDeckOutput',
  getRevDeckOutput,
  'slow',
)
export const githubAnalysisQuery = resource(
  'getGithubAnalysis',
  getGithubAnalysis,
  'slow',
)
export const ghidraAnalysisQuery = resource(
  'getGhidraAnalysis',
  getGhidraAnalysis,
  'slow',
)
export const sandboxRunQuery = resource('getSandboxRun', getSandboxRun, 'slow')
/** APIARY#4146: the run report's local-LLM jobs; the panel refetches it while a job waits or runs. */
export const runReportLlmQuery = resource(
  'getRunReportLlm',
  getRunReportLlm,
  'live',
)
export const capeRawQuery = resource('getCapeRaw', getCapeRaw, 'slow')
export const artifactsQuery = resource('getArtifacts', getArtifacts, 'slow')
export const analyzerCatalogQuery = resource(
  'getAnalyzerCatalog',
  getAnalyzerCatalog,
  'slow',
)
export const sourceIdentityQuery = resource(
  'getSourceIdentity',
  getSourceIdentity,
  'slow',
)
export const sourceNetworkQuery = resource(
  'getSourceNetwork',
  getSourceNetwork,
  'slow',
)
export const sensorDetailQuery = resource(
  'getSensorDetail',
  (sensor: string, _user: SessionUser) => getSensorDetail(sensor),
  'slow',
)
export const sensorEventsQuery = resource(
  'getSensorEvents',
  (sensor: string, page: number, _user: SessionUser) =>
    getSensorEvents(sensor, page),
  'normal',
)
export const sensorCatalogQuery = resource(
  'getSensorCatalog',
  getSensorCatalog,
  'slow',
)
export const settingsQuery = resource('getSettings', getSettings, 'slow')
export const reportsQuery = resource('getReports', getReports, 'slow')
export const reportHistoryQuery = resource(
  'getReportHistory',
  getReportHistory,
  'slow',
)

/** The related panel and entity timelines: slow aggregates (APIARY#3856,
 * up to 30 s on a heavy source), so kept for minutes once answered. A
 * backend gap is an answer the panel shows (lib/backendGap), never reused. */
export const relatedQuery = resource(
  'getRelated',
  (...args: Parameters<typeof getRelated>) => backendGapOf(getRelated(...args)),
  'slow',
)
export const timelinePageQuery = resource(
  'getTimelinePage',
  (...args: Parameters<typeof getTimelinePage>) =>
    backendGapOf(getTimelinePage(...args)),
  'slow',
)
export const entityTimelineQuery = resource(
  'getEntityTimeline',
  (...args: Parameters<typeof getEntityTimeline>) =>
    backendGapOf(getEntityTimeline(...args)),
  'slow',
)
export const recordFieldsQuery = resource(
  'getRecordFields',
  getRecordFields,
  'slow',
)
