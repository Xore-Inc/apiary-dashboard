/**
 * Follow finished runs (#728, APIARY#4705): what to follow, then what that
 * means before it is saved. The backend words the filter, says when it starts
 * and counts how many runs would fit it today. Also changes a filter.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { TextInput } from '@astryxdesign/core/TextInput'
import { runSubscriptionPreviewQuery } from '#/data/resources'
import type { RunFilter, RunSubscription, RunSubscriptions } from '#/data/types'
import { saveRunSubscriptionWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { useDataMutation } from '#/lib/mutation'
import { WizardDialog, statusOf } from '../WizardDialog'

const ANY: RunFilter = {
  scope: 'own',
  payload_sha256: '',
  payload_kind: '',
  analyzer_id: '',
  outcome: '',
  tag: '',
}

export function FollowRunsDialog({
  options,
  edited,
  onClose,
}: {
  options: RunSubscriptions['options']
  /** The subscription being changed; a new one without. */
  edited?: RunSubscription
  onClose: () => void
}) {
  const save = useDataMutation(saveRunSubscriptionWrite())
  const [name, setName] = useState(edited?.name ?? '')
  const [filter, setFilter] = useState(edited?.filter ?? ANY)
  const set = (patch: Partial<RunFilter>) =>
    setFilter((before) => ({ ...before, ...patch }))
  return (
    <WizardDialog
      title={edited ? 'Change what you follow' : 'Follow finished runs'}
      isOpen
      onOpenChange={(open) => !open && onClose()}
      isDirty={
        name !== (edited?.name ?? '') || filter !== (edited?.filter ?? ANY)
      }
      finishLabel={edited ? 'Save' : 'Follow'}
      onFinish={async () => {
        await save.mutateAsync([
          { id: edited?.id, name, filter, paused: edited?.paused ?? false },
        ])
      }}
      steps={[
        {
          label: 'What to follow',
          errors: name.trim() ? {} : { name: 'Give it a name.' },
          render: (shown) => (
            <FormLayout defaultOptionality="optional">
              <TextInput
                label="Name"
                isRequired
                value={name}
                onChange={setName}
                placeholder="Failed Windows runs"
                status={statusOf(shown, 'name')}
              />
              <Selector
                label="Whose runs"
                options={options.scopes}
                value={filter.scope}
                onChange={(scope) => set({ scope })}
              />
              <Selector
                label="Outcome"
                options={options.outcomes}
                placeholder="Any outcome"
                hasClear
                value={filter.outcome || null}
                onChange={(outcome) => set({ outcome: outcome ?? '' })}
              />
              <Selector
                label="Analyzer"
                options={options.analyzers}
                placeholder="Any analyzer"
                hasClear
                value={filter.analyzer_id || null}
                onChange={(id) => set({ analyzer_id: id ?? '' })}
              />
              <TextInput
                label="Sample"
                value={filter.payload_sha256}
                onChange={(payload_sha256) => set({ payload_sha256 })}
                placeholder="SHA-256"
              />
              <TextInput
                label="File type"
                value={filter.payload_kind}
                onChange={(payload_kind) => set({ payload_kind })}
                placeholder="elf"
              />
              <TextInput
                label="Tag"
                value={filter.tag}
                onChange={(tag) => set({ tag })}
              />
            </FormLayout>
          ),
        },
        {
          label: 'Check',
          errors: {},
          render: () => <Preview filter={filter} />,
        },
      ]}
    />
  )
}

function Preview({ filter }: { filter: RunFilter }) {
  const { data, error } = useQuery(runSubscriptionPreviewQuery(filter))
  if (error)
    return (
      <Banner
        status="error"
        title="This filter can't be used"
        description={describeError(error)}
      />
    )
  const text = (value: string | undefined) => value ?? <Skeleton height={20} />
  return (
    <MetadataList orientation="vertical">
      <MetadataListItem label="Follows">
        {text(data?.filter_text)}
      </MetadataListItem>
      <MetadataListItem label="From when">
        {text(data?.starts_text)}
      </MetadataListItem>
      <MetadataListItem label="How often">
        {text(data?.cadence_text)}
      </MetadataListItem>
      <MetadataListItem label="Today">
        {text(data?.today_text)}
      </MetadataListItem>
    </MetadataList>
  )
}
