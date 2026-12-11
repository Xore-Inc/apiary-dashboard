// Steering a RevDeck run (APIARY#4338 part C): an administrator asks
// follow-up questions, approves or skips the recommended steps, picks how the
// follow-ups run (automatic, manual, hybrid) and sets their budget. Each
// control sends one action; the backend drops it into the Ghidra request spool
// and the analysis worker applies it on its next pass, which queues the turn
// on the GPU queue. Nothing polls: "Read again" asks for the run once more.
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { ChatComposer } from '@astryxdesign/core/Chat'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { useQueryClient } from '@tanstack/react-query'
import type {
  RevDeckAction,
  RevDeckFollowupMode,
  RevDeckRun,
  RevDeckStep,
} from '#/data/types'
import { revDeckActionWrite } from '#/data/writes'
import { revDeckRunQuery } from '#/data/resources'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { describeStep } from './RevDeckConversation'

/** The worker's limits (ghidra-worker.py REVDECK_BUDGET_CAPS, REVDECK_QUESTION_CHARS). */
const CAPS = { turns: [1, 12], seconds: [60, 3600] } as const
const QUESTION_CHARS = 2000

const MODES: Array<{
  value: RevDeckFollowupMode
  label: string
  help: string
}> = [
  {
    value: 'auto',
    label: 'Automatic',
    help: 'Recommended steps run on their own, within the budget.',
  },
  {
    value: 'hybrid',
    label: 'Hybrid',
    help: 'Steps run on their own; your questions and skips take effect on the next turn.',
  },
  {
    value: 'manual',
    label: 'Manual',
    help: 'Nothing runs until you approve a step, ask a question or ask for the verdict.',
  },
]

export function RevDeckControls({ run }: { run: RevDeckRun }) {
  const f = run.followups
  const write = useDataMutation(revDeckActionWrite())
  const queryClient = useQueryClient()
  const { error, guard, clearError } = useGuardedAction()
  const [sent, setSent] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<number | null>(f?.budget.turns || null)
  const [seconds, setSeconds] = useState<number | null>(
    f?.budget.seconds || null,
  )

  const send = async (action: RevDeckAction) => {
    const label = await guard(() =>
      write.mutateAsync([run.sha, run.target, action]),
    )
    if (label) setSent(label)
    return label
  }
  const mode = f?.mode ?? 'auto'
  const busy = write.isPending
  const finished = f?.status === 'done' || f?.status === 'stopped'
  const waitingSteps = (f?.pending ?? []).filter((s) => s.kind !== 'question')
  const waitingQuestions = (f?.pending ?? []).filter(
    (s) => s.kind === 'question',
  )
  const budgetChanged =
    (turns ?? 0) !== (f?.budget.turns ?? 0) ||
    (seconds ?? 0) !== (f?.budget.seconds ?? 0)

  return (
    <VStack gap={4}>
      <HStack gap={3} wrap="wrap" vAlign="end">
        <SegmentedControl
          label="Follow-up mode"
          size="sm"
          value={mode}
          onChange={(value) =>
            void send({ action: 'mode', mode: value as RevDeckFollowupMode })
          }
          isDisabled={busy}
        >
          {MODES.map((m) => (
            <SegmentedControlItem
              key={m.value}
              value={m.value}
              label={m.label}
            />
          ))}
        </SegmentedControl>
        <Text type="supporting">
          {MODES.find((m) => m.value === mode)?.help}
        </Text>
      </HStack>

      <HStack gap={3} wrap="wrap" vAlign="end">
        <NumberInput
          label="Turns"
          size="sm"
          width={120}
          min={CAPS.turns[0]}
          max={CAPS.turns[1]}
          value={turns}
          onChange={setTurns}
          isDisabled={busy}
        />
        <NumberInput
          label="Seconds"
          size="sm"
          width={140}
          min={CAPS.seconds[0]}
          max={CAPS.seconds[1]}
          step={60}
          value={seconds}
          onChange={setSeconds}
          isDisabled={busy}
        />
        <Button
          label="Set budget"
          size="sm"
          variant="secondary"
          isDisabled={busy || !budgetChanged || !turns || !seconds}
          onClick={() =>
            void send({
              action: 'budget',
              budget: {
                turns: clamp(turns, CAPS.turns),
                seconds: clamp(seconds, CAPS.seconds),
              },
            })
          }
        />
        {f && (
          <Text type="supporting">{`Used ${f.used.turns} of ${f.budget.turns} turns, ${f.used.seconds} s of ${f.budget.seconds} s.`}</Text>
        )}
      </HStack>

      {waitingSteps.length > 0 && (
        <VStack gap={2}>
          <Text type="supporting" weight="semibold">
            {mode === 'manual'
              ? 'Recommended steps: approve the ones to run'
              : 'Recommended steps'}
          </Text>
          {waitingSteps.map((step, i) => (
            <StepRow
              key={`${describeStep(step)}-${i}`}
              step={step}
              busy={busy}
              manual={mode === 'manual'}
              onAction={(action) => void send({ action, step })}
            />
          ))}
        </VStack>
      )}

      {waitingQuestions.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" weight="semibold">
            Your questions waiting for a turn
          </Text>
          {waitingQuestions.map((q, i) => (
            <Text key={i}>{q.text}</Text>
          ))}
        </VStack>
      )}

      <ChatComposer
        density="compact"
        elevation="none"
        value={question}
        onChange={(value) => setQuestion(value.slice(0, QUESTION_CHARS))}
        placeholder="Ask RevDeck about this sample: a function, a string, a behavior"
        isDisabled={busy}
        onSubmit={(value) => {
          const text = value.trim()
          if (!text) return
          void send({ action: 'ask', text }).then(
            (label) => label && setQuestion(''),
          )
        }}
      />

      <HStack gap={2} wrap="wrap">
        {mode === 'manual' && (
          <Button
            label="Continue automatically"
            size="sm"
            variant="secondary"
            isDisabled={busy}
            onClick={() => void send({ action: 'continue' })}
          />
        )}
        <Button
          label="Write the verdict now"
          size="sm"
          variant="secondary"
          isDisabled={busy || f?.finishRequested}
          tooltip="Ends the follow-ups with a consolidated verdict from what was found so far"
          onClick={() => void send({ action: 'finish' })}
        />
        <Button
          label="Stop"
          size="sm"
          variant="secondary"
          isDisabled={busy || finished}
          tooltip="Stops the follow-ups; nothing more runs"
          onClick={() => void send({ action: 'stop' })}
        />
        <Button
          label="Read again"
          size="sm"
          variant="ghost"
          onClick={() =>
            void queryClient.invalidateQueries({
              queryKey: revDeckRunQuery(run.sha).queryKey,
            })
          }
        />
      </HStack>

      {sent && (
        <Banner
          status="success"
          title={sent}
          description="The analysis worker picks it up within a minute and queues the turn on the GPU queue."
          isDismissable
          onDismiss={() => setSent(null)}
        />
      )}
      {error && (
        <Banner
          status="error"
          title="Not sent"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}

      {f && f.analystActions.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" weight="semibold">
            What analysts told this run
          </Text>
          {f.analystActions.slice(-10).map((a, i) => (
            <HStack key={i} gap={2} wrap="wrap">
              <Token
                size="sm"
                color={a.ignored ? 'gray' : 'blue'}
                label={a.action}
              />
              <Text type="supporting">
                {[
                  a.actor,
                  a.at,
                  a.text ?? a.mode,
                  a.ignored && `ignored: ${a.ignored}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </HStack>
          ))}
        </VStack>
      )}
    </VStack>
  )
}

function StepRow({
  step,
  busy,
  manual,
  onAction,
}: {
  step: RevDeckStep
  busy: boolean
  manual: boolean
  onAction: (action: 'approve' | 'skip') => void
}) {
  return (
    <HStack gap={2} wrap="wrap" vAlign="center">
      {step.approved && <Token size="sm" color="green" label="Approved" />}
      <Text weight="semibold">{describeStep(step)}</Text>
      {step.why && <Text type="supporting">{step.why}</Text>}
      {manual && !step.approved && (
        <Button
          label="Approve"
          size="sm"
          variant="secondary"
          isDisabled={busy}
          onClick={() => onAction('approve')}
        />
      )}
      <Button
        label="Skip"
        size="sm"
        variant="ghost"
        isDisabled={busy}
        onClick={() => onAction('skip')}
      />
    </HStack>
  )
}

const clamp = (value: number | null, [lo, hi]: readonly [number, number]) =>
  Math.min(hi, Math.max(lo, Math.round(value ?? lo)))
