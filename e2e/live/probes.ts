// The arguments the live authorization check sends to each admin-only server
// function as a viewer (authorization.ts). INERT calls change nothing even if a
// regression let them through and run first; MATERIAL calls would change data
// if one were ever accepted and run only after every INERT call was refused.
// probes.test.ts (CI) fails when an admin-only query in src/data/queries.ts has
// no entry in either table.

export const ZERO_HASH = '0'.repeat(64)
export const NONE = 'live-check-nonexistent'

/** A report draft as the wizard starts one; never saved (refused). */
export const PROBE_REPORT = {
  id: '',
  name: 'live authorization probe',
  template: 'executive',
  theme: 'dark',
  elements: [],
  scope: { window: '24h', ip: [], sensor: [], port: [], signature: [] },
  branding: {
    title: 'probe',
    author: '',
    headerLeft: '',
    headerRight: '',
    footerLeft: '',
    classification: 'TLP:AMBER',
  },
  schedule: null,
  appendixLimit: 120,
  created: '',
}

/** Arguments for every admin-only call that would change nothing even if a
 * regression let it through: empty lists, ids that do not exist, the
 * caller's own preferences unchanged. These run first. */
export const INERT: Record<string, (prefs: unknown) => unknown[]> = {
  acknowledgeAnomalies: () => [[]],
  // Not an action the backend knows: refused (400) before any marker is written.
  revDeckAction: () => [ZERO_HASH, 'embedded', { action: NONE }],
  setAnomalyDisposition: () => [[], 'open', 'live authorization probe'],
  setAlertsAcknowledged: () => [[], true],
  deleteReportDefinition: () => [NONE],
  generateReport: () => [NONE],
  deleteGeneratedReport: () => [NONE],
  generatePayloadReport: () => [ZERO_HASH],
  previewReport: () => [PROBE_REPORT],
  validateConfig: () => ['behavior', { defaultTimeWindow: '24h' }],
  rotateCredential: () => [NONE],
  linkCredentialToken: () => [NONE],
  setRunChild: () => [NONE, 'sandbox', 'cancel'],
  runAgain: () => [NONE],
  // APIARY#4674: no sample and no variants, so nothing can be checked or started.
  checkRunComparison: () => [
    { operationId: NONE, name: '', hash: ZERO_HASH, variants: [] },
  ],
  startRunComparison: () => [
    { operationId: NONE, name: '', hash: ZERO_HASH, variants: [] },
  ],
  cancelRunComparison: () => [NONE],
  getRunComparison: () => [NONE],
  // APIARY#4220: a token for a run that does not exist; nothing is opened.
  startLiveView: () => [NONE, 'windows-sandbox', 'view'],
  // APIARY#4338: a control action and a stream on a run that does not exist; a
  // profile that does not exist; nothing is changed.
  liveControl: () => [NONE, 'windows-sandbox', 'stop', 0],
  getLiveStream: () => [NONE, 'windows-sandbox', 'tcp-00000000000000'],
  getAutomationProfiles: () => [],
  saveAutomationProfile: () => [
    {
      id: 'profile_00000000000000000000000000000000',
      name: 'live authorization probe',
      description: '',
      actions: {
        clickDialogs: false,
        extraLabels: [],
        moveMouse: false,
        scroll: false,
        typeText: false,
        openDocuments: false,
        enableMacros: false,
        browseUrls: [],
      },
      timing: { startDelaySeconds: 0, intervalMinMs: 800, intervalMaxMs: 2500 },
      analyzersAfter: [],
      defaultsFor: [],
    },
  ],
  deleteAutomationProfile: () => ['profile_00000000000000000000000000000000'],
  abortGpuJob: () => [NONE],
  // APIARY#4146: a run that does not exist; the backend refuses before anything is queued, and a zip grant is only kept in memory.
  requestRunReportLlm: () => ['sandbox', NONE, 'summary'],
  setIpBlocked: () => ['192.0.2.1', false],
  setProblemStatus: () => [NONE, 'open'],
  savePreferences: (prefs) => [prefs],
  runServiceAction: () => [NONE, 'restart'],
  setAlertSending: () => [NONE],
  setMyAlertMail: () => [NONE],
  removeAlertRecipient: () => [NONE],
  addAlertSilence: () => [{ feed: NONE, hours: 0, reason: '' }],
  endAlertSilence: () => [NONE],
  // A window without a kind is refused before anything is written.
  createAlertWindow: () => [
    NONE,
    {
      kinds: [],
      sensors: [],
      critical_goes_out: true,
      starts: '',
      ends: '',
      timezone: 'UTC',
      reason: '',
    },
  ],
  cancelAlertWindow: () => [NONE],
  rollbackConfig: () => [NONE],
  queuePayloadAction: () => [ZERO_HASH, 'pdf'],
  getSandboxLiveStatus: () => [],
  getSandboxVncBridge: () => [],
  getCredentialPairs: () => [],
  getPortDemand: () => [],
  // Run options and share links (#4102): a read of the caller's presets, and
  // writes on records that do not exist.
  listRunPresets: () => [],
  deleteRunPreset: () => [NONE],
  // APIARY#4399: a run that does not exist; no tag is written.
  addRunTag: () => [NONE, 'live authorization probe'],
  removeRunTag: () => [NONE, NONE],
  // APIARY#4700: a run that does not exist.
  getRunHandoff: () => ['sandbox', NONE],
  // APIARY#4666: a run that does not exist; no note is written.
  getRunNotes: () => [NONE, 'linux-sandbox'],
  addRunNote: () => [
    NONE,
    'linux-sandbox',
    { anchor: { kind: 'time', at_ms: 0 }, revision: '', text: 'probe' },
  ],
  editRunNote: () => [NONE, 'linux-sandbox', NONE, 'probe', 1],
  removeRunNote: () => [NONE, 'linux-sandbox', NONE],
  // APIARY#4474, #4475: a token that does not exist; nothing is written and
  // the token service is not asked.
  getCanarytoken: () => [NONE],
  placeCanarytoken: () => [
    NONE,
    { category: 'other', label: 'live authorization probe', team: '' },
  ],
  unplaceCanarytoken: () => [NONE, NONE],
  retireCanarytoken: () => [NONE, 'live authorization probe'],
  // APIARY#4399: a run that does not exist; nothing is read or queued.
  getRequestExplanation: () => [NONE, 'windows-sandbox', NONE],
  requestExplanation: () => [NONE, 'windows-sandbox', NONE],
  createRunShare: () => [NONE, 1],
  revokeRunShare: () => [NONE, NONE],
  archiveRuns: () => [[NONE], true],
  // Admin-only reads since APIARY#3976 (dashboard #466).
  getCredentials: () => [],
  getCaptureCoverage: () => [7],
  // APIARY#4705: a filter that fits nothing, and subscriptions that do not exist.
  getRunSubscriptionPreview: () => [
    {
      scope: 'own',
      payload_sha256: ZERO_HASH,
      payload_kind: '',
      analyzer_id: '',
      outcome: '',
      tag: '',
    },
  ],
  getRunUpdates: () => [{}],
  saveRunSubscription: () => [
    {
      id: NONE,
      name: 'live authorization probe',
      filter: {
        scope: 'own',
        payload_sha256: ZERO_HASH,
        payload_kind: '',
        analyzer_id: '',
        outcome: '',
        tag: '',
      },
      paused: true,
    },
  ],
  deleteRunSubscription: () => [NONE],
  markRunUpdatesRead: () => [[NONE]],
  getMail: () => [NONE],
  getArtifacts: () => ['sandbox', NONE],
  getArtifactFile: () => ['sandbox', NONE, 'live-check.txt'],
  getRelatedRuns: () => [NONE, 1],
  getDnsHistory: () => ['live-check.example.org', 1],
  getDerivations: () => [ZERO_HASH, 'parents', ''],
  getDocumentPages: () => [ZERO_HASH],
  getRunRecords: () => [NONE, 'linux-sandbox'],
  getRunViewer: () => [NONE, 'linux-sandbox'],
  getRunViewerResults: () => [NONE, 'linux-sandbox'],
  getRunViewerProcesses: () => [NONE, 'linux-sandbox', '', false, 1],
  getRunViewerProcess: () => [NONE, 'linux-sandbox', 1],
  getRunViewerProcessDetail: () => [NONE, 'linux-sandbox', 1],
  getRunViewerProcessEvents: () => [
    NONE,
    'linux-sandbox',
    1,
    'files',
    null,
    null,
    '',
    'simple',
    1,
  ],
  getRunViewerBehaviour: () => [NONE, 'linux-sandbox', 1, 'cmd', 1],
  getRunViewerRow: () => [NONE, 'linux-sandbox', 'threats', 0, 1, 1, false],
  getRunViewerNetwork: () => [NONE, 'linux-sandbox', 'dns', '', false, 1],
  getRunViewerFiles: () => [NONE, 'linux-sandbox', '', false, 1],
  getRunViewerDebug: () => [NONE, 'linux-sandbox', '', false, 1],
  getRunViewerPages: () => [NONE, 'linux-sandbox', '', false, 1],
  getRunViewerNavigation: () => [NONE, 'linux-sandbox', 'tree'],
  getRunViewerBehaviours: () => [NONE, 'linux-sandbox', '', false, 1],
  getProblemReports: () => [],
  getProblemReport: () => [NONE],
  getOpenAlertCount: () => [{ since: 'all' }],
  getAlertDelivery: () => [],
  getAlertWindows: () => [],
  getAlertWindowPreview: () => [
    { kinds: [NONE], sensors: [], critical_goes_out: true },
  ],
  getDeadLetter: () => [NONE],
  getAuthEvents: () => [],
  getDeadLetters: () => [''],
  // apiary-dashboard#673: no such selection, and a hash of no file.
  getUploadReceipts: () => [],
  getMailAttachments: () => [],
  getArchiveSelections: () => [],
  getArchiveSelection: () => [NONE, ''],
  createArchiveSelection: () => [ZERO_HASH],
  approveArchiveSelection: () => [NONE, { revision: NONE, members: [] }],
  declineArchiveSelection: () => [NONE],
  // apiary-dashboard#714: the administration page's read, and the log of a
  // service that does not exist.
  getSettings: () => [],
  getServiceLogs: () => [NONE],
  // The RevDeck output of an analysed sample (dash #483): a file of a sample
  // that does not exist, read as the admin-only artifact reads are.
  getRevDeckOutput: () => [ZERO_HASH, 'live-check.txt', NONE],
}
/** Calls that would change something if let through: sent only once every
 * inert call above was refused, with arguments as harmless as each allows. */
export const MATERIAL: Record<string, () => unknown[]> = {
  acknowledgeAllAnomalies: () => [],
  // Counted before any alert existed: it can match none.
  acknowledgeAllAlerts: () => [{ since: 'all' }, '2000-01-01T00:00:00Z'],
  // Refused before anything is read: no such revision exists.
  changeAlertReview: () => [
    NONE,
    { action: 'claim', revision: -1, request: 'live-probe' },
  ],
  saveReportDefinition: () => [PROBE_REPORT],
  generateReportFrom: () => [PROBE_REPORT, false],
  createCanarytoken: () => [
    { type: 'ms_word', memo: 'live authorization probe' },
  ],
  provisionCredential: () => [
    {
      path: '/live-check',
      target: NONE,
      username: 'live-check',
      password: 'live-check',
      memo: 'live authorization probe',
      template: 'env',
    },
  ],
  startAnalysisRun: () => [{ hash: ZERO_HASH, analyzers: [] }],
  purgeDeadLetters: () => [`id:${NONE}`],
  submitProblemReport: () => [
    {
      page: '/alerts',
      expected: 'live authorization probe',
      actual: 'probe',
      actionTrail: [],
      consoleErrors: [],
      networkFailures: [],
      apiCalls: [],
      userAgent: 'live-check',
    },
  ],
  saveConfigSection: () => ['live-check', {}],
  saveRunPreset: () => [
    {
      name: 'live authorization probe',
      routeOptions: {},
      privacy: { visibility: 'only_me', autoDeleteDays: 0 },
    },
  ],
  setRunPresetPrefs: () => [{ autosave: false, selectedPreset: null }],
}
