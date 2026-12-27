// /live/{run}/{analyzer}: the workspace of one sandbox child (APIARY#4220
// screen, #4338 workspace, addenda 2 and 3 layout and replay; in the shell
// since #677). Under the page's header (run name, verdict, share) the guest
// screen at about two thirds of the width, a narrow right column (target,
// guest, times, findings, tags and indicators, Results and Run again, session
// controls, CPU/RAM, the Processes / Browser data / Actions tabs) and a
// collapsible bottom strip (network, files, debug); one column where the page
// is narrow. Details open on top.
//
// While the run goes, the data streams from the sandbox host (/api/live-feed
// SSE). After it, the same page plays the screen recording in the screen's
// place and replays the run's recorded feed in step with the video: every
// table, the process tree and the browser data show what had happened at
// the playback position. Control is the run's owner's or an admin's; viewers
// watch what the backend lets them read and never control.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Grid, GridSpan } from '@astryxdesign/core/Grid'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { PageFrame } from '#/components/PageFrame'
import { RunAgain } from '#/components/RunAgain'
import { FamilyHints } from '#/components/workspace/FamilyHints'
import { RunNotes } from '#/components/workspace/RunNotes'
import type { NoteTarget } from '#/components/workspace/RunNotes'
import { RunTags } from '#/components/workspace/RunTags'
import { BottomStrip } from '#/components/workspace/WorkspaceBottom'
import { IocSummary } from '#/components/workspace/WorkspaceHeader'
import { behaviourTags } from '#/lib/behaviourTags'
import {
  EventDetails,
  FileDetails,
  ProcessDetails,
  RequestDetails,
  StreamViewer,
} from '#/components/workspace/WorkspaceOverlays'
import type { GuestEvent } from '#/components/workspace/WorkspaceOverlays'
import {
  LiveScreen,
  RecordedScreen,
} from '#/components/workspace/WorkspaceScreen'
import {
  ResourceBars,
  RunHeader,
  SessionControls,
  SideTabs,
  TagsAndIndicators,
  ThreatBanner,
} from '#/components/workspace/WorkspaceSide'
import {
  ShareLink,
  StatusBanner,
  bannerState,
  runVerdict,
} from '#/components/workspace/WorkspaceTopBar'
import { useLiveFeed } from '#/components/workspace/useLiveFeed'
import { reputationQuery, workbenchRunQuery } from '#/data/resources'
import { useRecordedFeed, useWebPages } from '#/data/runArtifacts'
import type { LiveViewGrant } from '#/data/types'
import { startLiveViewWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { formatNumber } from '#/lib/format'
import { connRows, httpRows, iocsOf, startOf } from '#/lib/liveWorkspace'
import type { Conn, FileRow, HttpRow, ProcRow } from '#/lib/liveWorkspace'
import {
  guestNotUpDelayMs,
  isLiveRoute,
  reconnectDelayMs,
} from '#/lib/liveView'
import { useDataMutation } from '#/lib/mutation'
import { pageSsr } from '#/lib/pageSsr'
import { usePreferences } from '#/lib/prefs'
import { usePageQuery } from '#/lib/query'
import { ReplayCursor } from '#/lib/replay'
import { useIsAdmin } from '#/lib/session'
import { useWide } from '#/lib/useWide'
import { isTerminalRunState } from '#/data/runState'

export const Route = createFileRoute('/_layout/live/$runId/$analyzerId')({
  ssr: pageSsr,
  staticData: { holdsSession: true },
  // Another run or analyzer is another workspace: the feed, the timers, the
  // replay position and the opened evidence all start over (#684).
  remountDeps: ({ params }) => params,
  component: LiveRunPage,
  pendingComponent: LiveRunPage,
})

const ROUTE_NAME: Record<string, string> = {
  'windows-sandbox': 'Windows sandbox',
  'linux-sandbox': 'Linux sandbox',
  cape: 'CAPE',
}
const MODE_LABEL: Record<string, string> = {
  open: 'Open in browser',
  download: 'Download and start',
}

function LiveRunPage() {
  const { runId, analyzerId } = Route.useParams()
  const isAdmin = useIsAdmin()
  // Two columns where the page itself has the room: the sidebar, the zoom and
  // a phone all count.
  const [columns, wide] = useWide(960)
  // A changed time setting does not mount this page again (holdsSession).
  usePreferences()
  const live = isLiveRoute(analyzerId)
  // The run itself, one backend read (#579); the backend scopes it.
  const run =
    usePageQuery(isAdmin ? workbenchRunQuery(runId) : undefined) ?? undefined
  const child = run?.children.find((c) => c.analyzerWire === analyzerId)
  // Only a final state is "finished": a claimed or accepted run is about to go live.
  const finished = Boolean(child && isTerminalRunState(child.state))

  // The live side: the feed while the run goes, the screen for admins.
  const feed = useLiveFeed(runId, analyzerId, live && !finished)
  const start = useDataMutation(startLiveViewWrite())
  const [grant, setGrant] = useState<LiveViewGrant | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const retries = useRef(0)
  const waits = useRef(0)
  const finishedRef = useRef(finished)
  finishedRef.current = finished
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const onClosed = useCallback((detail: { code: number; reason: string }) => {
    // APIARY#4370: opened before the runner published the guest (a CAPE task boots later): ask again.
    const notUp = guestNotUpDelayMs(
      detail.code,
      detail.reason,
      waits.current,
      finishedRef.current,
    )
    if (notUp !== null) {
      waits.current += 1
      retryTimer.current = setTimeout(() => setAttempt((n) => n + 1), notUp)
      return
    }
    const wait = reconnectDelayMs(detail.code, retries.current)
    if (wait === null) return
    retries.current += 1
    retryTimer.current = setTimeout(() => setAttempt((n) => n + 1), wait)
  }, [])
  const onConnected = useCallback(() => {
    retries.current = 0
    waits.current = 0
  }, [])
  useEffect(() => () => clearTimeout(retryTimer.current), [])
  useEffect(() => {
    if (!isAdmin || !live || finished) return
    let cancelled = false
    setGrant(null)
    setError('')
    start.mutateAsync([runId, analyzerId, 'interact']).then(
      (answer) => !cancelled && setGrant(answer),
      (failure: unknown) => !cancelled && setError(describeError(failure)),
    )
    return () => {
      cancelled = true
    }
  }, [runId, analyzerId, attempt, isAdmin, finished])

  // The recorded side: once the run is over (or the feed says it is).
  const wantRecording =
    live && (finished || feed.health === 'refused' || Boolean(feed.state.ended))
  // The recorded feed and the page analysis are run artifacts, administrators' only (APIARY#3976, dash#546): a viewer's browser does not ask.
  const recordedQuery = useRecordedFeed(
    runId,
    analyzerId,
    wantRecording && isAdmin,
  )
  const rec =
    recordedQuery.data && 'recorded' in recordedQuery.data
      ? recordedQuery.data.recorded
      : null
  const missing =
    recordedQuery.data && 'missing' in recordedQuery.data
      ? recordedQuery.data.missing
      : null
  const recorded = Boolean(rec)
  const cursor = useMemo(() => (rec ? new ReplayCursor(rec) : null), [rec])
  const [position, setPosition] = useState(Infinity)
  // An opened note holds the replay to the events up to its own (APIARY#4666),
  // until the viewer moves it.
  const [jump, setJump] = useState<{ epoch: number } | null>(null)
  const [pinned, setPinned] = useState<number | null>(null)
  const unpin = useCallback(() => setPinned(null), [])
  const openNote = useCallback((target: NoteTarget) => {
    setJump({ epoch: target.epoch })
    setPinned(target.count)
  }, [])
  const s = !cursor
    ? feed.state
    : pinned !== null
      ? cursor.first(pinned)
      : cursor.at(position)
  const webPagesQuery = useWebPages(runId, analyzerId, wantRecording && isAdmin)
  const webPages = webPagesQuery.data

  // Reputation of what the run talked to (the upstream feeds, APIARY#4339).
  const lookup = useMemo(() => {
    const ips = [
      ...new Set(
        connRows(s)
          .map((c) => c.serverIp)
          .filter((ip) => ip && !ip.startsWith(s.hello?.guestNet || '\u0000')),
      ),
    ]
      .sort()
      .slice(0, 100)
    const domains = [
      ...new Set(
        [
          ...httpRows(s).map((r) => r.host.replace(/:\d+$/, '').toLowerCase()),
          ...s.dns.map((d) => d.qname.toLowerCase()),
        ].filter((d) => d && !/^[\d.]+$/.test(d)),
      ),
    ]
      .sort()
      .slice(0, 100)
    return { ips, domains, key: `${ips.join(',')}|${domains.join(',')}` }
    // Recomputed when the lists change, not on every event.
  }, [s.connOrder.length, s.httpOrder.length, s.dns.length])
  const reputation =
    usePageQuery(
      lookup.ips.length || lookup.domains.length
        ? reputationQuery({ ips: lookup.ips, domains: lookup.domains })
        : undefined,
    ) ?? {}

  const [iocsOpen, setIocsOpen] = useState(false)
  const [request, setRequest] = useState<HttpRow | null>(null)
  const [stream, setStream] = useState<Conn | null>(null)
  const [proc, setProc] = useState<ProcRow | null>(null)
  const [file, setFile] = useState<FileRow | null>(null)
  const [guestEvent, setGuestEvent] = useState<GuestEvent | null>(null)

  if (!live) {
    return (
      <PageFrame title="Live workspace">
        <EmptyState
          title="No live workspace for this analyzer"
          description="Live runs exist for the Windows sandbox, the Linux sandbox and CAPE."
        />
        <ActionLink href="/payload-workbench/results">All runs</ActionLink>
      </PageFrame>
    )
  }

  const name =
    run?.target?.url ||
    run?.label ||
    `${ROUTE_NAME[analyzerId] ?? analyzerId} run ${runId.slice(0, 12)}`
  const page = webPages?.pages[0]
  const verdict = runVerdict(s, child?.summary ?? '', finished, page?.verdict)
  // APIARY#4400: one list of tags from the sample's own tree; the key findings are its findings.
  const tags = behaviourTags(s, { urlRun: Boolean(run?.target?.url) })
  const findings = [
    ...(webPages?.pages.flatMap((p) =>
      p.detections.filter((d) => d.severity !== 'low').map((d) => d.name),
    ) ?? []),
    ...tags.filter((t) => t.finding).map((t) => t.label),
    ...(child?.summary && (finished || recorded) ? [child.summary] : []),
  ]
  const target = run?.target?.url || run?.hash || ''
  const mode = run?.target
    ? (MODE_LABEL[run.target.mode] ?? run.target.mode)
    : 'Run the file'
  const startedAt = startOf(s) || (run ? Date.parse(run.createdAt) / 1000 : 0)
  const total = rec ? Math.max(0, rec.last - startedAt) : 0
  const until = recorded ? position : Infinity
  const analystDrives = s.control?.controllable
    ? s.control.mode === 'analyst' && !s.control.stopping
    : grant?.mode === 'interact'
  const iocCount = iocsOf(s).length

  const screen =
    recorded && rec ? (
      <RecordedScreen
        src={`/api/run-recording/${encodeURIComponent(runId)}/${encodeURIComponent(analyzerId)}`}
        rec={rec}
        label={`Screen recording of run ${runId}`}
        onPosition={setPosition}
        jump={jump}
        onUserMove={unpin}
      />
    ) : finished || s.ended ? (
      <VStack gap={2}>
        <Banner
          status="info"
          title={
            recordedQuery.isLoading
              ? 'Loading the recording'
              : missing?.state === 'not_captured'
                ? 'No recording for this run'
                : 'No recording to replay yet'
          }
          description={
            recordedQuery.isLoading
              ? "Reading the run's recorded feed."
              : recordedQuery.isError
                ? `The recorded feed could not be read (${String(recordedQuery.error)}).`
                : missing?.text ||
                  'The run keeps its recording and recorded feed once its evidence is collected; runs from before the replay existed have none.'
          }
          data-live-recording={missing?.state ?? 'loading'}
        />
        {/* A recording that will never exist offers nothing to load (dash#619). */}
        {missing?.state !== 'not_captured' && (
          <HStack gap={2}>
            <Button
              label="Load the recording"
              size="sm"
              variant="secondary"
              onClick={() => void recordedQuery.refetch()}
              isLoading={recordedQuery.isFetching}
            />
          </HStack>
        )}
      </VStack>
    ) : (
      <VStack gap={2}>
        <LiveScreen
          isAdmin={isAdmin}
          grant={grant}
          error={error}
          inputHeld={Boolean(s.control?.controllable && !analystDrives)}
          label={`Screen of the ${ROUTE_NAME[analyzerId] ?? analyzerId} guest of run ${runId}${analystDrives ? ', you control mouse and keyboard' : ', view only while the automation drives'}`}
          onClosed={onClosed}
          onConnected={onConnected}
        />
        {isAdmin && (
          <HStack gap={2}>
            <Button
              label="Reconnect"
              size="sm"
              variant="ghost"
              onClick={() => setAttempt((n) => n + 1)}
            />
          </HStack>
        )}
      </VStack>
    )

  const right = (
    <VStack gap={3} className="min-w-0">
      <ThreatBanner verdict={verdict} findings={findings} />
      <RunHeader
        s={s}
        target={target}
        mode={mode}
        guestImage={child?.runOptions?.guestImage ?? ''}
        startedAt={startedAt}
        totalSeconds={total}
        finished={finished || recorded}
      />
      <TagsAndIndicators tags={tags} />
      <RunTags key={runId} runId={runId} />
      {isAdmin &&
        rec &&
        recordedQuery.data &&
        'revision' in recordedQuery.data && (
          <RunNotes
            key={`notes-${runId}-${analyzerId}`}
            runId={runId}
            analyzer={analyzerId}
            rec={rec}
            revision={recordedQuery.data.revision}
            position={position}
            shown={pinned}
            onOpen={openNote}
          />
        )}
      <FamilyHints key={`family-${runId}`} runId={runId} />
      <HStack gap={2} wrap="wrap" vAlign="center">
        <ActionLink
          href={
            child?.resultHref ||
            (run ? `/payloads/${run.hash}` : '/payload-workbench/results')
          }
        >
          Results
        </ActionLink>
        {run && isAdmin && (
          <RunAgain
            runId={runId}
            analyzerId={analyzerId}
            label="Run again"
            blocked={finished ? '' : 'The run is still going.'}
          />
        )}
        <Button
          label={`IOCs ${formatNumber(iocCount)}`}
          size="sm"
          variant="secondary"
          onClick={() => setIocsOpen(true)}
        />
      </HStack>
      {!recorded && <SessionControls s={s} />}
      <ResourceBars s={s} />
      <SideTabs
        s={s}
        webPages={webPages}
        runId={runId}
        analyzer={analyzerId}
        until={until}
        onProcess={setProc}
      />
    </VStack>
  )

  const centre = (
    <VStack gap={3} className="min-w-0">
      <StatusBanner state={bannerState(s, recorded, finished)} />
      {feed.health === 'refused' && !recorded && !finished && (
        <Banner
          status="warning"
          title="No live data"
          description={feed.refusal}
        />
      )}
      {feed.health === 'retrying' && !s.hello && !recorded && !finished && (
        <Banner
          status="info"
          title="Waiting for the run"
          description={
            feed.refusal ||
            'The sandbox host has not published this run yet; it appears once the guest boots.'
          }
        />
      )}
      {screen}
      <BottomStrip
        s={s}
        runId={runId}
        analyzer={analyzerId}
        reputation={reputation}
        onRequest={setRequest}
        onStream={setStream}
        onFile={setFile}
        onEvent={setGuestEvent}
      />
    </VStack>
  )

  return (
    <PageFrame
      title={name}
      tokens={<Token size="sm" color={verdict.color} label={verdict.label} />}
      actions={<ShareLink />}
    >
      {/* One tree at every width: the screen's connection and the playback
          survive a resize. min-w-0 lets the screen's canvas shrink into its
          track instead of overflowing it. */}
      <VStack ref={columns}>
        <Grid columns={wide ? 3 : 1} gap={4} align="start">
          <GridSpan columns={wide ? 2 : 1} className="min-w-0">
            {centre}
          </GridSpan>
          <GridSpan columns={1} className="min-w-0 wrap-anywhere">
            {right}
          </GridSpan>
        </Grid>
      </VStack>
      <IocSummary s={s} isOpen={iocsOpen} onClose={() => setIocsOpen(false)} />
      <RequestDetails
        row={request}
        s={s}
        webPages={webPages}
        recorded={recorded}
        runId={runId}
        analyzer={analyzerId}
        onClose={() => setRequest(null)}
        onStream={(conn) => setStream(s.conns[conn] ?? null)}
      />
      <StreamViewer
        conn={stream}
        s={s}
        recorded={recorded}
        runId={runId}
        analyzer={analyzerId}
        onClose={() => setStream(null)}
      />
      <ProcessDetails proc={proc} s={s} onClose={() => setProc(null)} />
      <FileDetails file={file} s={s} onClose={() => setFile(null)} />
      <EventDetails
        event={guestEvent}
        s={s}
        onClose={() => setGuestEvent(null)}
      />
    </PageFrame>
  )
}
