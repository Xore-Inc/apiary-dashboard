// Every write the dashboard makes, as a mutation (#309, lib/mutation.ts):
// the server function, the resources it changes (invalidated when it lands,
// so no page keeps a stale answer), and for the writes safe to show before
// the server confirms them, the optimistic change (rolled back on refusal).
// The server functions are the same as before: CSRF, actor assertions and
// the sign-in flow are unchanged.
import { ACKNOWLEDGE_KEY } from '#/lib/alertIntent'
import type { Acknowledgement } from '#/lib/alertIntent'
import type { DataMutation } from '#/lib/mutation'
import {
  abortGpuJob,
  requestExplanation,
  saveRunSubscription,
  deleteRunSubscription,
  markRunUpdatesRead,
  addRunTag,
  removeRunTag,
  addRunNote,
  editRunNote,
  removeRunNote,
  requestRunReportLlm,
  acknowledgeAllAlerts,
  changeAlertReview,
  acknowledgeAllAnomalies,
  acknowledgeAnomalies,
  createCanarytoken,
  placeCanarytoken,
  retireCanarytoken,
  unplaceCanarytoken,
  deleteGeneratedReport,
  deleteReportDefinition,
  generatePayloadReport,
  generateReport,
  generateReportFrom,
  linkCredentialToken,
  provisionCredential,
  purgeDeadLetters,
  queuePayloadAction,
  revDeckAction,
  addAlertSilence,
  endAlertSilence,
  createAlertWindow,
  cancelAlertWindow,
  setAlertSending,
  setMyAlertMail,
  removeAlertRecipient,
  rollbackConfig,
  rotateCredential,
  runServiceAction,
  saveConfigSection,
  savePreferences,
  setAlertsAcknowledged,
  setAnomalyDisposition,
  setIpBlocked,
  setProblemStatus,
  setRunChild,
  createRunShare,
  startLiveView,
  liveControl,
  saveAutomationProfile,
  deleteAutomationProfile,
  deleteRunPreset,
  revokeRunShare,
  archiveRuns,
  saveRunPreset,
  setRunPresetPrefs,
  createArchiveSelection,
  approveArchiveSelection,
  declineArchiveSelection,
  startAnalysisRun,
  startRunComparison,
  cancelRunComparison,
  runAgain,
  submitProblemReport,
} from './queries'
import {
  alertDetailQuery,
  alertDeliveryQuery,
  alertWindowsQuery,
  alertsQuery,
  analysisPathsQuery,
  archiveSelectionQuery,
  archiveSelectionsQuery,
  analysisRunsQuery,
  workbenchRunQuery,
  payloadAnalysisSummaryQuery,
  payloadAnalysisHistoryQuery,
  gpuQueuePageQuery,
  recentWorkbenchRunsQuery,
  payloadRunsQuery,
  runReportLlmQuery,
  requestExplanationQuery,
  runComparisonQuery,
  runPresetsQuery,
  runSubscriptionsQuery,
  runUpdatesQuery,
  runTagsQuery,
  runNotesQuery,
  automationProfilesQuery,
  anomalyQuery,
  canarytokenQuery,
  canarytokensQuery,
  capeRunQuery,
  credentialsQuery,
  deadLetterQuery,
  deadLettersQuery,
  ghidraAnalysisQuery,
  githubAnalysisQuery,
  ipProfileQuery,
  mlAnomaliesQuery,
  shellSummaryQuery,
  payloadAnalysisQuery,
  preferencesQuery,
  problemReportQuery,
  problemReportsQuery,
  reportHistoryQuery,
  reportsQuery,
  revDeckRunQuery,
  sandboxRunQuery,
  settingsQuery,
  shellConfigQuery,
  sourceHealthQuery,
  sourcesPageQuery,
} from './resources'
import type { Preferences } from './types'

type Args<TFn extends (...args: never[]) => unknown> = Parameters<TFn>
type Result<TFn extends (...args: never[]) => Promise<unknown>> = Awaited<
  ReturnType<TFn>
>

/** A write whose arguments are the server function's, as a tuple. */
const plain = <TFn extends (...args: never[]) => Promise<unknown>>(
  fn: TFn,
  invalidates: DataMutation<Args<TFn>, Result<TFn>>['invalidates'],
): DataMutation<Args<TFn>, Result<TFn>> => ({
  write: (args) => fn(...args) as Promise<Result<TFn>>,
  invalidates,
})

// ---- preferences: optimistic, the whole app renders with them ----------------

export const savePreferencesWrite = (): DataMutation<Preferences, void> => ({
  write: (next) => savePreferences(next),
  invalidates: [preferencesQuery.key],
  optimistic: (queryClient, next) =>
    queryClient.setQueryData(preferencesQuery().queryKey, next),
})

// ---- alerts: acknowledging shows while it is pending -------------------------

const ALERT_READS = [
  alertsQuery.key,
  alertDetailQuery.key,
  shellSummaryQuery.key,
]

/** The cache keeps only what the backend answered; a pending write is laid
 * over it where alerts are drawn (lib/alertIntent.ts). A refused one then
 * takes nothing else back with it (#660). The bell's count is the backend's. */
export const acknowledgeAlertsWrite = (): DataMutation<
  Acknowledgement,
  number
> => ({
  mutationKey: ACKNOWLEDGE_KEY,
  write: ({ keys, acknowledged }) => setAlertsAcknowledged(keys, acknowledged),
  invalidates: ALERT_READS,
})

/** Not optimistic: which alerts of which window changed is the backend's
 * answer (#429), and the lists are read again when it has it. */
export const changeAlertReviewWrite = () =>
  plain(changeAlertReview, ALERT_READS)

export const acknowledgeAllAlertsWrite = () =>
  plain(acknowledgeAllAlerts, ALERT_READS)

// ---- the rest: invalidated when the server confirms ---------------------------

const ANOMALY_READS = [mlAnomaliesQuery.key, anomalyQuery.key]
export const acknowledgeAnomaliesWrite = () =>
  plain(acknowledgeAnomalies, ANOMALY_READS)
export const acknowledgeAllAnomaliesWrite = () =>
  plain(acknowledgeAllAnomalies, ANOMALY_READS)
export const setAnomalyDispositionWrite = () =>
  plain(setAnomalyDisposition, ANOMALY_READS)

export const setIpBlockedWrite = () =>
  plain(setIpBlocked, ([ip]) => [
    ipProfileQuery(ip).queryKey,
    sourcesPageQuery.key,
  ])

export const purgeDeadLettersWrite = () =>
  plain(purgeDeadLetters, [
    deadLettersQuery.key,
    deadLetterQuery.key,
    sourceHealthQuery.key,
  ])

const REPORT_READS = [reportsQuery.key, reportHistoryQuery.key]
export const deleteGeneratedReportWrite = () =>
  plain(deleteGeneratedReport, REPORT_READS)
export const deleteReportDefinitionWrite = () =>
  plain(deleteReportDefinition, REPORT_READS)
export const generateReportWrite = () => plain(generateReport, REPORT_READS)
export const generatePayloadReportWrite = () =>
  plain(generatePayloadReport, REPORT_READS)
export const generateReportFromWrite = () =>
  plain(generateReportFrom, REPORT_READS)

const BAIT_READS = [credentialsQuery.key, canarytokensQuery.key]
export const createCanarytokenWrite = () => plain(createCanarytoken, BAIT_READS)
const TOKEN_READS = [canarytokenQuery.key, canarytokensQuery.key]
export const placeCanarytokenWrite = () => plain(placeCanarytoken, TOKEN_READS)
export const unplaceCanarytokenWrite = () =>
  plain(unplaceCanarytoken, TOKEN_READS)
export const retireCanarytokenWrite = () =>
  plain(retireCanarytoken, TOKEN_READS)
export const provisionCredentialWrite = () =>
  plain(provisionCredential, BAIT_READS)
export const rotateCredentialWrite = () => plain(rotateCredential, BAIT_READS)
export const linkCredentialTokenWrite = () =>
  plain(linkCredentialToken, BAIT_READS)

export const setProblemStatusWrite = () =>
  plain(setProblemStatus, [problemReportsQuery.key, problemReportQuery.key])
export const submitProblemReportWrite = () => ({
  ...plain(submitProblemReport, [problemReportsQuery.key]),
  reloadRoutes: false,
})

/** A queued analysis changes what the payload's pages and the workbench show. */
/** Every read that lists runs: a queued, retried, aborted or shared run
 * shows in each of them. */
const RUN_LISTS = [
  analysisPathsQuery.key,
  workbenchRunQuery.key,
  payloadAnalysisSummaryQuery.key,
  payloadAnalysisHistoryQuery.key,
  analysisRunsQuery.key,
  recentWorkbenchRunsQuery.key,
  gpuQueuePageQuery.key,
]
const analysisReads = (hash?: string) =>
  hash
    ? [
        payloadAnalysisQuery(hash).queryKey,
        ghidraAnalysisQuery(hash).queryKey,
        sandboxRunQuery(hash).queryKey,
        capeRunQuery(hash).queryKey,
        revDeckRunQuery(hash).queryKey,
        githubAnalysisQuery(hash).queryKey,
        ...RUN_LISTS,
      ]
    : RUN_LISTS
export const queuePayloadActionWrite = () =>
  plain(queuePayloadAction, ([hash]) => analysisReads(hash))
/** APIARY#4338 part C: the worker picks the action up within a minute; the run is read again. */
export const revDeckActionWrite = () =>
  plain(revDeckAction, ([sha]) => [
    revDeckRunQuery(sha).queryKey,
    ghidraAnalysisQuery(sha).queryKey,
  ])
/** apiary-dashboard#673. */
export const createArchiveSelectionWrite = () => ({
  ...plain(createArchiveSelection, [archiveSelectionsQuery.key]),
  reloadRoutes: false,
})
export const approveArchiveSelectionWrite = () =>
  plain(approveArchiveSelection, [
    archiveSelectionsQuery.key,
    archiveSelectionQuery.key,
    ...RUN_LISTS,
  ])
export const declineArchiveSelectionWrite = () =>
  plain(declineArchiveSelection, [
    archiveSelectionsQuery.key,
    archiveSelectionQuery.key,
  ])
export const startAnalysisRunWrite = () =>
  plain(startAnalysisRun, ([run]) => analysisReads(run.hash))
/** APIARY#4674: both runs join the lists. */
export const startRunComparisonWrite = () =>
  plain(startRunComparison, ([config]) => analysisReads(config.hash))
export const cancelRunComparisonWrite = () =>
  plain(cancelRunComparison, [...RUN_LISTS, runComparisonQuery.key])
/** apiary-dashboard#683: the new run joins the lists and its payload's runs. */
export const runAgainWrite = () =>
  plain(runAgain, [...RUN_LISTS, payloadRunsQuery.key])
export const abortGpuJobWrite = () => plain(abortGpuJob, RUN_LISTS)
/** APIARY#4146: a queued summary or Sigma job shows on the report and in the GPU queue. */
export const requestRunReportLlmWrite = () => ({
  ...plain(requestRunReportLlm, ([kind, id]) => [
    runReportLlmQuery(kind, id).queryKey,
    ...RUN_LISTS,
  ]),
  reloadRoutes: false,
})
export const setRunChildWrite = () =>
  plain(setRunChild, [...RUN_LISTS, runComparisonQuery.key])
export const saveRunPresetWrite = () =>
  plain(saveRunPreset, [runPresetsQuery.key])
export const createRunShareWrite = () => plain(createRunShare, RUN_LISTS)
export const revokeRunShareWrite = () => plain(revokeRunShare, RUN_LISTS)
/** apiary-dashboard#607: archive or restore runs; the run lists and the payload run views re-read. */
export const archiveRunsWrite = () =>
  plain(archiveRuns, [...RUN_LISTS, payloadRunsQuery.key])
/** APIARY#4220: a live view token changes nothing a page reads. */
export const startLiveViewWrite = () => plain(startLiveView, [])
export const liveControlWrite = () => plain(liveControl, [])
/** APIARY#4705 */
const FOLLOWED = [runSubscriptionsQuery.key, runUpdatesQuery.key]
export const saveRunSubscriptionWrite = () =>
  plain(saveRunSubscription, FOLLOWED)
export const deleteRunSubscriptionWrite = () =>
  plain(deleteRunSubscription, FOLLOWED)
export const markRunUpdatesReadWrite = () => plain(markRunUpdatesRead, FOLLOWED)
/** APIARY#4399 */
export const addRunTagWrite = () => plain(addRunTag, [runTagsQuery.key])
export const removeRunTagWrite = () => plain(removeRunTag, [runTagsQuery.key])
export const addRunNoteWrite = () => plain(addRunNote, [runNotesQuery.key])
export const editRunNoteWrite = () => plain(editRunNote, [runNotesQuery.key])
export const removeRunNoteWrite = () =>
  plain(removeRunNote, [runNotesQuery.key])
/** APIARY#4399 */
export const requestExplanationWrite = () => ({
  ...plain(requestExplanation, [requestExplanationQuery.key]),
  reloadRoutes: false,
})
export const saveAutomationProfileWrite = () =>
  plain(saveAutomationProfile, [automationProfilesQuery.key])
export const deleteAutomationProfileWrite = () =>
  plain(deleteAutomationProfile, [automationProfilesQuery.key])
export const deleteRunPresetWrite = () =>
  plain(deleteRunPreset, [runPresetsQuery.key])
export const setRunPresetPrefsWrite = () =>
  plain(setRunPresetPrefs, [runPresetsQuery.key])

const CONFIG_READS = [settingsQuery.key, shellConfigQuery.key]
export const saveConfigSectionWrite = () =>
  plain(saveConfigSection, CONFIG_READS)
export const setAlertSendingWrite = () =>
  plain(setAlertSending, [alertDeliveryQuery.key])
export const setMyAlertMailWrite = () =>
  plain(setMyAlertMail, [alertDeliveryQuery.key])
export const removeAlertRecipientWrite = () =>
  plain(removeAlertRecipient, [alertDeliveryQuery.key])
export const addAlertSilenceWrite = () =>
  plain(addAlertSilence, [alertDeliveryQuery.key])
export const endAlertSilenceWrite = () =>
  plain(endAlertSilence, [alertDeliveryQuery.key])
/** A cancelled window lets its alerts go, which the alert list shows. */
const ALERT_WINDOW_READS = [alertWindowsQuery.key, alertsQuery.key]
export const createAlertWindowWrite = () =>
  plain(createAlertWindow, ALERT_WINDOW_READS)
export const cancelAlertWindowWrite = () =>
  plain(cancelAlertWindow, ALERT_WINDOW_READS)
export const rollbackConfigWrite = () => plain(rollbackConfig, CONFIG_READS)
export const runServiceActionWrite = () =>
  plain(runServiceAction, [settingsQuery.key])
