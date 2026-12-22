// A RevDeck run as the conversation it was (APIARY#4173): the system prompt,
// the dashboard's request, the model's turns with every tool call (arguments
// and result, collapsed until opened), the automatic follow-up turns that ran
// the steps it recommended, and the closing verdict. Laid out with Astryx's
// chat components the way its ai-chat template lays out a chat; model text is
// Markdown through SafeMarkdown, tool output is code. A long output shows its
// first part and loads the rest on demand from the run's transcript artifact:
// cut for size, never dropped.
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Avatar } from '@astryxdesign/core/Avatar'
import { Button } from '@astryxdesign/core/Button'
import {
  ChatMessage,
  ChatMessageBubble,
  ChatMessageList,
  ChatMessageMetadata,
  ChatSystemMessage,
  ChatToolCalls,
} from '@astryxdesign/core/Chat'
import type { ChatToolCallItem } from '@astryxdesign/core/Chat'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { revDeckOutputQuery } from '#/data/resources'
import type {
  RevDeckMessage,
  RevDeckRun,
  RevDeckStep,
  RevDeckToolCall,
} from '#/data/types'
import { formatClock, formatDateTime } from '#/lib/format'
import { useIsAdmin } from '#/lib/session'
import { SafeMarkdown } from './SafeMarkdown'

const duration = (ms: number) =>
  ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`
const number = new Intl.NumberFormat('en')

/** JSON pretty-printed (the worker already does; older text is re-indented here), anything else as text. */
function asCode(text: string): { code: string; language?: string } {
  const trimmed = text.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return {
        code: JSON.stringify(JSON.parse(trimmed), null, 2),
        language: 'json',
      }
    } catch {
      return { code: text, language: 'json' }
    }
  }
  return { code: text }
}

export const describeStep = (step: RevDeckStep): string =>
  `${step.tool}${step.function ? ` on ${step.function}` : ''}${step.args ? ` ${JSON.stringify(step.args)}` : ''}`

/** The whole output, fetched when asked for: admins only, like every run artifact (APIARY#3976). */
function FullOutput({
  run,
  outputRef,
  chars,
}: {
  run: RevDeckRun
  outputRef: string
  chars?: number
}) {
  const [asked, setAsked] = useState(false)
  const admin = useIsAdmin()
  const artifact = run.artifact
  const { data, isError } = useQuery({
    ...revDeckOutputQuery(run.sha, artifact?.filename ?? '', outputRef),
    enabled: asked && Boolean(artifact) && admin,
  })
  const total = chars
    ? `${number.format(chars)} characters`
    : 'the whole output'
  if (!artifact)
    return (
      <Text type="supporting">{`Cut for size; ${total} were recorded, but this run names no artifact.`}</Text>
    )
  if (!admin)
    return (
      <Text type="supporting">{`Cut for size (${total} in all). The whole output is a run artifact, which only an admin can open.`}</Text>
    )
  if (!asked)
    return (
      <Button
        label={`Show all ${total}`}
        size="sm"
        variant="secondary"
        onClick={() => setAsked(true)}
      />
    )
  if (isError)
    return (
      <Text type="supporting">
        The whole output failed to load. The preview above is all this page has.
      </Text>
    )
  if (data === undefined) return <Skeleton height={120} />
  if (data === null)
    return (
      <Text type="supporting">
        The transcript artifact no longer holds this output.
      </Text>
    )
  return <CodeBlock isWrapped {...asCode(data)} maxHeight={480} />
}

function callDetail(run: RevDeckRun, call: RevDeckToolCall) {
  const cut =
    Boolean(call.outputRef) ||
    (call.outputChars !== undefined && call.outputChars > call.output.length)
  return (
    <VStack gap={2}>
      <Text type="supporting" weight="semibold">
        Arguments
      </Text>
      <CodeBlock isWrapped {...asCode(call.input)} maxHeight={200} />
      <Text type="supporting" weight="semibold">
        {cut && call.outputChars
          ? `Result · first ${number.format(call.output.length)} of ${number.format(call.outputChars)} characters`
          : 'Result'}
      </Text>
      {call.output ? (
        <CodeBlock isWrapped {...asCode(call.output)} maxHeight={320} />
      ) : (
        <Text type="supporting">No result was recorded.</Text>
      )}
      {cut && call.outputRef && (
        <FullOutput
          run={run}
          outputRef={call.outputRef}
          chars={call.outputChars}
        />
      )}
    </VStack>
  )
}

function toolCalls(
  run: RevDeckRun,
  calls: RevDeckToolCall[],
): ChatToolCallItem[] {
  return calls.map((call, i) => ({
    key: `${i}-${call.tool}`,
    name: call.tool,
    target:
      call.input === '{}'
        ? undefined
        : call.input.replace(/\s+/g, ' ').slice(0, 80),
    status: call.status ?? (call.error ? 'error' : 'complete'),
    duration: call.durationMs ? duration(call.durationMs) : undefined,
    node: call.actor === 'worker' ? 'APIARY' : undefined,
    errorMessage: call.error,
    resultDetail: callDetail(run, call),
  }))
}

function StepTokens({ steps }: { steps: RevDeckStep[] }) {
  return (
    <VStack gap={1}>
      <Text type="supporting" weight="semibold">
        Recommended next steps
      </Text>
      <HStack gap={1} wrap="wrap">
        {steps.map((step, i) => (
          <Tooltip key={i} content={step.why}>
            <Token size="sm" color="blue" label={describeStep(step)} />
          </Tooltip>
        ))}
      </HStack>
    </VStack>
  )
}

function followupLabel(message: RevDeckMessage): string {
  const f = message.followup
  if (!f) return ''
  if (f.kind === 'synthesis')
    return `Automatic follow-up ${f.index} · consolidated verdict`
  const step = f.step ? describeStep(f.step) : 'recommended step'
  return `Automatic follow-up ${f.index} · ${step}${f.resolvedFunction && f.resolvedFunction !== f.step?.function ? ` (${f.resolvedFunction})` : ''}`
}

function Turn({ run, message }: { run: RevDeckRun; message: RevDeckMessage }) {
  if (message.role === 'user') {
    return (
      <>
        {message.followup && (
          <ChatSystemMessage variant="divider">
            {followupLabel(message)}
          </ChatSystemMessage>
        )}
        <ChatMessage sender="user">
          <ChatMessageBubble
            metadata={
              <ChatMessageMetadata
                timestamp={message.at ? formatClock(message.at) : undefined}
                footer={
                  <Text type="supporting">
                    {message.followup ? 'APIARY worker' : 'Dashboard'}
                  </Text>
                }
              />
            }
          >
            <SafeMarkdown>{message.text}</SafeMarkdown>
          </ChatMessageBubble>
        </ChatMessage>
      </>
    )
  }
  if (message.actor === 'worker') {
    return (
      <ChatSystemMessage>
        <VStack gap={1}>
          <Text type="supporting">
            APIARY worker, read-only: resolved the function the step named and
            checked it was decompiled exactly.
          </Text>
          {message.toolCalls && (
            <ChatToolCalls calls={toolCalls(run, message.toolCalls)} />
          )}
        </VStack>
      </ChatSystemMessage>
    )
  }
  return (
    <ChatMessage
      sender="assistant"
      avatar={<Avatar name="RevDeck" size="md" />}
    >
      {message.text && (
        <ChatMessageBubble variant="ghost">
          <SafeMarkdown>{message.text}</SafeMarkdown>
          {message.textRef && (
            <Text type="supporting">
              The message was longer; the rest is in the run's transcript
              artifact.
            </Text>
          )}
        </ChatMessageBubble>
      )}
      {message.toolCalls && message.toolCalls.length > 0 && (
        <ChatToolCalls
          calls={toolCalls(run, message.toolCalls)}
          defaultIsExpanded={message.toolCalls.some(
            (c) => c.status === 'error',
          )}
        />
      )}
      {message.final && message.nextSteps && message.nextSteps.length > 0 && (
        <StepTokens steps={message.nextSteps} />
      )}
      <ChatMessageMetadata
        timestamp={message.at ? formatClock(message.at) : undefined}
      />
    </ChatMessage>
  )
}

export function RevDeckConversation({ run }: { run: RevDeckRun }) {
  const turns = run.transcript.filter((m) => m.role !== 'system')
  const legacySystem = run.transcript.find((m) => m.role === 'system')?.text
  const systemPrompt = run.systemPrompt ?? legacySystem
  return (
    <ChatMessageList density="compact">
      <ChatSystemMessage variant="divider">
        {formatDateTime(turns.at(0)?.at || run.at)}
      </ChatSystemMessage>
      {systemPrompt && (
        <ChatSystemMessage>
          <Collapsible
            trigger={
              <Text
                type="supporting"
                weight="semibold"
              >{`System prompt · ${run.workflow}`}</Text>
            }
            defaultIsOpen={false}
          >
            <CodeBlock isWrapped code={systemPrompt} maxHeight={320} />
          </Collapsible>
        </ChatSystemMessage>
      )}
      {turns.length === 0 && run.summary && (
        <>
          <ChatSystemMessage>
            This run was recorded before Rev·Deck transcripts were kept; only
            its answer is on record.
          </ChatSystemMessage>
          <ChatMessage
            sender="assistant"
            avatar={<Avatar name="RevDeck" size="md" />}
          >
            <ChatMessageBubble variant="ghost">
              <SafeMarkdown>{run.initialAnswer ?? run.summary}</SafeMarkdown>
            </ChatMessageBubble>
          </ChatMessage>
        </>
      )}
      {turns.map((message, i) => (
        <Turn key={i} run={run} message={message} />
      ))}
      {run.followups &&
        ['pending', 'queued', 'running'].includes(run.followups.status) && (
          <ChatSystemMessage>{`Follow-up turns are ${run.followups.status === 'running' ? 'running' : 'queued on the GPU'}; this conversation grows as each one finishes.`}</ChatSystemMessage>
        )}
      {run.status === 'failed' && (
        <ChatSystemMessage>{`The run stopped: ${run.error ?? 'no reason recorded'}.`}</ChatSystemMessage>
      )}
    </ChatMessageList>
  )
}
