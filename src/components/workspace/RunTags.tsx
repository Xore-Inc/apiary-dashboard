// The administrators' tags on a run (APIARY#4399): everyone who may read the
// run sees them. The backend says who may change them (`can_edit`) and checks
// it again on every change.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { runTagsQuery } from '#/data/resources'
import { addRunTagWrite, removeRunTagWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { useDataMutation } from '#/lib/mutation'

export function RunTags({ runId }: { runId: string }) {
  const query = useQuery(runTagsQuery(runId))
  const add = useDataMutation(addRunTagWrite())
  const remove = useDataMutation(removeRunTagWrite())
  // null: the field is closed.
  const [draft, setDraft] = useState<string | null>(null)

  if (query.isPending) return <Skeleton height={24} />
  if (query.isError)
    return (
      <Text type="supporting">{`Tags could not be read: ${describeError(query.error)}`}</Text>
    )
  if (!query.data) return null
  const { tags, can_edit: canEdit, max_label: maxLabel } = query.data
  if (!tags.length && !canEdit) return null

  const submit = () => {
    const label = draft?.trim()
    if (label && !add.isPending)
      add.mutate([runId, label], { onSuccess: () => setDraft(null) })
  }
  const failed = add.error ?? remove.error
  return (
    <VStack gap={1}>
      <HStack gap={1} wrap="wrap" vAlign="center">
        <Text type="supporting">Tags</Text>
        {tags.map((tag) => (
          <Token
            key={tag.id}
            size="sm"
            label={tag.label}
            description={tag.added_by ? `Added by ${tag.added_by}` : undefined}
            onRemove={
              canEdit ? () => remove.mutate([runId, tag.id]) : undefined
            }
          />
        ))}
        {canEdit && draft === null && (
          <Button
            label="Add tag"
            size="sm"
            variant="ghost"
            onClick={() => {
              add.reset()
              setDraft('')
            }}
          />
        )}
      </HStack>
      {canEdit && draft !== null && (
        <HStack gap={1} wrap="wrap" vAlign="end">
          <TextInput
            label="New tag"
            isLabelHidden
            size="sm"
            placeholder={`Up to ${maxLabel} characters`}
            value={draft}
            onChange={setDraft}
            onEnter={submit}
            hasAutoFocus
          />
          <Button
            label="Save"
            size="sm"
            variant="secondary"
            isDisabled={!draft.trim()}
            isLoading={add.isPending}
            onClick={submit}
          />
          <Button
            label="Cancel"
            size="sm"
            variant="ghost"
            onClick={() => setDraft(null)}
          />
        </HStack>
      )}
      {failed ? (
        <Text type="supporting" role="alert">
          {describeError(failed)}
        </Text>
      ) : null}
    </VStack>
  )
}
