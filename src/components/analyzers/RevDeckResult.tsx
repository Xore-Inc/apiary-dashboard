import { Tooltip } from '@astryxdesign/core/Tooltip'
import { ActionLink } from '#/components/ActionLink'
import { Banner } from '@astryxdesign/core/Banner'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { RunStateToken } from './RunStateToken'
import { Panel } from '../DashboardBlocks'
import type { RevDeckRun } from '#/data/types'
import { AnalyzerSection } from './AnalyzerSection'
import type { RevDeckSection } from './sections'

import { formatDateTime } from '#/lib/format'
import { EntityLink } from '../EntityLink'
import { AiGenerated } from '../AiGenerated'
import { RevDeckConversation } from './RevDeckConversation'
import { RevDeckFollowupsSummary } from './RevDeckFollowups'
import { RevDeckControls } from './RevDeckControls'
import { useIsAdmin } from '#/lib/session'
import { SafeMarkdown } from './SafeMarkdown'
import { Collapsible } from '@astryxdesign/core/Collapsible'

export function RevDeckResult({
  run,
  section,
}: {
  run: RevDeckRun
  section: RevDeckSection
}) {
  return (
    <AnalyzerSection
      title="RevDeck result"
      description="One binary's reverse-engineering walkthrough: a bounded, tool-calling model loop against the Ghidra service."
      actions={<RunStateToken state={run.status} />}
    >
      <VStack gap={5}>
        <HStack gap={3} wrap="wrap">
          <EntityLink kind="payload" id={run.sha}>
            <Text type="code">{`${run.sha.slice(0, 24)}…`}</Text>
          </EntityLink>
          <ActionLink href={`/ghidra/${run.sha}`}>Ghidra result</ActionLink>
          <Text type="supporting">{`${formatDateTime(run.at)} · workflow ${run.workflow} · ${run.toolCalls ?? run.steps.length} tool calls`}</Text>
          {run.profile && (
            <Tooltip content={run.profile.reasons.join('; ')}>
              <Token
                size="sm"
                color="blue"
                label={`Profile: ${run.profile.title}${run.profile.auto ? '' : ' (chosen by an analyst)'}`}
              />
            </Tooltip>
          )}
        </HStack>
        {run.status === 'failed' && (
          <Banner
            status="error"
            title="This run did not complete"
            description={run.error}
          />
        )}
        {section === 'verdict' ? (
          <RevDeckVerdict run={run} />
        ) : section === 'steps' ? (
          <RevDeckSteps run={run} />
        ) : (
          <Panel
            title="Conversation"
            action={
              <Text type="supporting">{`${run.transcript.length} messages · ${run.transcript.reduce((n, m) => n + (m.toolCalls?.length ?? 0), 0)} tool calls`}</Text>
            }
          >
            <RevDeckConversation run={run} />
          </Panel>
        )}
      </VStack>
    </AnalyzerSection>
  )
}

/** What the run concluded, what it cites, and its raw record. */
function RevDeckVerdict({ run }: { run: RevDeckRun }) {
  const steps = run.followups?.steps.filter((s) => s.kind === 'step').length
  return (
    <>
      {run.status === 'partial' && (
        <Banner
          status="warning"
          title="The step budget ran out"
          description="RevDeck wrote a forced best-effort answer after its last step. Read it as partial."
        />
      )}
      {run.status !== 'failed' && (
        <Panel title="Workflow verdict" action={<AiGenerated />}>
          <VStack gap={2}>
            <HStack gap={2} wrap="wrap">
              {run.verdict && <Text weight="semibold">{run.verdict}</Text>}
              {run.initialAnswer && steps !== undefined && (
                <Text type="supporting">{`Consolidated after ${steps} automatic follow-up steps`}</Text>
              )}
            </HStack>
            <SafeMarkdown headingLevelStart={3}>{run.summary}</SafeMarkdown>
            {run.initialAnswer && (
              <Collapsible
                trigger={
                  <Text type="supporting" weight="semibold">
                    First answer, before the follow-ups
                  </Text>
                }
                defaultIsOpen={false}
              >
                <SafeMarkdown>{run.initialAnswer}</SafeMarkdown>
              </Collapsible>
            )}
          </VStack>
        </Panel>
      )}
      {run.status !== 'failed' && (
        <Panel title="Citations">
          <HStack gap={1} wrap="wrap">
            {run.citations.valid.map((c) => (
              <Token key={c} size="sm" color="green" label={c} />
            ))}
          </HStack>
          {run.citations.invalid.length > 0 && (
            <VStack gap={1}>
              <Text type="supporting">
                Cited by the model but not found in the analysis:
              </Text>
              <HStack gap={1} wrap="wrap">
                {run.citations.invalid.map((c) => (
                  <Token key={c} size="sm" color="red" label={c} />
                ))}
              </HStack>
            </VStack>
          )}
        </Panel>
      )}
      <Panel title="Raw record">
        <Collapsible
          trigger={
            <Text type="supporting">The run as the dashboard read it</Text>
          }
          defaultIsOpen={false}
        >
          <CodeBlock
            isWrapped
            code={JSON.stringify(run, null, 2)}
            language="json"
            maxHeight={360}
          />
        </Collapsible>
      </Panel>
    </>
  )
}

/** The follow-up steps, and an administrator's controls over them. */
function RevDeckSteps({ run }: { run: RevDeckRun }) {
  const isAdmin = useIsAdmin()
  const followups =
    run.status !== 'failed' && run.followups?.status !== 'none'
      ? run.followups
      : undefined
  const steers =
    isAdmin && !['failed', 'running', 'queued'].includes(run.status)
  return (
    <>
      {followups ? (
        <Panel title="Next steps">
          <RevDeckFollowupsSummary followups={followups} />
        </Panel>
      ) : (
        <Text type="supporting">This run has no follow-up steps.</Text>
      )}
      {steers && (
        <Panel title="Steer this run">
          <RevDeckControls run={run} />
        </Panel>
      )}
    </>
  )
}
