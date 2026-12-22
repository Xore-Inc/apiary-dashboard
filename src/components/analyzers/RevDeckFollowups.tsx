// The automatic follow-ups of a RevDeck run (APIARY#4173): the steps its first
// answer recommended, which ran, what each found, the budget they spent and
// why they stopped. The conversation below shows each turn in full.
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import type { RevDeckFollowups, RevDeckStep } from '#/data/types'
import { describeStep } from './RevDeckConversation'
import { SafeMarkdown } from './SafeMarkdown'

const STATUS: Record<
  RevDeckFollowups['status'],
  { label: string; color: 'green' | 'blue' | 'orange' | 'gray' | 'red' }
> = {
  pending: { label: 'Queued', color: 'blue' },
  queued: { label: 'Queued', color: 'blue' },
  running: { label: 'Running', color: 'blue' },
  awaiting: { label: 'Waiting for the analyst', color: 'orange' },
  done: { label: 'Finished', color: 'green' },
  stopped: { label: 'Stopped', color: 'orange' },
  none: { label: 'Nothing recommended', color: 'gray' },
  disabled: { label: 'Switched off', color: 'gray' },
  unknown: { label: 'Unknown', color: 'gray' },
}

/** A recommended step, or an analyst's question by its text. */
const stepLabel = (step: RevDeckStep) =>
  step.kind === 'question' ? `Question: ${step.text ?? ''}` : describeStep(step)

const MODE: Record<RevDeckFollowups['mode'], string> = {
  auto: 'Automatic',
  hybrid: 'Hybrid',
  manual: 'Manual',
}

export function RevDeckFollowupsSummary({
  followups,
}: {
  followups: RevDeckFollowups
}) {
  const status = STATUS[followups.status]
  const steps = followups.steps.filter((s) => s.kind !== 'synthesis')
  return (
    <VStack gap={3}>
      <MetadataList columns={2}>
        <MetadataListItem label="Status">
          <Token size="sm" color={status.color} label={status.label} />
        </MetadataListItem>
        <MetadataListItem label="Mode">{MODE[followups.mode]}</MetadataListItem>
        <MetadataListItem label="Turns">{`${followups.used.turns} of ${followups.budget.turns}`}</MetadataListItem>
        <MetadataListItem label="Estimated tokens">{`${followups.used.tokens.toLocaleString('en')} of ${followups.budget.tokens.toLocaleString('en')}`}</MetadataListItem>
        <MetadataListItem label="Run time">{`${followups.used.seconds} s of ${followups.budget.seconds} s`}</MetadataListItem>
      </MetadataList>
      {followups.stopReason && (
        <Text type="supporting">{followups.stopReason}</Text>
      )}
      {steps.map((s) => (
        <Collapsible
          key={s.index}
          defaultIsOpen={false}
          trigger={
            <HStack gap={2} wrap="wrap">
              <Token
                size="sm"
                color={s.status === 'completed' ? 'green' : 'red'}
                label={
                  s.status !== 'completed'
                    ? 'Failed'
                    : s.kind === 'question'
                      ? 'Answered'
                      : 'Ran'
                }
              />
              <Text weight="semibold">{`${s.index}. ${s.kind === 'question' ? `Question: ${s.step.text ?? ''}` : describeStep(s.step)}`}</Text>
              {s.resolvedFunction && s.resolvedFunction !== s.step.function && (
                <Text type="supporting">{`resolved to ${s.resolvedFunction}`}</Text>
              )}
              <Text type="supporting">{`${s.toolCalls} tool calls · ${s.seconds} s`}</Text>
            </HStack>
          }
        >
          <VStack gap={2}>
            {s.step.why && (
              <Text type="supporting">{`Why: ${s.step.why}`}</Text>
            )}
            {s.finding ? (
              <SafeMarkdown>{s.finding}</SafeMarkdown>
            ) : (
              <Text type="supporting">No finding was recorded.</Text>
            )}
          </VStack>
        </Collapsible>
      ))}
      {followups.pending.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" weight="semibold">
            Waiting to run
          </Text>
          <HStack gap={1} wrap="wrap">
            {followups.pending.map((step, i) => (
              <Tooltip key={i} content={step.why}>
                <Token size="sm" color="blue" label={stepLabel(step)} />
              </Tooltip>
            ))}
          </HStack>
        </VStack>
      )}
      {followups.notRun.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" weight="semibold">
            Recommended but not run
          </Text>
          <HStack gap={1} wrap="wrap">
            {followups.notRun.map((step, i) => (
              <Tooltip key={i} content={step.why}>
                <Token size="sm" color="gray" label={stepLabel(step)} />
              </Tooltip>
            ))}
          </HStack>
        </VStack>
      )}
    </VStack>
  )
}
