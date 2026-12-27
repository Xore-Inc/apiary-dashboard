// Where a canarytoken was put (APIARY#4474) and taking it out of service
// (APIARY#4475). The backend words the states and decides what is offered.
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import {
  placeCanarytokenWrite,
  retireCanarytokenWrite,
  unplaceCanarytokenWrite,
} from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { describeError } from '#/lib/actionError'
import { formatDateTime } from '#/lib/format'
import type { CanaryDetail } from '#/data/types'

function Refusal({ error }: { error: unknown }) {
  return error ? (
    <Text type="supporting" role="alert">
      {describeError(error)}
    </Text>
  ) : null
}

export function CanaryPlacements({ detail }: { detail: CanaryDetail }) {
  const { token, placements, categories, actions } = detail
  const place = useDataMutation(placeCanarytokenWrite())
  const unplace = useDataMutation(unplaceCanarytokenWrite())
  // null: the form is closed.
  const [draft, setDraft] = useState<{
    category: string
    label: string
    team: string
  } | null>(null)

  const submit = () => {
    if (!draft?.label.trim()) return
    place.mutate([token.id, draft], { onSuccess: () => setDraft(null) })
  }

  return (
    <VStack gap={2}>
      <Text weight="semibold">Placements</Text>
      {placements.length === 0 && (
        <Text type="supporting">
          Placement unknown: nothing has confirmed where this token was put.
          Creating or downloading it does not.
        </Text>
      )}
      {placements.map((p) => (
        <HStack key={p.id} gap={2} wrap="wrap" vAlign="center">
          <Text weight="semibold">{p.label}</Text>
          <Text type="supporting">{p.about}</Text>
          <Text type="supporting">{formatDateTime(p.confirmedAt)}</Text>
          {p.removedAt ? (
            <Text type="supporting">
              {`removed ${formatDateTime(p.removedAt)} by ${p.removedBy}: ${p.removedWhy}`}
            </Text>
          ) : (
            <Button
              label="Record as removed"
              size="sm"
              variant="ghost"
              isLoading={unplace.isPending && unplace.variables[1] === p.id}
              onClick={() => unplace.mutate([token.id, p.id])}
            />
          )}
        </HStack>
      ))}
      {actions.place && draft === null && (
        <HStack>
          <Button
            label="Confirm a placement"
            size="sm"
            variant="secondary"
            onClick={() => {
              place.reset()
              setDraft({
                category: categories[0]?.value ?? '',
                label: '',
                team: '',
              })
            }}
          />
        </HStack>
      )}
      {draft && (
        <VStack gap={2}>
          <Selector
            label="Kind of place"
            value={draft.category}
            options={categories}
            onChange={(category) => setDraft({ ...draft, category })}
          />
          <TextInput
            label="Short name of the place"
            description="A name such as “finance share”, not a path or an address."
            value={draft.label}
            onChange={(label) => setDraft({ ...draft, label })}
            onEnter={submit}
            hasAutoFocus
          />
          <TextInput
            label="Responsible team"
            value={draft.team}
            onChange={(team) => setDraft({ ...draft, team })}
            onEnter={submit}
          />
          <Text type="supporting">
            This records your word that the token is there, under your account.
          </Text>
          <HStack gap={2}>
            <Button
              label="Confirm placement"
              size="sm"
              isDisabled={!draft.label.trim()}
              isLoading={place.isPending}
              onClick={submit}
            />
            <Button
              label="Cancel"
              size="sm"
              variant="ghost"
              onClick={() => setDraft(null)}
            />
          </HStack>
        </VStack>
      )}
      <Refusal error={place.error ?? unplace.error} />
    </VStack>
  )
}

export function CanaryRetirement({ detail }: { detail: CanaryDetail }) {
  const { token, retirement, actions } = detail
  const retire = useDataMutation(retireCanarytokenWrite())
  // null: not asked yet.
  const [reason, setReason] = useState<string | null>(null)
  const submit = () => {
    if (!reason?.trim()) return
    retire.mutate([token.id, reason.trim()], {
      onSettled: () => setReason(null),
    })
  }

  return (
    <VStack gap={2}>
      <Text weight="semibold">Retirement</Text>
      {retirement ? (
        <VStack gap={1}>
          <Text>{retirement.headline}</Text>
          <Text type="supporting">{retirement.about}</Text>
          {retirement.requestedAt && (
            <Text type="supporting">{`asked ${formatDateTime(retirement.requestedAt)}`}</Text>
          )}
          {retirement.retiredAt && (
            <Text type="supporting">{`retired ${formatDateTime(retirement.retiredAt)}`}</Text>
          )}
          {retirement.attempts.length > 1 &&
            retirement.attempts.map((a) => (
              <Text key={`${a.by}-${a.at}`} type="supporting">
                {`request by ${a.by}, ${formatDateTime(a.at)}`}
              </Text>
            ))}
        </VStack>
      ) : (
        <Text type="supporting">
          In service. Retiring it stops it at the token service, so it can no
          longer fire; its history stays. Copies already placed are not removed.
        </Text>
      )}
      {actions.retire && reason === null && (
        <HStack>
          <Button
            label={actions.recheck ? 'Check again' : 'Retire token'}
            size="sm"
            variant="secondary"
            onClick={() => {
              retire.reset()
              setReason(actions.recheck ? (retirement?.reason ?? '') : '')
            }}
          />
        </HStack>
      )}
      {actions.retire && reason !== null && (
        <VStack gap={2}>
          <TextInput
            label="Why is it retired?"
            value={reason}
            onChange={setReason}
            onEnter={submit}
            hasAutoFocus
          />
          <Text type="supporting">This cannot be undone.</Text>
          <HStack gap={2}>
            <Button
              label="Retire at the token service"
              size="sm"
              variant="destructive"
              isDisabled={!reason.trim()}
              isLoading={retire.isPending}
              onClick={submit}
            />
            <Button
              label="Cancel"
              size="sm"
              variant="ghost"
              onClick={() => setReason(null)}
            />
          </HStack>
        </VStack>
      )}
      {retire.error ? (
        <Text type="supporting" role="alert">
          Not confirmed. The state above says what is known; asking again is
          safe.
        </Text>
      ) : null}
    </VStack>
  )
}
