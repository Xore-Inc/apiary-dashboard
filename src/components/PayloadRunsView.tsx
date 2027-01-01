// A payload's runs as the payload page shows them (dash#596, #580): the
// "Analysis runs" tab and the default of the Sandbox tab. Everything shown
// is the backend's answer (GET /api/v1/payloads/{hash}/runs).
import { Banner } from '@astryxdesign/core/Banner'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { useEffect, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { DisplayFacts } from '#/components/DisplayRegions'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import {
  AttemptList,
  CleanupNotices,
  useRunAttempts,
} from '#/components/RunAttempts'
import { RunRecords } from '#/components/RunRecords'
import { RunRelated } from '#/components/RunRelated'
import { RunViewer } from '#/components/RunViewer'
import { payloadRunsQuery } from '#/data/resources'
import { archiveRunsWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin } from '#/lib/session'
import type { PayloadRunChild } from '#/data/types'
import type { RunState } from '#/data/runState'
import { orPending } from '#/lib/pending'
import { keepWithin } from '#/lib/query'

import { payloadRunsArgs, runParam, viewerSearch } from './payloadRunsArgs'

export { payloadRunsArgs, runParam }

function ChildRow({
  runId,
  child,
  first,
}: {
  runId: string
  child: PayloadRunChild
  first: boolean
}) {
  return (
    <VStack gap={1} data-analyzer={child.analyzer_id}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Text weight="semibold">{child.label}</Text>
        <RunStateToken state={child.state as RunState} />
        {child.workspace_href && (
          <ActionLink href={child.workspace_href} label={child.workspace_label}>
            {child.workspace_label}
          </ActionLink>
        )}
        {child.result_href && (
          <ActionLink href={child.result_href} label={child.result_label}>
            Result
          </ActionLink>
        )}
      </HStack>
      {child.summary && <Text>{child.summary}</Text>}
      <Text type="supporting">{child.detail}</Text>
      {child.sandbox && (
        <RunViewer runId={runId} analyzerId={child.analyzer_id} first={first} />
      )}
      {child.sandbox && (
        <RunRecords runId={runId} analyzerId={child.analyzer_id} />
      )}
    </VStack>
  )
}

/** A payload's runs (dash#596, #580): a drop-down of its runs, newest
 * first, the newest completed one by default, and the selected run with each
 * analyzer's outcome. The run is in the URL (`?run=`); the backend picks,
 * labels and writes out everything shown. `kind="sandbox"` lists the runs
 * with a sandbox analyzer. */
/** The view's read: the payload's runs. The previous answer is kept for the
 * drop-down while another run loads; its run is not shown then. `page` is
 * undefined while the page is its own pending state (lib/pending.ts). */
export function usePayloadRunsPage(
  hash: string,
  run: string | undefined,
  kind?: 'sandbox',
  enabled = true,
) {
  const read = useQuery({
    ...keepWithin(1, payloadRunsQuery(hash, payloadRunsArgs({ run }, kind))),
    enabled,
  })
  return { read, page: orPending(read.data) }
}

export function PayloadRunsView({
  hash,
  run,
  kind,
  title = 'Analysis runs',
  runs: { read, page },
}: {
  hash: string
  run: string | undefined
  kind?: 'sandbox'
  title?: string
  runs: ReturnType<typeof usePayloadRunsPage>
}) {
  const search = { run }
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // The run the backend selected goes in an address without one (replacing
  // it), so the view can be shared and reloaded as it is. Its answer is the
  // same, so it is cached under the new address and not asked again. An
  // address naming a run the caller cannot see keeps it, with the notice.
  const selected = read.isPlaceholderData ? undefined : read.data?.selected
  useEffect(() => {
    if (!selected || search.run || !read.data) return
    queryClient.setQueryData(
      payloadRunsQuery(hash, payloadRunsArgs({ run: selected }, kind)).queryKey,
      read.data,
    )
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, run: selected }),
      replace: true,
      resetScroll: false,
    } as never)
  }, [selected, search.run, read.data, hash, kind, navigate, queryClient])
  const select = (runId: string) =>
    void navigate({
      to: '.',
      // Another run: nothing opened in this one's viewer goes along.
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...viewerSearch({}),
        run: runId,
      }),
      resetScroll: false,
    } as never)
  // Of the run that is shown, never of the last one while another loads.
  const attempts = useRunAttempts(
    read.isPlaceholderData ? undefined : page?.run?.id,
  )
  if (!page) {
    if (read.error)
      return (
        <Banner
          status="warning"
          title="The runs did not load"
          description={
            read.error instanceof Error
              ? read.error.message
              : String(read.error)
          }
        />
      )
    return (
      <VStack gap={4}>
        <Skeleton width={420} height={32} />
        <SkeletonPanels count={1} lines={8} />
      </VStack>
    )
  }
  if (!page.run)
    return (
      <Panel title={title}>
        <VStack gap={2} data-empty-runs>
          <Text>{page.empty_text}</Text>
          <Text type="supporting">{page.scope_text}</Text>
        </VStack>
      </Panel>
    )
  const runId = page.run.id
  const labelOf = (analyzerId: string) =>
    page.run?.children.find((c) => c.analyzer_id === analyzerId)?.label ??
    analyzerId
  const firstSandbox = page.run.children.find((c) => c.sandbox)?.analyzer_id
  return (
    <VStack gap={4} aria-busy={read.isPlaceholderData || undefined}>
      <VStack gap={1}>
        <Selector
          label="Run"
          value={run ?? page.selected ?? ''}
          onChange={select}
          options={page.options.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
        />
        <Text type="supporting">{page.scope_text}</Text>
      </VStack>
      {read.isPlaceholderData ? (
        // Another run is loading: its actions and facts are not the last one's.
        <SkeletonPanels count={1} lines={8} />
      ) : (
        <>
          {page.notice && <Banner status="info" title={page.notice} />}
          <CleanupNotices read={attempts} labelOf={labelOf} />
          <Panel
            title={page.run.title}
            action={
              <ArchiveRunAction
                id={page.run.id}
                archived={page.run.archived ?? false}
              />
            }
          >
            <VStack gap={4}>
              <DisplayFacts facts={page.run.facts} />
              {page.run.comparison_href && (
                <ActionLink href={page.run.comparison_href}>
                  {page.run.comparison_label ?? 'Comparison'}
                </ActionLink>
              )}
              <AttemptList read={attempts} labelOf={labelOf} />
              {page.run.children.map((child) => (
                <ChildRow
                  key={child.analyzer_id}
                  runId={runId}
                  child={child}
                  first={child.analyzer_id === firstSandbox}
                />
              ))}
              {firstSandbox && <RunRelated runId={runId} />}
            </VStack>
          </Panel>
        </>
      )}
    </VStack>
  )
}

/** Archive or restore the selected run (apiary-dashboard#607), for an
 * administrator; the backend scopes, changes and audits it, and the view
 * re-reads. */
function ArchiveRunAction({ id, archived }: { id: string; archived: boolean }) {
  const isAdmin = useIsAdmin()
  const archive = useDataMutation(archiveRunsWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [busy, setBusy] = useState(false)
  if (!isAdmin) return null
  const act = async () => {
    setBusy(true)
    try {
      await guard(() => archive.mutateAsync([[id], !archived]))
    } finally {
      setBusy(false)
    }
  }
  return (
    <VStack gap={1}>
      <Button
        label={archived ? 'Restore run' : 'Archive run'}
        size="sm"
        variant="secondary"
        isLoading={busy}
        onClick={() => void act()}
      />
      {error && (
        <Banner
          status="error"
          title="Not changed"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
    </VStack>
  )
}
