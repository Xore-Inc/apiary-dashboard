import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { List, ListItem } from '@astryxdesign/core/List'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import {
  createRunShareWrite,
  revokeRunShareWrite,
  setRunChildWrite,
} from '#/data/writes'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Card } from '@astryxdesign/core/Card'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useQuery } from '@tanstack/react-query'
import { runShareAccessQuery } from '#/data/resources'
import { useDataMutation } from '#/lib/mutation'
import type {
  RunShareRecord,
  SandboxRunOptions,
  WorkbenchRun,
  WorkbenchRunChild,
} from '#/data/types'
import { networkSummary } from '#/lib/networkModes'
import { formatDateTime } from '#/lib/format'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin } from '#/lib/session'
import { RunStateToken } from './RunStateToken'
import { isTerminalRunState } from '#/data/runState'
import { isLiveWatchable, liveHref } from '#/lib/liveView'
import { ActionLink } from '../ActionLink'
import { EntityLink } from '../EntityLink'

/** What a run's banner says once queued: a new run, or the identical one
 * (same owner, sample, analyzers and options) that the backend reused, still
 * in flight or already finished. */
export function queuedMessage({
  run,
  reused,
}: {
  run: WorkbenchRun
  reused: boolean
}): { title: string; description: string } {
  const what = `${run.recipeName ?? run.children.map((c) => c.label).join(', ')} on ${run.hash.slice(0, 12)}…`
  if (!reused) return { title: `Run ${run.id} queued`, description: what }
  return isTerminalRunState(run.state)
    ? {
        title: `An identical run already exists (${run.id})`,
        description: `Nothing new was queued; its results are on that run. ${what}`,
      }
    : {
        title: `An identical run is already in flight (${run.id})`,
        description: `Nothing new was queued; follow that one. ${what}`,
      }
}

/** The run options a sandbox child was submitted with, in one line: what the run report lists beside the analyzer. */
export function runOptionsLine(o: SandboxRunOptions): string {
  const parts = [
    `${o.durationSeconds} s run`,
    `starts in ${o.startLocation}`,
    `network ${networkSummary(o)}`,
  ]
  if (o.commandLine) parts.push(`arguments “${o.commandLine}”`)
  if (o.changeExtension) parts.push('extension fixed')
  if (o.hideSource) parts.push('source hidden')
  if (o.elevate) parts.push('elevated')
  if (o.interactivity === 'live') parts.push('analyst control')
  else if (o.interactivity && o.interactivity !== 'default')
    parts.push(`interaction ${o.interactivity}`)
  if (o.liveVideo) parts.push('live video')
  return parts.join(', ')
}

function ChildRow({
  run,
  child,
}: {
  run: WorkbenchRun
  child: WorkbenchRunChild
}) {
  const admin = useIsAdmin()
  const setChild = useDataMutation(setRunChildWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [busy, setBusy] = useState(false)
  const act = async (action: 'retry' | 'cancel') => {
    setBusy(true)
    try {
      await guard(() =>
        setChild.mutateAsync([run.id, child.analyzerId, action]),
      )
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
          <Text type="supporting">
            {[
              child.summary ?? child.reason,
              child.runOptions ? runOptionsLine(child.runOptions) : '',
              child.limits ? `${child.limits.timeoutSeconds} s limit` : '',
              `${child.attempts} ${child.attempts === 1 ? 'attempt' : 'attempts'}`,
              `updated ${formatDateTime(child.updatedAt)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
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
      }
      endContent={
        <HStack gap={1}>
          {admin && isLiveWatchable(child) && child.analyzerWire && (
            <ActionLink
              href={liveHref(run.id, child.analyzerWire)}
              label={`Watch ${child.label} on ${run.hash.slice(0, 12)} live`}
            >
              Watch live
            </ActionLink>
          )}
          {child.resultHref && (
            <ActionLink
              href={child.resultHref}
              label={`Result for ${child.label} ${run.hash.slice(0, 12)}`}
            >
              Result
            </ActionLink>
          )}
          {child.retryable && (
            <Button
              label={`Retry ${child.label} on ${run.hash.slice(0, 12)}`}
              size="sm"
              variant="secondary"
              isLoading={busy}
              onClick={() => void act('retry')}
            >
              Retry
            </Button>
          )}
          {child.cancelable && (
            <Button
              label={`Cancel ${child.label} on ${run.hash.slice(0, 12)}`}
              size="sm"
              variant="secondary"
              isLoading={busy}
              onClick={() => void act('cancel')}
            >
              Cancel
            </Button>
          )}
        </HStack>
      }
    />
  )
}

/** Share a finished run's report as read-only links (#4102). A run carries
 * several links, each with its own expiry, label and access code. A link opens
 * for any signed-in user, or for a visitor with its access code; the code is
 * shown once, here, beside the link, so it can be passed on separately. */
function RunShareControl({ run }: { run: WorkbenchRun }) {
  const create = useDataMutation(createRunShareWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [days, setDays] = useState(7)
  const [label, setLabel] = useState('')
  const [made, setMade] = useState<{
    link: string
    code: string | null
    label: string
  } | null>(null)
  const shares = [...(run.shares ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )
  const make = () =>
    guard(async () => {
      const share = await create.mutateAsync([run.id, days, label.trim()])
      setMade({
        link: `${window.location.origin}/shared/${share.token}`,
        code: share.code,
        label: share.label,
      })
      setLabel('')
    })
  return (
    <Collapsible
      trigger={`Shared links${shares.length ? ` (${shares.length})` : ''}`}
      defaultIsOpen={false}
    >
      <VStack gap={3}>
        <Text type="supporting">
          A read-only link to the report: the run's state and each analyzer's
          summary, no samples and no owner. A signed-in user opens it as it is;
          anyone else needs its access code. It stops working when it expires or
          you revoke it; five wrong codes lock it for code holders. An
          administrator may share any account's run: the link names who made it,
          and the run's owner sees it here with its access log.
        </Text>
        <TextInput
          label="Label (optional)"
          description="For whom the link is, e.g. for vendor X. Shown here only."
          value={label}
          onChange={(v) => setLabel(v.slice(0, 80))}
          width="100%"
        />
        <NumberInput
          label="Days until the link expires"
          value={days}
          onChange={setDays}
          isIntegerOnly
          min={1}
          max={30}
          description="1 to 30 days."
        />
        <HStack gap={2} vAlign="center">
          <Button
            label={`Create a share link for run ${run.id}`}
            size="sm"
            variant="secondary"
            onClick={() => void make()}
          >
            Create link
          </Button>
        </HStack>
        {made && (
          <Card variant="muted" padding={3}>
            <VStack gap={1.5}>
              {made.label && <Text weight="semibold">{made.label}</Text>}
              <Text type="label">Link</Text>
              <Text type="code">{made.link}</Text>
              <Text type="label">Access code</Text>
              {made.code ? (
                <Text type="code">{made.code}</Text>
              ) : (
                <Text type="supporting">
                  No access code could be issued: the link opens for signed-in
                  users only.
                </Text>
              )}
              <Text type="supporting">
                Copy both now: neither is shown again. Send the code separately
                from the link.
              </Text>
            </VStack>
          </Card>
        )}
        {shares.length > 0 && (
          <List density="compact" hasDividers>
            {shares.map((share) => (
              <ListItem
                key={share.id}
                label={<ShareRow run={run} share={share} />}
              />
            ))}
          </List>
        )}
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
    </Collapsible>
  )
}

const shareState = (share: RunShareRecord): 'revoked' | 'expired' | 'live' =>
  share.revokedAt
    ? 'revoked'
    : Date.parse(share.expiresAt) > Date.now()
      ? 'live'
      : 'expired'

/** One link: its label, state and expiry, its access counts and log on demand, and revoke. */
function ShareRow({
  run,
  share,
}: {
  run: WorkbenchRun
  share: RunShareRecord
}) {
  const revoke = useDataMutation(revokeRunShareWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [open, setOpen] = useState(false)
  const state = shareState(share)
  const access = useQuery({
    ...runShareAccessQuery(run.id, share.id),
    enabled: open,
  })
  const name = share.label || `Link ${share.id.slice(-6)}`
  return (
    <VStack gap={1.5}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Text weight="semibold">{name}</Text>
        <Token
          size="sm"
          color={state === 'live' ? 'green' : 'gray'}
          label={state}
        />
        <Text type="supporting">
          {state === 'revoked'
            ? `Revoked ${formatDateTime(share.revokedAt ?? '')}${share.revokedBy ? ` by ${share.revokedBy}` : ''}`
            : `${state === 'live' ? 'Live until' : 'Expired'} ${formatDateTime(share.expiresAt)}`}
        </Text>
        {share.createdBy && share.createdBy !== run.owner && (
          <Text type="supporting">{`Created by ${share.createdBy}`}</Text>
        )}
        {state === 'live' && (
          <Button
            label={`Revoke share ${share.id}`}
            size="sm"
            variant="secondary"
            onClick={() =>
              void guard(() => revoke.mutateAsync([run.id, share.id]))
            }
          >
            Revoke
          </Button>
        )}
      </HStack>
      <Collapsible
        trigger={`Access log for ${name}`}
        isOpen={open}
        onOpenChange={setOpen}
      >
        {access.isPending ? (
          <Text type="supporting">Loading the access log…</Text>
        ) : access.isError || !access.data ? (
          <Text type="supporting">The access log could not be read.</Text>
        ) : (
          <VStack gap={1.5}>
            <Text type="supporting">{`${access.data.views} opened · last ${access.data.lastAccessAt ? formatDateTime(access.data.lastAccessAt) : 'never'} · ${access.data.failedAttempts} wrong code${access.data.failedAttempts === 1 ? '' : 's'}${access.data.lockedAt ? ` · locked ${formatDateTime(access.data.lockedAt)}` : ''}`}</Text>
            {access.data.entries.length === 0 ? (
              <Text type="supporting">Nobody has opened this link yet.</Text>
            ) : (
              <List
                density="compact"
                hasDividers
                aria-label={`Access log entries for ${name}`}
              >
                {access.data.entries.map((entry, i) => (
                  <ListItem
                    key={`${entry.at}-${i}`}
                    label={`${formatDateTime(entry.at)} · ${entry.via === 'user' ? entry.user || 'signed-in user' : 'code holder'} · ${entry.outcome === 'ok' ? 'opened' : entry.outcome === 'locked' ? 'refused (locked)' : 'wrong code'}`}
                    description={`${entry.client} · ${entry.userAgent || 'no user agent'}`}
                  />
                ))}
              </List>
            )}
          </VStack>
        )}
      </Collapsible>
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
  if (!runs.length)
    return (
      <Text type="supporting">
        {isAdmin
          ? 'No runs yet. Start one with New analysis run.'
          : 'No runs of yours yet. An operator starts analysis runs; their results appear in the analyzer tabs.'}
      </Text>
    )
  return (
    <VStack gap={4}>
      {runs.map((run) => (
        <VStack key={run.id} gap={1.5}>
          <HStack gap={2} wrap="wrap" vAlign="center">
            <RunStateToken state={run.state} />
            <Text weight="semibold">{run.label}</Text>
            {run.recipeName && (
              <Token size="sm" color="purple" label={run.recipeName} />
            )}
            <Token
              size="sm"
              label={run.visibility === 'team' ? 'Team' : 'Only me'}
            />
            {run.expiresAt && (
              <Token
                size="sm"
                label={`Deleted ${formatDateTime(run.expiresAt)}`}
              />
            )}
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
          {isAdmin &&
            (run.state === 'completed' || run.state === 'partial') && (
              <RunShareControl run={run} />
            )}
        </VStack>
      ))}
    </VStack>
  )
}
