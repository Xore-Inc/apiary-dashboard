// /live/{run}/{analyzer}: the workspace of one sandbox child (APIARY#4220
// screen, #4338 workspace, addenda 2 and 3 layout and replay). A focused,
// full-height page: no app navigation and no page header, a slim top bar
// (back, run name, verdict, share, close), the guest screen at about two
// thirds of the width, a narrow right column (target, guest, times, findings,
// tags and indicators, Results and Restart, session controls, CPU/RAM, the
// Processes / Browser data / Actions tabs) and a collapsible bottom strip
// (network, files, debug). Details open on top.
//
// While the run goes, the data streams from the sandbox host (/api/live-feed
// SSE). After it, the same page plays the screen recording in the screen's
// place and replays the run's recorded feed in step with the video: every
// table, the process tree and the browser data show what had happened at
// the playback position. Control is the run's owner's or an admin's; viewers
// watch what the backend lets them read and never control.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { Grid, GridSpan } from '@astryxdesign/core/Grid'
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { ActionLink } from '#/components/ActionLink'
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
  StatusBanner,
  WorkspaceTopBar,
  bannerState,
  runVerdict,
} from '#/components/workspace/WorkspaceTopBar'
import { useLiveFeed } from '#/components/workspace/useLiveFeed'
import { reputationQuery, workbenchRunQuery } from '#/data/resources'
import { useRecordedFeed, useWebPages } from '#/data/runArtifacts'
import type { LiveViewGrant } from '#/data/types'
import { startAnalysisRunWrite, startLiveViewWrite } from '#/data/writes'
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
import { usePageQuery } from '#/lib/query'
import { ReplayCursor } from '#/lib/replay'
import { useIsAdmin } from '#/lib/session'
import { isTerminalRunState } from '#/data/runState'

export const Route = createFileRoute('/_layout/live/$runId/$analyzerId')({
  ssr: pageSsr,
  staticData: { focused: true },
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
  const navigate = useNavigate()
  const router = useRouter()
  const isAdmin = useIsAdmin()
  const narrow = useMediaQuery('(max-width: 1023px)')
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
  const s = cursor ? cursor.at(position) : feed.state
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

  const restart = useDataMutation(startAnalysisRunWrite())
  const [restartError, setRestartError] = useState('')
  const [iocsOpen, setIocsOpen] = useState(false)
  const [request, setRequest] = useState<HttpRow | null>(null)
  const [stream, setStream] = useState<Conn | null>(null)
  const [proc, setProc] = useState<ProcRow | null>(null)
  const [file, setFile] = useState<FileRow | null>(null)
  const [guestEvent, setGuestEvent] = useState<GuestEvent | null>(null)

  if (!live) {
    return (
      <VStack gap={3}>
        <EmptyState
          title="No live workspace for this analyzer"
          description="Live runs exist for the Windows sandbox, the Linux sandbox and CAPE."
        />
        <ActionLink href="/payload-workbench/results">All runs</ActionLink>
      </VStack>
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

  const doRestart = () => {
    if (!run || !child) return
    setRestartError('')
    const analyzer = child.analyzerId
    restart
      .mutateAsync([
        {
          hash: run.hash,
          analyzers: [analyzer],
          options: child.limits ? { [analyzer]: child.limits } : {},
          ...(child.runOptions
            ? { runOptions: { [analyzerId]: child.runOptions } }
            : {}),
          wireRoutes: { [analyzer]: analyzerId },
          ...(run.target ? { target: run.target } : {}),
        },
      ])
      .then(
        (answer) =>
          answer &&
          void navigate({
            to: '/live/$runId/$analyzerId',
            params: { runId: answer.run.id, analyzerId },
          }),
        (failure: unknown) => setRestartError(describeError(failure)),
      )
  }

  const screen =
    recorded && rec ? (
      <RecordedScreen
        src={`/api/run-recording/${encodeURIComponent(runId)}/${encodeURIComponent(analyzerId)}`}
        rec={rec}
        label={`Screen recording of run ${runId}`}
        onPosition={setPosition}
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
    <VStack gap={3}>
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
      <HStack gap={2} wrap="wrap" vAlign="center">
        <ActionLink
          href={
            child?.resultHref ||
            (run ? `/payloads/${run.hash}` : '/payload-workbench/results')
          }
        >
          Results
        </ActionLink>
        <Button
          label="Restart"
          tooltip="Run it again with the same options"
          size="sm"
          variant="secondary"
          onClick={doRestart}
          isDisabled={!run || !child}
          isLoading={restart.isPending}
        />
        <Button
          label={`IOCs ${formatNumber(iocCount)}`}
          size="sm"
          variant="secondary"
          onClick={() => setIocsOpen(true)}
        />
      </HStack>
      {restartError && (
        <Banner
          status="error"
          title="Not restarted"
          description={restartError}
        />
      )}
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
    <VStack gap={3}>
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

  const back = () =>
    window.history.length > 1
      ? router.history.back()
      : void navigate({ to: '/payload-workbench/results' })
  const close = () => void navigate({ to: '/payload-workbench/results' })

  return (
    <VStack className="h-dvh">
      <Layout
        height="fill"
        padding={3}
        header={
          <LayoutHeader hasDivider>
            <WorkspaceTopBar
              name={name}
              verdict={verdict}
              onBack={back}
              onClose={close}
            />
          </LayoutHeader>
        }
        content={
          <LayoutContent>
            {/* Two columns, not a side panel: the right column is part of the
                workspace, the same in every state. min-w-0 lets the screen
                canvas shrink into its track instead of overflowing it. */}
            {narrow ? (
              // A phone: one column; a flex column keeps every child at the page's width.
              <VStack gap={4}>
                {centre}
                {right}
              </VStack>
            ) : (
              <Grid columns={3} gap={4}>
                <GridSpan columns={2} className="min-w-0">
                  {centre}
                </GridSpan>
                <GridSpan columns={1} className="min-w-0 wrap-anywhere">
                  {right}
                </GridSpan>
              </Grid>
            )}
          </LayoutContent>
        }
      />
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
    </VStack>
  )
}
