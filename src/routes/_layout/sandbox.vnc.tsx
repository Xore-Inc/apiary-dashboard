import { pageSsr } from '#/lib/pageSsr'
import { ActionLink } from '#/components/ActionLink'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import {
  ComputerDesktopIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline'
import { createFileRoute } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { PageFrame } from '#/components/PageFrame'
import { SkeletonLines } from '#/components/EntityBlocks'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { getSandboxVncBridge } from '#/data/queries'
import { formatDateTime } from '#/lib/format'
import { analysisTabs } from '#/lib/navFamilies'
import { useIsAdmin } from '#/lib/session'
import { useEffect, useState } from 'react'
import { VncViewer } from '#/components/VncViewer'
import type { VncView } from '#/components/VncViewer'
import { ensure, usePageQuery } from '#/lib/query'
import { sandboxLiveStatusQuery, sessionUserQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/sandbox/vnc')({
  ssr: pageSsr,
  staticData: { viewTabs: analysisTabs() },
  // The live status is an admin read (the backend refuses a viewer): a
  // viewer's page asks nothing and shows the admin-only state.
  loader: async ({ context }) => {
    const user = await ensure(context, sessionUserQuery())
    if (user?.roles.includes('admin'))
      await ensure(context, sandboxLiveStatusQuery())
  },
  component: SandboxLivePage,
  pendingComponent: SandboxLivePage,
})

/** The bridge to watch, asked once a detonation is known to be running (an
 * admin's page only: the page asks for nothing else). */
function useVncBridge(running: boolean) {
  const [bridge, setBridge] = useState<
    { job: string; bridge: string } | null | 'failed'
  >(null)
  useEffect(() => {
    if (!running) return
    let cancelled = false
    getSandboxVncBridge().then(
      (answer) => !cancelled && setBridge(answer),
      () => !cancelled && setBridge('failed'),
    )
    return () => {
      cancelled = true
    }
  }, [running])
  return { bridge }
}

function SandboxLivePage() {
  const isAdmin = useIsAdmin()
  const [view, setView] = useState<VncView>('fit')
  // A viewer's page asks for no status (see the loader): the admin-only state.
  const status = usePageQuery(isAdmin ? sandboxLiveStatusQuery() : undefined)
  const { bridge } = useVncBridge(!!status?.running)
  if (!isAdmin) {
    return (
      <PageFrame
        title="Sandbox live view"
        description="A read-only view of the isolated Windows guest while a captured sample detonates. Admin only."
      >
        <EmptyState
          icon={<Icon icon={LockClosedIcon} size="lg" />}
          title="Not available to your role"
          description="Watching a live detonation needs the admin role. Ask an admin, or open a page your role can see."
        />
      </PageFrame>
    )
  }
  return (
    <PageFrame
      title="Sandbox live view"
      description="A read-only view of the isolated Windows guest while a captured sample detonates. Admin only."
    >
      <VStack gap={4}>
        {!status ? (
          <Panel title={<Skeleton width={200} height={18} />}>
            <SkeletonLines count={2} />
          </Panel>
        ) : status.running ? (
          <Panel title={`Detonating ${status.job ?? ''}`}>
            <VStack gap={3}>
              <Text>
                Started{' '}
                {status.since ? formatDateTime(status.since) : 'just now'}. The
                guest display appears here, view only.
              </Text>
              {bridge === 'failed' ? (
                <Text type="supporting">
                  The bridge address could not be read from the backend.
                </Text>
              ) : bridge ? (
                <VncViewer
                  view={view}
                  onView={setView}
                  bridge={bridge.bridge}
                  label={`Screen of the sandbox guest detonating ${bridge.job}, view only`}
                />
              ) : (
                <SkeletonLines count={1} />
              )}
            </VStack>
          </Panel>
        ) : (
          <EmptyState
            icon={<Icon icon={ComputerDesktopIcon} size="lg" />}
            title="No detonation is running"
            description="The view opens automatically when the Windows sandbox starts a sample."
            actions={
              <ActionLink href="/payload-workbench/results/sandbox">
                Sandbox results
              </ActionLink>
            }
          />
        )}
        <Text type="supporting">
          This page never controls the guest. Keyboard and mouse input are not
          forwarded.
        </Text>
      </VStack>
    </PageFrame>
  )
}
