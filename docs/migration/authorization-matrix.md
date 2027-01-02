# Authorization matrix

Effective access for every generated HTTP route and every server query. “Viewer” is the canonical user role, and strictly read-only (APIARY#3857): every state-changing query is admin-only. A page redirect is navigation behavior; a direct handler or server query returns an HTTP refusal.

## HTTP routes (224)

| Route | Anonymous | Viewer | Admin | Enforcement owner |
|---|---|---|---|---|
| `/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/healthz` | allow (sign-in flow or health probe, no data) | allow | allow | public route handler |
| `/metrics` | token | token | token | `x-service-token`; roles do not grant access |
| `/readyz` | allow (sign-in flow or health probe, no data) | allow | allow | public route handler |
| `/admin` | 307 sign-in | redirect `/` | allow | `_layout` then route `beforeLoad` |
| `/attackers` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/automation-profiles` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/commands` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/detections` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/history` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/iocs` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ips` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/kill-chain` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/search` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/settings` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/source-health` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/topology` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/watchlist` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/api/live` | 401 | allow | allow | route handler session check |
| `/auth/callback` | allow (sign-in flow or health probe, no data) | allow | allow | public route handler |
| `/auth/login` | allow (sign-in flow or health probe, no data) | allow | allow | public route handler |
| `/auth/logout` | same-origin | same-origin | same-origin | `Origin`/`Referer`; cross-origin 403 |
| `/export/portbridge-manual-blackhole.txt` | 401 (or signed pull) | allow | allow | `x-export-assertion` signed by the VPS's `vps-export` identity (APIARY#4432); the retired `x-export-token` = `EXPORT_TOKEN` only under `EXPORT_IDENTITY_MODE=observe`; else session with `getBlockedIps` access |
| `/shared/$token` | code prompt only; the redacted report of that one run with the link's valid access code | allow (signed link) | allow (signed link) | HMAC token signed and checked by the backend (run_share_token.rs), the share record, and the access code checked, counted and logged by the backend (run_share_access.rs); five wrong codes lock the link, the BFF limits attempts per address |
| `/agent-campaigns/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/alerts/$key` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/analysis/new` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/auth-events/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/canarytokens/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/cape/$sha` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/credentials/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/dead-letters/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/event/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ghidra/$sha` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/github-analysis/$sha` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/investigate/cluster` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/investigate/lookup` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/problem-reports/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/recordings/$shasum` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/generate` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/history` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/library` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/templates` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/revdeck/$sha` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sandbox/$job` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sandbox/vnc` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/tty-replay/$shasum` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/api/chart/$name` | 401 | allow | allow | route handler session check |
| `/api/export/$name` | 401 | allow | allow | route handler session check |
| `/api/live-view/authorize` | 404 | 404 | 404 | in-process only: `server.ts` calls it with the per-process `LIVE_RELAY_INTERNAL` header before a live view upgrade, and it then refuses no session 401 and a viewer 403 |
| `/api/topology/flow` | 401 | allow | allow | route handler session check |
| `/api/upload/$kind` | 401 | 403 | allow | route handler session and role checks |
| `/agent-campaigns/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/alerts/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/auth-events/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/canarytokens/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/cape/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/clusters/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/credentials/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/dead-letters/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/github-analysis/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/problem-reports/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/recordings/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/revdeck/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/agent-campaigns/$id/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/agent-campaigns/$id/evidence` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/agent-campaigns/$id/rules` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/alerts/$key/evidence` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/alerts/$key/members` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/analysis/archive/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/analysis/compare/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn/networks` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn/sources` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr/credentials` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr/sources` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr/why` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/canarytokens/triggers/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/clusters/$kind/$value` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/connection` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/detections` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/iocs` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/raw` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/session` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/source` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id/indicators` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id/members` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id/why` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/investigate/cidr/$cidr` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/investigate/ip/$ip` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/live/$runId/$analyzerId` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/$id/behaviors` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/$id/evidence` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/$id/fields` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/$id/raw` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/$id/event` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/$id/fields` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/$id/scores` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/$id/triage` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr/campaign` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr/sources` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-analysis/$hash/history` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-analysis/$hash/indicators` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-workbench/results/$tab` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-workbench/results/all` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-workbench/results/performance` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-workbench/results/queue` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/cape` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/delivered-by` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/fields` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/ghidra` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/github` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/indicators` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/origins` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/revdeck` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/runs` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/sandbox` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/sessions` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/static` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/recordings/$shasum/attacker` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/recordings/$shasum/sessions` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/cape/$sha` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/definitions/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/generated/$id` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/sandbox/$job` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor/exposure` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor/health` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor/leaderboards` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor/sources` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/attck` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/commands` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/credentials` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/detections` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/downloads` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/mail` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/raw` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/recording` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/alerts` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/behavior` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/commands` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/credentials` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/identity` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/network` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/payloads` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/sessions` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/api/canarytoken/$id/download` | 401 | 403 | allow | route handler session and role checks |
| `/api/document-page/$hash/$page` | 401 | 403 | allow | route handler session and role checks |
| `/api/live-feed/$runId/$analyzerId` | 401 | allow | allow | route handler session check |
| `/api/payload/$hash/download` | 401 | 403 | allow | route handler session and role checks |
| `/api/raw-report/$kind/$sha` | 401 | allow | allow | route handler session check |
| `/api/recording/$shasum/$format` | 401 | allow | allow | route handler session check |
| `/api/report/$id/pdf` | 401 | allow | allow | route handler session check |
| `/api/run-handoff/$kind/$id` | 401 | 403 | allow | route handler session and role checks |
| `/api/run-recording/$runId/$analyzerId` | 401 | 403 | allow | route handler session and role checks |
| `/api/run-zip/$kind/$id` | 401 | 403 | allow | route handler session and role checks |
| `/agent-campaigns/$id/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/alerts/$key/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/asn/$asn/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/campaigns/$cidr/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/events/$id/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/identities/$id/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/llm-analysis/$id/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ml-anomalies/$id/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/networks/$cidr/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-analysis/$hash/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payload-workbench/results/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/payloads/$hash/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/recordings/$shasum/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sensors/$sensor/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sessions/$id/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/sources/$ip/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/analysis/web/$runId/$page` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/clusters/$kind/$value/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/clusters/$kind/$value/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/clusters/$kind/$value/members` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/clusters/$kind/$value/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/breakdown` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/events` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/payloads` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/sessions` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/sources` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/timeline` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/api/artifact/$kind/$key/$filename` | 401 | 403 | allow | route handler session and role checks |
| `/api/run-artifact/$runId/$analyzerId/$kind` | 401 | 403 | allow | route handler session and role checks |
| `/api/run-export/$kind/$id/$name` | 401 | allow | allow | route handler session check |
| `/clusters/$kind/$value/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/ioc/$kind/$value/` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/cape/$sha/area/$area` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/cape/$sha/process/$pid` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/sandbox/$job/area/$area` | 307 sign-in | allow | allow | `_layout` navigation guard |
| `/reports/sandbox/$job/process/$pid` | 307 sign-in | allow | allow | `_layout` navigation guard |

The two canonical catch-all BFF routes are intentionally absent: browser-selected upstream paths were removed. `src/data/api.ts` owns fixed server-side backend calls and sends the service token. Static assets are served by `server.ts` and contain no protected data.

## Server queries (227)

Every TanStack server function call first passes the gate in `src/start.ts` (`src/server/serverFnGate.ts`), before its body is decoded: the same-origin rule, then the session (without one only the public queries are reached). State-changing calls also require `x-csrf-token`; the role decision below is then enforced by `liveQuery` in `src/data/api.ts` before the backend is called. `e2e/live/authorization.ts` proves this table on the running dashboard.

| Query | Anonymous | Viewer | Admin |
|---|---|---|---|
| `abortGpuJob` | 401 | 403 | allow |
| `acknowledgeAllAlerts` | 401 | 403 | allow |
| `acknowledgeAllAnomalies` | 401 | 403 | allow |
| `acknowledgeAnomalies` | 401 | 403 | allow |
| `addAlertSilence` | 401 | 403 | allow |
| `addRunNote` | 401 | 403 | allow |
| `addRunTag` | 401 | 403 | allow |
| `approveArchiveSelection` | 401 | 403 | allow |
| `archiveRuns` | 401 | 403 | allow |
| `cancelAlertWindow` | 401 | 403 | allow |
| `cancelRunComparison` | 401 | 403 | allow |
| `changeAlertReview` | 401 | 403 | allow |
| `checkRunComparison` | 401 | 403 | allow |
| `createAlertWindow` | 401 | 403 | allow |
| `createArchiveSelection` | 401 | 403 | allow |
| `createCanarytoken` | 401 | 403 | allow |
| `createRunShare` | 401 | 403 | allow |
| `declineArchiveSelection` | 401 | 403 | allow |
| `deleteAutomationProfile` | 401 | 403 | allow |
| `deleteGeneratedReport` | 401 | 403 | allow |
| `deleteReportDefinition` | 401 | 403 | allow |
| `deleteRunPreset` | 401 | 403 | allow |
| `deleteRunSubscription` | 401 | 403 | allow |
| `editRunNote` | 401 | 403 | allow |
| `endAlertSilence` | 401 | 403 | allow |
| `generatePayloadReport` | 401 | 403 | allow |
| `generateReport` | 401 | 403 | allow |
| `generateReportFrom` | 401 | 403 | allow |
| `getAgentCampaign` | 401 | allow | allow |
| `getAgentCampaigns` | 401 | allow | allow |
| `getAlertDelivery` | 401 | 403 | allow |
| `getAlertDetail` | 401 | allow | allow |
| `getAlertWindowPreview` | 401 | 403 | allow |
| `getAlertWindows` | 401 | 403 | allow |
| `getAlerts` | 401 | allow | allow |
| `getAnalysisPaths` | 401 | allow | allow |
| `getAnalysisPerformance` | 401 | allow | allow |
| `getAnalysisRuns` | 401 | allow | allow |
| `getAnalyzerCatalog` | 401 | allow | allow |
| `getAnomaly` | 401 | allow | allow |
| `getArchiveSelection` | 401 | 403 | allow |
| `getArchiveSelections` | 401 | 403 | allow |
| `getArtifactFile` | 401 | 403 | allow |
| `getArtifacts` | 401 | 403 | allow |
| `getAsn` | 401 | allow | allow |
| `getAttackTechniques` | 401 | allow | allow |
| `getAttackersPage` | 401 | allow | allow |
| `getAuthEvents` | 401 | 403 | allow |
| `getAutomationProfiles` | 401 | 403 | allow |
| `getBlockedIps` | 401 | allow | allow |
| `getCampaign` | 401 | allow | allow |
| `getCanarytoken` | 401 | 403 | allow |
| `getCanarytokens` | 401 | allow | allow |
| `getCapeRaw` | 401 | allow | allow |
| `getCapeRun` | 401 | allow | allow |
| `getCapeRuns` | 401 | allow | allow |
| `getCaptureCoverage` | 401 | allow | allow |
| `getCluster` | 401 | allow | allow |
| `getCommands` | 401 | allow | allow |
| `getCredentialPairs` | 401 | 403 | allow |
| `getCredentials` | 401 | 403 | allow |
| `getDeadLetter` | 401 | 403 | allow |
| `getDeadLetters` | 401 | 403 | allow |
| `getDerivations` | 401 | 403 | allow |
| `getDetections` | 401 | allow | allow |
| `getDnsHistory` | 401 | 403 | allow |
| `getDocumentPages` | 401 | 403 | allow |
| `getDomainIntel` | 401 | allow | allow |
| `getEntityTimeline` | 401 | allow | allow |
| `getEventDetail` | 401 | allow | allow |
| `getEvents` | 401 | allow | allow |
| `getExploits` | 401 | allow | allow |
| `getFacets` | 401 | allow | allow |
| `getFeeds` | 401 | allow | allow |
| `getFilterValues` | 401 | allow | allow |
| `getGhidraAnalysis` | 401 | allow | allow |
| `getGithubAnalyses` | 401 | allow | allow |
| `getGithubAnalysis` | 401 | allow | allow |
| `getGpuQueuePage` | 401 | allow | allow |
| `getIdentity` | 401 | allow | allow |
| `getIdentityFusion` | 401 | allow | allow |
| `getIdentityIndicators` | 401 | allow | allow |
| `getIndicatorContext` | 401 | allow | allow |
| `getInfraClusters` | 401 | allow | allow |
| `getIoc` | 401 | allow | allow |
| `getIocCatalog` | 401 | allow | allow |
| `getIocMembers` | 401 | allow | allow |
| `getIpProfile` | 401 | allow | allow |
| `getKillChain` | 401 | allow | allow |
| `getLiveStream` | 401 | allow | allow |
| `getLlmAnalyses` | 401 | allow | allow |
| `getLlmAnalysis` | 401 | allow | allow |
| `getMail` | 401 | 403 | allow |
| `getMailAttachments` | 401 | 403 | allow |
| `getMlAnomalies` | 401 | allow | allow |
| `getNetwork` | 401 | allow | allow |
| `getNetworkCampaigns` | 401 | allow | allow |
| `getOpenAlertCount` | 401 | 403 | allow |
| `getOverviewPage` | 401 | allow | allow |
| `getOverviewViews` | 401 | allow | allow |
| `getPayloadAnalysis` | 401 | allow | allow |
| `getPayloadAnalysisHistory` | 401 | allow | allow |
| `getPayloadAnalysisIndicators` | 401 | allow | allow |
| `getPayloadAnalysisSummary` | 401 | allow | allow |
| `getPayloadDelivery` | 401 | allow | allow |
| `getPayloadRuns` | 401 | allow | allow |
| `getPayloadStatic` | 401 | allow | allow |
| `getPayloads` | 401 | allow | allow |
| `getPayloadsPage` | 401 | allow | allow |
| `getPortDemand` | 401 | 403 | allow |
| `getPreferences` | 401 | allow | allow |
| `getProblemReport` | 401 | 403 | allow |
| `getProblemReports` | 401 | 403 | allow |
| `getRecentWorkbenchRuns` | 401 | allow | allow |
| `getRecordFields` | 401 | allow | allow |
| `getRecordings` | 401 | allow | allow |
| `getRelated` | 401 | allow | allow |
| `getRelatedRuns` | 401 | 403 | allow |
| `getReplayDetail` | 401 | allow | allow |
| `getReportHistory` | 401 | allow | allow |
| `getReports` | 401 | allow | allow |
| `getReputation` | 401 | allow | allow |
| `getRequestExplanation` | 401 | 403 | allow |
| `getRevDeckOutput` | 401 | 403 | allow |
| `getRevDeckRun` | 401 | allow | allow |
| `getRevDeckRuns` | 401 | allow | allow |
| `getRunComparison` | 401 | 403 | allow |
| `getRunFamilyHints` | 401 | allow | allow |
| `getRunHandoff` | 401 | 403 | allow |
| `getRunNotes` | 401 | 403 | allow |
| `getRunPlacement` | 401 | allow | allow |
| `getRunRecords` | 401 | 403 | allow |
| `getRunReportLlm` | 401 | allow | allow |
| `getRunShareAccess` | 401 | allow | allow |
| `getRunSubscriptionPreview` | 401 | allow | allow |
| `getRunSubscriptions` | 401 | allow | allow |
| `getRunTags` | 401 | allow | allow |
| `getRunTargets` | 401 | allow | allow |
| `getRunUpdates` | 401 | allow | allow |
| `getRunViewer` | 401 | 403 | allow |
| `getRunViewerBehaviour` | 401 | 403 | allow |
| `getRunViewerBehaviours` | 401 | 403 | allow |
| `getRunViewerDebug` | 401 | 403 | allow |
| `getRunViewerFiles` | 401 | 403 | allow |
| `getRunViewerNavigation` | 401 | 403 | allow |
| `getRunViewerNetwork` | 401 | 403 | allow |
| `getRunViewerPages` | 401 | 403 | allow |
| `getRunViewerProcess` | 401 | 403 | allow |
| `getRunViewerProcessDetail` | 401 | 403 | allow |
| `getRunViewerProcessEvents` | 401 | 403 | allow |
| `getRunViewerProcesses` | 401 | 403 | allow |
| `getRunViewerResults` | 401 | 403 | allow |
| `getRunViewerRow` | 401 | 403 | allow |
| `getSandboxLiveStatus` | 401 | 403 | allow |
| `getSandboxRun` | 401 | allow | allow |
| `getSandboxVncBridge` | 401 | 403 | allow |
| `getSensorCatalog` | 401 | allow | allow |
| `getSensorDetail` | 401 | allow | allow |
| `getSensorEvents` | 401 | allow | allow |
| `getServiceLogs` | 401 | 403 | allow |
| `getSessionDetail` | 401 | allow | allow |
| `getSessionEvents` | 401 | allow | allow |
| `getSessionSummary` | 401 | allow | allow |
| `getSessionTransfers` | 401 | allow | allow |
| `getSessionUser` | 401 | allow | allow |
| `getSettings` | 401 | 403 | allow |
| `getShellConfig` | 401 | allow | allow |
| `getShellSummary` | 401 | allow | allow |
| `getSourceEvents` | 401 | allow | allow |
| `getSourceHealth` | 401 | allow | allow |
| `getSourceIdentity` | 401 | allow | allow |
| `getSourceNetwork` | 401 | allow | allow |
| `getSourceSessions` | 401 | allow | allow |
| `getSourcesGeography` | 401 | allow | allow |
| `getSourcesPage` | 401 | allow | allow |
| `getTimelinePage` | 401 | allow | allow |
| `getTopology` | 401 | allow | allow |
| `getTrail` | 401 | allow | allow |
| `getUploadReceipts` | 401 | 403 | allow |
| `getWorkbenchRecipes` | 401 | allow | allow |
| `getWorkbenchRun` | 401 | allow | allow |
| `linkCredentialToken` | 401 | 403 | allow |
| `listRunPresets` | 401 | 403 | allow |
| `liveControl` | 401 | 403 | allow |
| `markRunUpdatesRead` | 401 | 403 | allow |
| `openSharedRun` | allow with the link's access code | allow | allow |
| `placeCanarytoken` | 401 | 403 | allow |
| `previewReport` | 401 | 403 | allow |
| `provisionCredential` | 401 | 403 | allow |
| `purgeDeadLetters` | 401 | 403 | allow |
| `queuePayloadAction` | 401 | 403 | allow |
| `removeAlertRecipient` | 401 | 403 | allow |
| `removeRunNote` | 401 | 403 | allow |
| `removeRunTag` | 401 | 403 | allow |
| `requestExplanation` | 401 | 403 | allow |
| `requestRunReportLlm` | 401 | 403 | allow |
| `resolveHash` | 401 | allow | allow |
| `retireCanarytoken` | 401 | 403 | allow |
| `revDeckAction` | 401 | 403 | allow |
| `revokeRunShare` | 401 | 403 | allow |
| `rollbackConfig` | 401 | 403 | allow |
| `rotateCredential` | 401 | 403 | allow |
| `runAgain` | 401 | 403 | allow |
| `runServiceAction` | 401 | 403 | allow |
| `saveAutomationProfile` | 401 | 403 | allow |
| `saveConfigSection` | 401 | 403 | allow |
| `savePreferences` | 401 | 403 | allow |
| `saveReportDefinition` | 401 | 403 | allow |
| `saveRunPreset` | 401 | 403 | allow |
| `saveRunSubscription` | 401 | 403 | allow |
| `searchAll` | 401 | allow | allow |
| `searchHistory` | 401 | allow | allow |
| `semanticSearch` | 401 | allow | allow |
| `setAlertSending` | 401 | 403 | allow |
| `setAlertsAcknowledged` | 401 | 403 | allow |
| `setAnomalyDisposition` | 401 | 403 | allow |
| `setIpBlocked` | 401 | 403 | allow |
| `setMyAlertMail` | 401 | 403 | allow |
| `setProblemStatus` | 401 | 403 | allow |
| `setRunChild` | 401 | 403 | allow |
| `setRunPresetPrefs` | 401 | 403 | allow |
| `startAnalysisRun` | 401 | 403 | allow |
| `startLiveView` | 401 | 403 | allow |
| `startRunComparison` | 401 | 403 | allow |
| `submitProblemReport` | 401 | 403 | allow |
| `unplaceCanarytoken` | 401 | 403 | allow |
| `validateConfig` | 401 | 403 | allow |
