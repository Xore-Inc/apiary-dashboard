// Who may run which query, enforced on the server for every call: no session
// may run nothing at all (Xore, 2026-12-01: anonymous callers get no data), a
// viewer only the reads, an admin everything (APIARY#3857: viewers are strictly read-only; canonical let them
// make a few writes, see docs/migration/server-functions.md). Pages only
// mirror it to hide what a role cannot do. The backend applies the same rule
// behind this one (backend-service trust.rs).
import type { SessionUser } from '#/data/types'

/** Queries a caller with no session may run (Xore, 2026-12-01): one. Opening
 * a share link (`openSharedRun`), which answers a visitor nothing without the
 * link's access code (checked by the backend, run_share_token.rs) and the redacted report of that one
 * run with it. Everything else asks to sign in: the navigation guard reads a
 * refused `getSessionUser` as "no one is signed in", and the pages before
 * sign-in render with built-in default preferences (data/resources.ts). The
 * tests prove the set holds exactly this one. */
export const PUBLIC_QUERIES: ReadonlySet<string> = new Set<string>([
  'openSharedRun',
])

/** The reads: what the backend answers on GET. A viewer may make these and
 * nothing else (APIARY#3857): viewers are strictly read-only, so every other
 * query, a new one included, is admin-only by default. `previewReport` and
 * `validateConfig` change nothing but are POSTs the backend refuses to a
 * viewer, so they are not reads here. */
export const isRead = (query: string): boolean =>
  /^(get|search|semanticSearch)/.test(query) || query === 'resolveHash'

/** Reads only an admin may make: watching a live detonation through its VNC
 * bridge (dash#305) is at least as sensitive as starting one. The rest follow
 * APIARY#3976 (Xore, 2026-11-27: viewers get analytics only): credentials and
 * bait, raw EML, run artifacts, problem reports and dead letters. The backend
 * refuses the same reads to a viewer (backend-service trust.rs
 * ADMIN_READ_ROUTES); cred-reuse, which rides inside
 * getNetworkCampaigns, is left out of that for a viewer. The administration
 * page's read and the service logs are admin-only like the page (#714). */
export const ADMIN_READS: ReadonlySet<string> = new Set([
  'getSettings',
  'getServiceLogs',
  'getSandboxLiveStatus',
  'getSandboxVncBridge',
  'getCredentialPairs',
  // Which unanswered ports are in demand (APIARY#4661).
  'getPortDemand',
  'getCredentials',
  // One canarytoken with its places and firings (APIARY#4474).
  'getCanarytoken',
  'getMail',
  'getArtifacts',
  'getArtifactFile',
  // A sandbox run's guest output, written files and downloads (APIARY#4182).
  'getRelatedRuns',
  // What the runs recorded about a DNS name (APIARY#4734), read like them.
  'getDnsHistory',
  // Which runs produced a file, and which files they left (APIARY#4663).
  'getDerivations',
  // What the pages of a captured document show (APIARY#4726).
  'getDocumentPages',
  'getRunRecords',
  // Two runs of one target (APIARY#4674): only operators start them.
  'getRunComparison',
  // A model's words on a captured request (APIARY#4399).
  'getRequestExplanation',
  // The sandbox run viewer's shell and Results menu (apiary-dashboard#612).
  'getRunViewer',
  'getRunViewerResults',
  'getRunViewerProcesses',
  'getRunViewerProcess',
  'getRunViewerProcessDetail',
  'getRunViewerProcessEvents',
  'getRunViewerBehaviour',
  'getRunViewerRow',
  'getRunViewerNetwork',
  'getRunViewerFiles',
  'getRunViewerDebug',
  'getRunViewerNavigation',
  'getRunViewerPages',
  'getRunViewerBehaviours',
  // The contents of a run's small bundle, as its download (apiary-dashboard#725).
  'getRunHandoff',
  'getRunNotes',
  'getRevDeckOutput',
  'getProblemReports',
  'getProblemReport',
  // Counts what an administrator is about to acknowledge.
  'getOpenAlertCount',
  // Who gets the alert mail, and the alert silences (APIARY#4477).
  'getAlertDelivery',
  // Maintenance windows name their owners and reasons (APIARY#4707).
  'getAlertWindows',
  'getAlertWindowPreview',
  'getDeadLetters',
  // The members of a captured archive (apiary-dashboard#673).
  // What was uploaded, counted against its receipts (APIARY#4698).
  'getUploadReceipts',
  'getMailAttachments',
  'getArchiveSelections',
  'getArchiveSelection',
  'getDeadLetter',
  // Failed sign-ins to our own dashboard: accounts and operators' addresses.
  'getAuthEvents',
  // Only an administrator starts runs and edits the profiles they use.
  'getAutomationProfiles',
])

/** Refused to anyone but an admin: every write, and the admin-only reads. */
export const isAdminOnly = (query: string): boolean =>
  !PUBLIC_QUERIES.has(query) && (ADMIN_READS.has(query) || !isRead(query))

export type Decision = 'allowed' | 'sign-in' | 'admin-only'

export function authorize(query: string, user: SessionUser | null): Decision {
  if (PUBLIC_QUERIES.has(query)) return 'allowed'
  if (!user) return 'sign-in'
  if (isAdminOnly(query) && !user.roles.includes('admin')) return 'admin-only'
  return 'allowed'
}
