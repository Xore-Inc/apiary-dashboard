import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { List, ListItem } from '@astryxdesign/core/List'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createRunShareWrite, revokeRunShareWrite, setRunChildWrite } from '#/data/writes'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { useDataMutation } from '#/lib/mutation'
import type { WorkbenchRun, WorkbenchRunChild } from '#/data/types'
import { formatDateTime } from '#/lib/format'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin } from '#/lib/session'
import { RunStateToken } from './RunStateToken'
import { ActionLink } from '../ActionLink'
import { EntityLink } from '../EntityLink'

/** What a run's banner says once queued: a new run, or the identical one
 * already in flight that the backend reused. */
export function queuedMessage({ run, reused }: { run: WorkbenchRun; reused: boolean }): { title: string; description: string } {
  const what = `${run.recipeName ?? run.children.map((c) => c.label).join(', ')} on ${run.hash.slice(0, 12)}…`
  return reused ? { title: `An identical run is already in flight (${run.id})`, description: `Nothing new was queued; follow that one. ${what}` } : { title: `Run ${run.id} queued`, description: what }
}

function ChildRow({ run, child }: { run: WorkbenchRun; child: WorkbenchRunChild }) {
  const setChild = useDataMutation(setRunChildWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [busy, setBusy] = useState(false)
  const act = async (action: 'retry' | 'cancel') => {
    setBusy(true)
    try {
      await guard(() => setChild.mutateAsync([run.id, child.analyzerId, action]))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ListItem
      label={
        <HStack gap={2} vAlign="center">
          <RunStateToken state={child.state} />
          <Text>{child.label}</Text>
        </HStack>
      }
      description={
        <VStack gap={0.5}>
          <Text type="supporting">{[child.summary ?? child.reason, `${child.attempts} ${child.attempts === 1 ? 'attempt' : 'attempts'}`, `updated ${formatDateTime(child.updatedAt)}`].filter(Boolean).join(' · ')}</Text>
          {error && <Banner status="error" title="Not changed" description={error} isDismissable onDismiss={clearError} />}
        </VStack>
      }
      endContent={
        <HStack gap={1}>
          {child.resultHref && (
            <ActionLink href={child.resultHref} label={`${child.label} result for ${run.hash.slice(0, 12)}`}>
              Result
            </ActionLink>
          )}
          {child.retryable && (
            <Button label={`Retry ${child.label} on ${run.hash.slice(0, 12)}`} size="sm" variant="secondary" isLoading={busy} onClick={() => void act('retry')}>
              Retry
            </Button>
          )}
          {child.cancelable && (
            <Button label={`Cancel ${child.label} on ${run.hash.slice(0, 12)}`} size="sm" variant="secondary" isLoading={busy} onClick={() => void act('cancel')}>
              Cancel
            </Button>
          )}
        </HStack>
      }
    />
  )
}

/** Share a finished run's report as a read-only link (#4102). The link carries
 * its own signature and expiry; the record it names can be revoked here. */
function RunShareControl({ run }: { run: WorkbenchRun }) {
  const create = useDataMutation(createRunShareWrite())
  const revoke = useDataMutation(revokeRunShareWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [days, setDays] = useState(7)
  const [link, setLink] = useState<string | null>(null)
  const live = (run.shares ?? []).filter((share) => !share.revokedAt && Date.parse(share.expiresAt) > Date.now())
  const make = () =>
    guard(async () => {
      const made = await create.mutateAsync([run.id, days])
      setLink(`${window.location.origin}/shared/${made.token}`)
    })
  return (
    <Collapsible trigger="Share this report" defaultIsOpen={false}>
      <VStack gap={2}>
        <Text type="supporting">A read-only link to the report: the run's state and each analyzer's summary. Only signed-in users can open it: it lets someone who is signed in but could not otherwise see this run read its report. It shows no samples and no owner, and it stops working when it expires or you revoke it.</Text>
        <NumberInput label="Days until the link expires" value={days} onChange={setDays} isIntegerOnly min={1} max={30} description="1 to 30 days." />
        <HStack gap={2} vAlign="center">
          <Button label={`Create a share link for run ${run.id}`} size="sm" variant="secondary" onClick={() => void make()}>
            Create link
          </Button>
        </HStack>
        {link && <Text type="code">{link}</Text>}
        {link && <Text type="supporting">Copy it now. The link is not shown again.</Text>}
        {live.map((share) => (
          <HStack key={share.id} gap={2} vAlign="center">
            <Text type="supporting">{`Live until ${formatDateTime(share.expiresAt)}`}</Text>
            <Button label={`Revoke share ${share.id}`} size="sm" variant="secondary" onClick={() => void guard(() => revoke.mutateAsync([run.id, share.id]))}>
              Revoke
            </Button>
          </HStack>
        ))}
        {error && <Banner status="error" title="Not changed" description={error} isDismissable onDismiss={clearError} />}
      </VStack>
    </Collapsible>
  )
}

/** The operator's own runs, each with its analyzers' progress: results to
 * open, failures to retry, work still queued to cancel. */
export function WorkbenchRuns({ runs }: { runs: WorkbenchRun[] | undefined }) {
  const isAdmin = useIsAdmin()
  if (!runs)
    return (
      <VStack gap={3} aria-busy>
        {[0, 1, 2].map((i) => (
          <VStack key={i} gap={1.5}>
            <Skeleton width="60%" height={16} />
            <Skeleton width="100%" height={48} />
          </VStack>
        ))}
      </VStack>
    )
  if (!runs.length) return <Text type="supporting">{isAdmin ? 'No runs yet. Start one with New analysis run.' : 'No runs of yours yet. An operator starts analysis runs; their results appear in the analyzer tabs.'}</Text>
  return (
    <VStack gap={4}>
      {runs.map((run) => (
        <VStack key={run.id} gap={1.5}>
          <HStack gap={2} wrap="wrap" vAlign="center">
            <RunStateToken state={run.state} />
            <Text weight="semibold">{run.label}</Text>
            {run.recipeName && <Token size="sm" color="purple" label={run.recipeName} />}
          </HStack>
          <HStack gap={2} wrap="wrap" vAlign="center">
            <EntityLink kind="payload" id={run.hash}>
              <Text type="code">{`${run.hash.slice(0, 16)}…`}</Text>
            </EntityLink>
            <Text type="supporting">{`${run.payloadKind} · started by ${run.owner} · ${formatDateTime(run.createdAt)}`}</Text>
          </HStack>
          <List density="compact" hasDividers>
            {run.children.map((child) => (
              <ChildRow key={child.analyzerId} run={run} child={child} />
            ))}
          </List>
          {isAdmin && (run.state === 'completed' || run.state === 'partial') && <RunShareControl run={run} />}
        </VStack>
      ))}
    </VStack>
  )
}
