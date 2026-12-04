// /live/{run}/{analyzer}: watch one running sandbox child live (APIARY#4220),
// and control its mouse and keyboard where the run was started with analyst
// control. Admin only (viewers have no live view). The page asks the backend
// for a short-lived token for this run (live_view.rs), then noVNC connects to
// this server's own /api/live-view relay with the token as a subprotocol; the
// sandbox host checks it, the run and the kill switch, and filters input.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { LockClosedIcon } from '@heroicons/react/24/outline'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { PageFrame } from '#/components/PageFrame'
import { SkeletonLines } from '#/components/EntityBlocks'
import { VncViewer } from '#/components/VncViewer'
import { startLiveViewWrite } from '#/data/writes'
import type { LiveViewGrant } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { formatDateTime } from '#/lib/format'
import { isLiveRoute, LIVE_PROTOCOL, liveSocketUrl, reconnectDelayMs } from '#/lib/liveView'
import { useDataMutation } from '#/lib/mutation'
import { analysisTabs } from '#/lib/navFamilies'
import { pageSsr } from '#/lib/pageSsr'
import { usePageQuery } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'
import { analysisResultsQuery } from '#/data/resources'
import { RunStateToken } from '#/components/analyzers/RunStateToken'

export const Route = createFileRoute('/_layout/live/$runId/$analyzerId')({
  ssr: pageSsr,
  staticData: { viewTabs: analysisTabs() },
  component: LiveRunPage,
  pendingComponent: LiveRunPage,
})

const ROUTE_NAME: Record<string, string> = { 'windows-sandbox': 'Windows sandbox', 'linux-sandbox': 'Linux sandbox', cape: 'CAPE' }
const DESCRIPTION = 'The guest screen of a running analysis, streamed through the sandbox host. Admin only; every session is logged on the host.'

function LiveRunPage() {
  const { runId, analyzerId } = Route.useParams()
  const isAdmin = useIsAdmin()
  const start = useDataMutation(startLiveViewWrite())
  const [grant, setGrant] = useState<LiveViewGrant | null>(null)
  const [error, setError] = useState('')
  const [closed, setClosed] = useState(false)
  const [wantControl, setWantControl] = useState(true)
  const [attempt, setAttempt] = useState(0)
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
  // The run's own row (the runs list the results page reads, already cached
  // when the page is opened from it): the child's state beside the screen.
  const results = usePageQuery(isAdmin ? analysisResultsQuery() : undefined)
  const child = results?.runs.find((run) => run.id === runId)?.children.find((c) => c.analyzerWire === analyzerId)

  useEffect(() => {
    if (!isAdmin || !isLiveRoute(analyzerId)) return
    let cancelled = false
    setGrant(null)
    setError('')
    setClosed(false)
    start.mutateAsync([runId, analyzerId, wantControl ? 'interact' : 'view']).then(
      (answer) => !cancelled && setGrant(answer),
      (failure: unknown) => !cancelled && setError(describeError(failure)),
    )
    return () => {
      cancelled = true
    }
  }, [runId, analyzerId, wantControl, attempt, isAdmin])

  if (!isAdmin) {
    return (
      <PageFrame title="Live view" description={DESCRIPTION}>
        <EmptyState icon={<Icon icon={LockClosedIcon} size="lg" />} title="Not available to your role" description="Watching a running analysis needs the admin role." />
      </PageFrame>
    )
  }
  if (!isLiveRoute(analyzerId)) {
    return (
      <PageFrame title="Live view" description={DESCRIPTION}>
        <EmptyState title="No live view for this analyzer" description="Live video exists for the Windows sandbox, the Linux sandbox and CAPE." />
      </PageFrame>
    )
  }
  return (
    <PageFrame title={`Live view: ${name}`} description={DESCRIPTION}>
      <VStack gap={4}>
        <Panel title={`Run ${runId}`}>
          <VStack gap={3}>
            {error ? (
              <Banner status="error" title="No live session" description={error} />
            ) : grant ? (
              <>
                <MetadataList>
                  {child && (
                    <MetadataListItem label="Analysis">
                      <RunStateToken state={child.state} />
                    </MetadataListItem>
                  )}
                  <MetadataListItem label="Mode">
                    <Token size="sm" label={grant.mode === 'interact' ? 'You control mouse and keyboard' : 'View only'} color={grant.mode === 'interact' ? 'orange' : 'gray'} />
                  </MetadataListItem>
                  <MetadataListItem label="Session ends">{formatDateTime(grant.sessionEndsAt)}</MetadataListItem>
                </MetadataList>
                <Switch
                  label="Control mouse and keyboard"
                  value={wantControl && grant.mode === 'interact'}
                  onChange={(v) => setWantControl(v)}
                  isDisabled={!grant.interactionAllowed}
                  disabledMessage="This run was not started with analyst control (interaction: Analyst control in the live view)."
                />
                <VncViewer
                  key={grant.token}
                  bridge={liveSocketUrl(window.location)}
                  protocols={[LIVE_PROTOCOL, grant.token]}
                  viewOnly={grant.mode !== 'interact'}
                  label={`Screen of the ${name} guest of run ${runId}${grant.mode === 'interact' ? ', you control mouse and keyboard' : ', view only'}`}
                  onClosed={onClosed}
                  onConnected={onConnected}
                />
              </>
            ) : (
              <SkeletonLines count={2} />
            )}
            <HStack gap={2}>
              <Button label="Reconnect" size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)} isDisabled={Boolean(grant) && !closed && !error}>
                Reconnect
              </Button>
              <ActionLink href="/payload-workbench/results">All runs</ActionLink>
            </HStack>
          </VStack>
        </Panel>
        <Text type="supporting">The session ends when the run ends, when the sandbox kill switch is engaged, or when its time is up. The run keeps a screen recording for its report.</Text>
      </VStack>
    </PageFrame>
  )
}
