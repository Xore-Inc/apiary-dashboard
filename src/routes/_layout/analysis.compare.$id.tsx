import { createFileRoute, notFound } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { List, ListItem } from '@astryxdesign/core/List'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { ConfirmDialog } from '#/components/AppDialog'
import { EntityLink } from '#/components/EntityLink'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { NotFound } from '#/components/NotFound'
import { PageFrame } from '#/components/PageFrame'
import { Pending } from '#/components/Pending'
import { RunDifferences } from '#/components/analyzers/RunDifferences'
import { runStateColor } from '#/components/analyzers/RunStateToken'
import type { RunComparisonWire } from '#/data/contracts/evidence'
import { runComparisonQuery } from '#/data/resources'
import { runState } from '#/data/runState'
import { cancelRunComparisonWrite, setRunChildWrite } from '#/data/writes'
import { formatDateTime } from '#/lib/format'
import { useDataMutation } from '#/lib/mutation'
import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'

/** One sample or address, run twice with two setups (APIARY#4674). */
export const Route = createFileRoute('/_layout/analysis/compare/$id')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const comparison = await ensure(context, runComparisonQuery(params.id))
    if (!comparison) throw notFound()
    return comparison
  },
  notFoundComponent: Missing,
  component: ComparisonPage,
  pendingComponent: ComparisonPage,
})

function Missing() {
  return (
    <NotFound
      title="Comparison"
      description="No comparison of yours has this id, or both of its runs have been deleted."
    />
  )
}

/** The runs move on the host, which nothing tells this page. */
const REFETCH_MS = 5000

type Member = RunComparisonWire['members'][number]

function StateToken({ state, text }: { state: string; text: string }) {
  return (
    <Token
      size="sm"
      color={state === 'waiting' ? 'default' : runStateColor(runState(state))}
      label={text}
    />
  )
}

/** One of the two runs: its own state, whatever became of the other. */
function MemberRun({ member, hash }: { member: Member; hash: string }) {
  const setChild = useDataMutation(setRunChildWrite())
  const { error, guard, clearError } = useGuardedAction()
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Heading level={3}>{member.label}</Heading>
        <StateToken state={member.state} text={member.state_text} />
        {member.children.length > 0 && (
          <ActionLink
            href={`/payloads/${hash}/runs?run=${encodeURIComponent(member.run_id)}`}
            label={`Open the run ${member.label}`}
          >
            Open the run
          </ActionLink>
        )}
      </HStack>
      {member.children.length === 0 && (
        <Text type="supporting">{member.reason}</Text>
      )}
      <List density="compact" hasDividers>
        {member.children.map((child) => (
          <ListItem
            key={child.analyzer_id}
            label={
              <HStack gap={2} vAlign="center">
                <StateToken state={child.state} text={child.state} />
                <Text>{child.display_name}</Text>
              </HStack>
            }
            description={child.summary || child.reason}
            endContent={
              child.retryable ? (
                <Button
                  label={`Retry ${child.display_name} of ${member.label}`}
                  size="sm"
                  variant="secondary"
                  clickAction={async () => {
                    await guard(() =>
                      setChild.mutateAsync([
                        member.run_id,
                        child.analyzer_id,
                        'retry',
                      ]),
                    )
                  }}
                >
                  Retry
                </Button>
              ) : undefined
            }
          />
        ))}
      </List>
      {error && (
        <Banner
          status="error"
          title="Not started again"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
    </VStack>
  )
}

function Cancel({ comparison }: { comparison: RunComparisonWire }) {
  const cancel = useDataMutation(cancelRunComparisonWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [asked, setAsked] = useState(false)
  const outcome = cancel.data?.outcome
  return (
    <>
      {comparison.cancelable && (
        <HStack>
          <Button
            label="Cancel the comparison"
            variant="secondary"
            isLoading={cancel.isPending}
            onClick={() => setAsked(true)}
          />
        </HStack>
      )}
      {outcome && (
        <Banner
          status="info"
          title="Cancelled what had not started"
          description={outcome.map((o) => `${o.label}: ${o.text}.`).join(' ')}
        />
      )}
      {error && (
        <Banner
          status="error"
          title="Not cancelled"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
      <ConfirmDialog
        isOpen={asked}
        onOpenChange={setAsked}
        title="Cancel the comparison?"
        description="A run that has not started is cancelled. One that its sandbox has already taken up goes on to its end."
        cancelLabel="Keep it"
        actionLabel="Cancel the comparison"
        actionVariant="destructive"
        onAction={() => {
          setAsked(false)
          void guard(() => cancel.mutateAsync([comparison.id]))
        }}
      />
    </>
  )
}

function ComparisonPage() {
  const { id } = Route.useParams()
  return useIsAdmin() ? <OneComparison id={id} /> : <Missing />
}

function OneComparison({ id }: { id: string }) {
  const c = usePageQuery(runComparisonQuery(id))
  // The same read, asked again only while something runs.
  useQuery({
    ...runComparisonQuery(id),
    refetchInterval: (query) =>
      query.state.data?.state === 'running' ? REFETCH_MS : false,
  })
  return (
    <PageFrame
      label="Comparison"
      title={<Pending width={280}>{c?.name}</Pending>}
      tokens={c && <StateToken state={c.state} text={c.state_text} />}
      facts={[
        {
          label: 'Target',
          value: c && (
            <EntityLink kind="payload" id={c.payload_sha256}>
              <Text type="code">
                {c.url?.url || `${c.payload_sha256.slice(0, 16)}…`}
              </Text>
            </EntityLink>
          ),
        },
        { label: 'Started by', value: c?.owner },
        { label: 'Submitted', value: c && formatDateTime(c.created_at) },
      ]}
    >
      {c ? <Comparison c={c} /> : <SkeletonPanels />}
    </PageFrame>
  )
}

function Comparison({ c }: { c: RunComparisonWire }) {
  const [a, b] = c.members
  return (
    <VStack gap={5}>
      {c.cancelled_at && (
        <Text type="supporting">{`Cancelled by ${c.cancelled_by}, ${formatDateTime(c.cancelled_at)}.`}</Text>
      )}
      <Cancel comparison={c} />
      {c.members.map((member) => (
        <MemberRun
          key={member.member}
          member={member}
          hash={c.payload_sha256}
        />
      ))}
      <VStack gap={2}>
        <Heading level={3}>Results</Heading>
        <Text type="supporting">
          {c.compare.ready
            ? 'Both runs have a complete result. Open each run above to read them side by side.'
            : c.compare.reason}
        </Text>
      </VStack>
      <VStack gap={2}>
        <Heading level={3}>What differs in the setup</Heading>
        <RunDifferences rows={c.differences} labels={[a.label, b.label]} />
        <Text type="supporting">
          {c.image_note || 'Every other setting is the same in both.'}
        </Text>
      </VStack>
      {c.unchanged.length > 0 && (
        <VStack gap={2}>
          <Heading level={3}>The same in both</Heading>
          <MetadataList>
            {c.unchanged.map((row) => (
              <MetadataListItem key={row.setting} label={row.setting}>
                {row.value}
              </MetadataListItem>
            ))}
          </MetadataList>
        </VStack>
      )}
    </VStack>
  )
}
