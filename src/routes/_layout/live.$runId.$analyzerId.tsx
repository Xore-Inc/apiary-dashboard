// /live/{run}/{analyzer}: the live workspace of one running sandbox child
// (APIARY#4220 screen, APIARY#4338 workspace). Centre: the guest screen (noVNC
// through this server's /api/live-view relay, admin only, input filtered on the
// sandbox host and passed only while the analyst drives). Around it, the run's
// live data from the sandbox host (/api/live-feed SSE): session timer with Add
// time and Stop, take control / hand back, CPU and memory, processes, browser
// data, actions, HTTP, connections, DNS, threats, files, debug, the IOC
// summary and the caller's other runs. Control is the run's owner's or an
// admin's (single-use tokens from the backend); viewers watch what the
// backend lets them read and never control.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Grid, GridSpan } from '@astryxdesign/core/Grid'
import { isNarrowViewport } from '#/lib/viewport'
import { BottomPanel } from '#/components/workspace/WorkspaceBottom'
import { IocSummary, RunsRail, WorkspaceStatus } from '#/components/workspace/WorkspaceHeader'
import { GuestStats, RunFacts, RunTechniques, SessionControls, SideTabs } from '#/components/workspace/WorkspaceSide'
import { useLiveFeed } from '#/components/workspace/useLiveFeed'
import { Text } from '@astryxdesign/core/Text'
import { LockClosedIcon } from '@heroicons/react/24/outline'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { PageFrame } from '#/components/PageFrame'
import { SkeletonLines } from '#/components/EntityBlocks'
import { VncViewer } from '#/components/VncViewer'
import { startLiveViewWrite } from '#/data/writes'
import type { LiveViewGrant } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { isLiveRoute, LIVE_PROTOCOL, liveSocketUrl, reconnectDelayMs } from '#/lib/liveView'
import { useDataMutation } from '#/lib/mutation'
import { analysisTabs } from '#/lib/navFamilies'
import { pageSsr } from '#/lib/pageSsr'
import { usePageQuery } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'
import { analysisResultsQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/live/$runId/$analyzerId')({
  ssr: pageSsr,
  staticData: { viewTabs: analysisTabs() },
  component: LiveRunPage,
  pendingComponent: LiveRunPage,
})

const ROUTE_NAME: Record<string, string> = { 'windows-sandbox': 'Windows sandbox', 'linux-sandbox': 'Linux sandbox', cape: 'CAPE' }
const DESCRIPTION = 'A running analysis: the guest screen, and what the guest does on the network, in its processes and its files, as it happens. Every live session and control action is logged on the sandbox host.'

function LiveRunPage() {
  const { runId, analyzerId } = Route.useParams()
  const isAdmin = useIsAdmin()
  const start = useDataMutation(startLiveViewWrite())
  const [grant, setGrant] = useState<LiveViewGrant | null>(null)
  const [error, setError] = useState('')
  const [closed, setClosed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [iocsOpen, setIocsOpen] = useState(false)
  // APIARY#4324: a redeploy of this server (close 1012) or a dropped connection
  // (1006) asks for a fresh grant and reconnects, a few times; a session the
  // sandbox host ended (1000: run over, kill switch, time up) does not.
  const retries = useRef(0)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const onClosed = useCallback((detail: { code: number }) => {
    setClosed(true)
    const wait = reconnectDelayMs(detail.code, retries.current)
    if (wait === null) return
    retries.current += 1
    retryTimer.current = setTimeout(() => setAttempt((n) => n + 1), wait)
  }, [])
  const onConnected = useCallback(() => {
    retries.current = 0
  }, [])
  useEffect(() => () => clearTimeout(retryTimer.current), [])
  const name = ROUTE_NAME[analyzerId] ?? analyzerId
  const narrow = isNarrowViewport()
  const live = isLiveRoute(analyzerId)
  const feed = useLiveFeed(runId, analyzerId, live)
  const s = feed.state
  const results = usePageQuery(isAdmin ? analysisResultsQuery() : undefined)
  const run = results?.runs.find((r) => r.id === runId)

  useEffect(() => {
    if (!isAdmin || !live) return
    let cancelled = false
    setGrant(null)
    setError('')
    setClosed(false)
    start.mutateAsync([runId, analyzerId, 'interact']).then(
      (answer) => !cancelled && setGrant(answer),
      (failure: unknown) => !cancelled && setError(describeError(failure)),
    )
    return () => {
      cancelled = true
    }
  }, [runId, analyzerId, attempt, isAdmin])

  if (!live) {
    return (
      <PageFrame title="Live workspace" description={DESCRIPTION}>
        <EmptyState title="No live workspace for this analyzer" description="Live runs exist for the Windows sandbox, the Linux sandbox and CAPE." />
      </PageFrame>
    )
  }
  const analystDrives = s.control?.controllable ? s.control.mode === 'analyst' && !s.control.stopping : grant?.mode === 'interact'
  const screen = !isAdmin ? (
    <EmptyState icon={<Icon icon={LockClosedIcon} size="lg" />} title="Screen: admin only" description="The guest screen is streamed to admins; the run's data around it is yours to read." />
  ) : error ? (
    <Banner status="error" title="No live screen" description={error} />
  ) : grant ? (
    <VncViewer
      key={grant.token}
      bridge={liveSocketUrl(window.location)}
      protocols={[LIVE_PROTOCOL, grant.token]}
      viewOnly={grant.mode !== 'interact'}
      label={`Screen of the ${name} guest of run ${runId}${analystDrives ? ', you control mouse and keyboard' : ', view only while the automation drives'}`}
      onClosed={onClosed}
      onConnected={onConnected}
    />
  ) : (
    <SkeletonLines count={2} />
  )
  const rail = (
    <Panel title="Your runs">
      <RunsRail runs={results?.runs} current={runId} />
    </Panel>
  )
  return (
    <PageFrame title={`Live workspace: ${name}`} description={DESCRIPTION}>
      <VStack gap={3}>
        <WorkspaceStatus s={s} onIocs={() => setIocsOpen(true)} />
        {feed.health === 'refused' && <Banner status="warning" title="No live data" description={feed.refusal} />}
        {feed.health === 'retrying' && !s.hello && <Banner status="info" title="Waiting for the run" description={feed.refusal || 'The sandbox host has not published this run yet; it appears once the guest boots.'} />}
        {s.ended && <Banner status="info" title="The live session is over" description={`${s.ended}. The evidence is being collected; the report has everything once the run finishes.`} />}
        <Grid columns={narrow ? 1 : 12} gap={4}>
          {/* min-w-0: a track may shrink below its content (the screen canvas), so noVNC scales into it instead of overflowing the panels beside it. */}
          {!narrow && (
            <GridSpan columns={2} className="min-w-0">
              {rail}
            </GridSpan>
          )}
          <GridSpan columns={narrow ? 'full' : 6} className="min-w-0">
            <VStack gap={4}>
              <Panel title="Guest screen">
                <VStack gap={3}>
                  <Text type="supporting">{`Run ${runId}`}</Text>
                  {screen}
                  <HStack gap={2} wrap="wrap" vAlign="center">
                    <Button label="Reconnect" size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)} isDisabled={Boolean(grant) && !closed && !error} />
                    <ActionLink href="/payload-workbench/results">All runs</ActionLink>
                    {run && <ActionLink href={`/payloads/${run.hash}`}>Payload and report</ActionLink>}
                  </HStack>
                </VStack>
              </Panel>
            </VStack>
          </GridSpan>
          <GridSpan columns={narrow ? 'full' : 4} className="min-w-0">
            <VStack gap={4}>
              <Panel title="Session">
                <VStack gap={3}>
                  <RunFacts s={s} target={run?.label || run?.hash || ''} />
                  <SessionControls s={s} />
                  <GuestStats s={s} />
                </VStack>
              </Panel>
              <Panel title="Guest">
                <SideTabs s={s} />
              </Panel>
              <RunTechniques s={s} />
            </VStack>
          </GridSpan>
          {/* The live data tables need the page's width: their tab row alone is wider than the screen's column. */}
          <GridSpan columns="full" className="min-w-0">
            <Panel title="Live data">
              <BottomPanel s={s} />
            </Panel>
          </GridSpan>
          {narrow && (
            <GridSpan columns="full" className="min-w-0">
              {rail}
            </GridSpan>
          )}
        </Grid>
        <Text type="supporting">The live session ends when the run ends, when the sandbox kill switch is engaged, or when its time is up. The run keeps a screen recording and its action log for the report.</Text>
      </VStack>
      <IocSummary s={s} isOpen={iocsOpen} onClose={() => setIocsOpen(false)} />
    </PageFrame>
  )
}
