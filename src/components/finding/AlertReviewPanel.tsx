// Who is looking at the alert and what was decided (APIARY#4709). The backend
// says what the reader may do and whether it asks for a reason; a viewer gets
// the state alone. Only resolving silences the alert, until new evidence.
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ConfirmDialog } from '#/components/AppDialog'
import { Panel } from '#/components/DashboardBlocks'
import type {
  AlertReview,
  AlertReviewChange,
  AlertReviewEntry,
  AlertReviewEvidence,
} from '#/data/contracts/findings'
import { changeAlertReviewWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'

type Action = NonNullable<AlertReview['actions']>[number]

const EVIDENCE_KINDS: { value: AlertReviewEvidence['kind']; label: string }[] =
  [
    { value: 'alert', label: 'Alert key' },
    { value: 'file', label: 'File SHA-256' },
    { value: 'session', label: 'Session id' },
  ]

export function AlertReviewPanel({
  alertKey,
  review,
}: {
  alertKey: string
  review: AlertReview
}) {
  const [asking, setAsking] = useState<{ action: Action; request: string }>()
  return (
    <Panel title="Review">
      <MetadataList label={{ position: 'start', width: 128 }}>
        {[
          <MetadataListItem key="state" label="State">
            <Text>{review.state_label}</Text>
          </MetadataListItem>,
          review.owner ? (
            <MetadataListItem
              key="owner"
              label={review.state === 'resolved' ? 'Resolved by' : 'Held by'}
            >
              <Text wordBreak="break-word">
                {review.owner}
                {review.mine ? ' (you)' : ''}
              </Text>
            </MetadataListItem>
          ) : null,
          review.since_label ? (
            <MetadataListItem key="since" label="Since">
              {review.since_label}
            </MetadataListItem>
          ) : null,
          review.occurrence > 1 ? (
            <MetadataListItem key="occurrence" label="Occurrence">
              {review.occurrence}: new evidence opened it again
            </MetadataListItem>
          ) : null,
        ]}
      </MetadataList>
      {review.quiet && <Text type="supporting">{review.quiet}</Text>}
      {review.actions && (
        <HStack gap={2} wrap="wrap">
          {review.actions.map((action) => (
            <Button
              key={action.action}
              label={action.label}
              size="sm"
              variant="secondary"
              onClick={() =>
                setAsking({ action, request: crypto.randomUUID() })
              }
            />
          ))}
        </HStack>
      )}
      {asking && (
        <ChangeDialog
          alertKey={alertKey}
          review={review}
          action={asking.action}
          request={asking.request}
          onClose={() => setAsking(undefined)}
        />
      )}
      {review.history && review.history.length > 0 && (
        <VStack gap={2}>
          {review.history.map((entry, index) => (
            <HistoryEntry
              key={`${review.history!.length - index}`}
              entry={entry}
            />
          ))}
        </VStack>
      )}
    </Panel>
  )
}

function HistoryEntry({ entry }: { entry: AlertReviewEntry }) {
  return (
    <VStack gap={0.5}>
      <Text type="supporting">
        {entry.at_label} · {entry.by} · {entry.label}
        {entry.previous_owner ? ` from ${entry.previous_owner}` : ''}
        {entry.action === 'assign' ? ` to ${entry.owner}` : ''}
        {entry.occurrence > 1 ? ` · occurrence ${entry.occurrence}` : ''}
      </Text>
      {entry.reason && (
        <Text wordBreak="break-word" maxLines={20}>
          {entry.reason}
        </Text>
      )}
      {entry.follows && (
        <Text type="supporting" wordBreak="break-word">
          Follows the decision of {entry.follows.by}
          {entry.follows.at_label ? `, ${entry.follows.at_label}` : ''}:{' '}
          {entry.follows.reason}
        </Text>
      )}
      {entry.evidence.map((item) => (
        <HStack key={`${item.kind}:${item.id}`} gap={2} wrap="wrap">
          <Text type="supporting">{item.kind}</Text>
          {item.href ? (
            <Link href={item.href} hasUnderline>
              <Text type="code" color="inherit" wordBreak="break-all">
                {item.id}
              </Text>
            </Link>
          ) : (
            <Text type="code" wordBreak="break-all">
              {item.id}
            </Text>
          )}
          {item.note && <Text type="supporting">{item.note}</Text>}
        </HStack>
      ))}
    </VStack>
  )
}

function ChangeDialog({
  alertKey,
  review,
  action,
  request,
  onClose,
}: {
  alertKey: string
  review: AlertReview
  action: Action
  request: string
  onClose: () => void
}) {
  const change = useDataMutation(changeAlertReviewWrite())
  const { error, guard } = useGuardedAction()
  const [reason, setReason] = useState('')
  const [assignee, setAssignee] = useState('')
  const [kind, setKind] = useState<AlertReviewEvidence['kind']>('alert')
  const [reference, setReference] = useState('')
  const [attempted, setAttempted] = useState(false)
  const needsReason = action.reason_required && !reason.trim()
  const needsAssignee = action.action === 'assign' && !assignee
  const send = async () => {
    setAttempted(true)
    if (needsReason || needsAssignee) return
    const body: AlertReviewChange = {
      action: action.action,
      revision: review.revision ?? 0,
      request,
      reason: reason.trim(),
      ...(action.action === 'assign' ? { assignee } : {}),
      ...(reference.trim()
        ? { evidence: [{ kind, id: reference.trim() }] }
        : {}),
    }
    await guard(async () => {
      await change.mutateAsync([alertKey, body])
      onClose()
    })
  }
  return (
    <ConfirmDialog
      isOpen
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={action.label}
      actionLabel={action.label}
      isActionLoading={change.isPending}
      onAction={send}
      description={
        <FormLayout>
          {action.action === 'assign' && (
            <Selector
              label="Administrator"
              value={assignee}
              onChange={setAssignee}
              options={(review.assignees ?? []).map((who) => ({
                value: who.subject,
                label: who.username,
              }))}
              status={
                attempted && needsAssignee
                  ? { type: 'error', message: 'Choose who gets it.' }
                  : undefined
              }
            />
          )}
          <TextArea
            label="Reason"
            isRequired={action.reason_required}
            isOptional={!action.reason_required}
            rows={3}
            value={reason}
            onChange={setReason}
            status={
              attempted && needsReason
                ? { type: 'error', message: 'A reason is needed.' }
                : undefined
            }
          />
          <Selector
            label="Reference"
            value={kind}
            onChange={(value) => setKind(value as AlertReviewEvidence['kind'])}
            options={EVIDENCE_KINDS}
          />
          <TextInput
            label="Reference id"
            isOptional
            value={reference}
            onChange={setReference}
          />
          {error && (
            <FieldStatus type="error" variant="detached" message={error} />
          )}
        </FormLayout>
      }
    />
  )
}
