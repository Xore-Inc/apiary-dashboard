// dash#719: what a viewer may call, written down on its own. A query becomes
// viewer-readable by its name alone (server/authorize.ts `isRead`), and the
// generated matrix follows the code, so neither asks anyone. This list does:
// widening it is an edit here, made and reviewed on purpose. It is not derived
// from the policy; never regenerate it from the code to turn a failure green.
import { describe, expect, it } from 'vitest'
import { queryNames } from '#/data/backend'
import type { SessionUser } from '#/data/types'
import { authorize } from '#/server/authorize'

const VIEWER_QUERIES: readonly string[] = [
  'openSharedRun',
  'getAgentCampaign',
  'getAgentCampaigns',
  'getAlertDetail',
  'getAlerts',
  'getAnalysisPaths',
  'getAnalysisRuns',
  // APIARY#4708: counted by the backend over the caller's own runs only.
  'getAnalysisPerformance',
  'getAnalyzerCatalog',
  'getAnomaly',
  'getAsn',
  'getAttackTechniques',
  'getAttackersPage',
  'getBlockedIps',
  'getCampaign',
  'getCanarytokens',
  'getCapeRaw',
  'getCapeRun',
  'getCapeRuns',
  'getCaptureCoverage',
  'getCluster',
  'getCommands',
  'getDetections',
  'getDomainIntel',
  'getEntityTimeline',
  'getEventDetail',
  'getEvents',
  'getExploits',
  'getFacets',
  'getFeeds',
  'getFilterValues',
  'getGhidraAnalysis',
  'getGithubAnalyses',
  'getGithubAnalysis',
  'getGpuQueuePage',
  'getIdentity',
  'getIdentityFusion',
  'getIdentityIndicators',
  'getInfraClusters',
  'getIoc',
  'getIocCatalog',
  'getIocMembers',
  'getIpProfile',
  'getKillChain',
  'getLiveStream',
  'getLlmAnalyses',
  'getLlmAnalysis',
  'getMlAnomalies',
  'getNetwork',
  'getNetworkCampaigns',
  'getOverviewPage',
  'getOverviewViews',
  'getPayloadAnalysis',
  'getPayloadAnalysisHistory',
  'getPayloadAnalysisIndicators',
  'getPayloadAnalysisSummary',
  'getPayloadDelivery',
  'getPayloadRuns',
  'getPayloadStatic',
  'getPayloads',
  'getPayloadsPage',
  'getPreferences',
  'getRecentWorkbenchRuns',
  'getRecordFields',
  'getRecordings',
  'getRelated',
  'getReplayDetail',
  'getReportHistory',
  'getReports',
  // APIARY#4725: local records only; the backend counts runs in the caller's own scope.
  'getIndicatorContext',
  'getReputation',
  'getRevDeckRun',
  'getRevDeckRuns',
  'getRunReportLlm',
  'getRunShareAccess',
  // APIARY#4399: names from analyses a viewer already reads by hash, for a
  // run in the caller's scope.
  'getRunFamilyHints',
  // APIARY#4399 (Xore, 2026-12-26): everyone sees a run's tags; only
  // administrators change them, and the adder's name is theirs alone.
  // APIARY#4673: checks three typed values and words two paths; reads nothing stored.
  'getRunPlacement',
  'getRunSubscriptionPreview',
  'getRunSubscriptions',
  'getRunTags',
  'getRunUpdates',
  'getRunTargets',
  'getSandboxRun',
  'getSensorCatalog',
  'getSensorDetail',
  'getSensorEvents',
  'getSessionDetail',
  'getSessionEvents',
  'getSessionSummary',
  // APIARY#4664: the session's own events, which a viewer already reads; the
  // backend takes the passwords out of the addresses.
  'getSessionTransfers',
  'getSessionUser',
  'getShellConfig',
  'getShellSummary',
  'getSourceEvents',
  'getSourceHealth',
  'getSourceIdentity',
  'getSourceNetwork',
  'getSourceSessions',
  'getTimelinePage',
  'getTrail',
  'getSourcesGeography',
  'getSourcesPage',
  'getTopology',
  'getWorkbenchRecipes',
  'getWorkbenchRun',
  'resolveHash',
  'searchAll',
  'searchHistory',
  'semanticSearch',
]

const viewer: SessionUser = {
  name: 'Viewer',
  email: 'viewer@example.test',
  roles: ['viewer'],
}

/** The queries a viewer may run that the list does not name, and the other
 * way round. */
function drift(allowed: readonly string[], approved: readonly string[]) {
  const known = new Set(approved)
  const now = new Set(allowed)
  return {
    widened: allowed.filter((name) => !known.has(name)),
    gone: approved.filter((name) => !now.has(name)),
  }
}

describe('viewer access (dash#719)', () => {
  const allowed = queryNames().filter(
    (name) => authorize(name, viewer) === 'allowed',
  )

  it('lets a viewer run exactly the approved queries', () => {
    expect(drift(allowed, VIEWER_QUERIES)).toEqual({ widened: [], gone: [] })
  })

  it('fails on a query that was never approved', () => {
    expect(
      drift([...allowed, 'getSomethingNew'], VIEWER_QUERIES).widened,
    ).toEqual(['getSomethingNew'])
  })

  it('lets a visitor run the share link query only', () => {
    expect(
      queryNames().filter((name) => authorize(name, null) === 'allowed'),
    ).toEqual(['openSharedRun'])
  })
})
