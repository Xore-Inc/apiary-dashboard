// /automation-profiles: the team's automation profiles (APIARY#4338 part B).
// What the automated user in a sandbox guest does, its timing, the analyzers a
// run with the profile adds, and the payload types it is the default for.
// Built-ins are read-only (save a copy); a profile's creator or an admin edits
// or deletes it. The run dialog and presets pick a profile by id or "the
// payload type's default".
import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Grid } from '@astryxdesign/core/Grid'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { Panel } from '#/components/DashboardBlocks'
import { PageFrame } from '#/components/PageFrame'
import { SkeletonLines } from '#/components/EntityBlocks'
import { automationProfilesQuery } from '#/data/resources'
import type { AutomationProfile } from '#/data/types'
import {
  deleteAutomationProfileWrite,
  saveAutomationProfileWrite,
} from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { useDataMutation } from '#/lib/mutation'
import { pageSsr } from '#/lib/pageSsr'
import { usePageQuery } from '#/lib/query'

export const Route = createFileRoute('/_layout/automation-profiles')({
  ssr: pageSsr,
  component: ProfilesPage,
  pendingComponent: ProfilesPage,
})

const TYPE_LABEL: Record<string, string> = {
  pe: 'PE',
  elf: 'ELF',
  document: 'Document',
  url: 'URL',
  email: 'Email',
}
const ACTIONS: Array<{
  key: keyof AutomationProfile['actions']
  label: string
  description: string
}> = [
  {
    key: 'clickDialogs',
    label: 'Click through installers and dialogs',
    description:
      'Presses the affirmative button (Next, I Agree, Install, Finish, OK, Yes, …).',
  },
  {
    key: 'enableMacros',
    label: 'Enable macros',
    description: 'Also clicks Enable Content / Enable Macros when Office asks.',
  },
  {
    key: 'openDocuments',
    label: 'Open documents',
    description: "Opens two of the persona's own documents.",
  },
  {
    key: 'moveMouse',
    label: 'Move the mouse',
    description: 'Hand-like movements and the odd click on empty space.',
  },
  {
    key: 'scroll',
    label: 'Scroll',
    description: 'Mouse-wheel scrolling now and then.',
  },
  {
    key: 'typeText',
    label: 'Type',
    description: 'Types a short note in Notepad, key by key.',
  },
  {
    key: 'reboot',
    label: 'Reboot the guest',
    description:
      'Restarts the Windows guest once, while the automation drives; the run resumes after the boot and watches what starts with it. The Linux guest and CAPE skip it.',
  },
]

type Draft = Pick<
  AutomationProfile,
  | 'name'
  | 'description'
  | 'actions'
  | 'timing'
  | 'analyzersAfter'
  | 'defaultsFor'
> & { id?: string }

const blank = (): Draft => ({
  name: '',
  description: '',
  actions: {
    clickDialogs: true,
    extraLabels: [],
    moveMouse: true,
    scroll: false,
    typeText: false,
    openDocuments: false,
    enableMacros: false,
    browseUrls: [],
    reboot: false,
  },
  timing: {
    startDelaySeconds: 0,
    intervalMinMs: 800,
    intervalMaxMs: 2500,
    rebootAfterSeconds: 60,
  },
  analyzersAfter: [],
  defaultsFor: [],
})

function ProfilesPage() {
  const data = usePageQuery(automationProfilesQuery())
  const [draft, setDraft] = useState<Draft | null>(null)
  const remove = useDataMutation(deleteAutomationProfileWrite())
  const [error, setError] = useState('')
  return (
    <PageFrame
      title="Automation profiles"
      description="What the automated user in a sandbox guest does during a run, its timing, and the analyzers a run with the profile adds. Shared with the team."
    >
      <VStack gap={4}>
        {error && (
          <Banner status="error" title="Not deleted" description={error} />
        )}
        <Panel
          title="Profiles"
          action={
            <Button
              label="New profile"
              size="sm"
              variant="primary"
              onClick={() => setDraft(blank())}
            />
          }
        >
          {!data ? (
            <SkeletonLines count={4} />
          ) : (
            <Table
              data={data.profiles}
              idKey="id"
              density="compact"
              columns={[
                {
                  key: 'name',
                  header: 'Profile',
                  width: proportional(2),
                  renderCell: (p) => (
                    <VStack gap={0}>
                      <HStack gap={2} vAlign="center" wrap="wrap">
                        <Text weight="semibold">{p.name}</Text>
                        {p.builtin && <Token size="sm" label="built-in" />}
                      </HStack>
                      <Text type="supporting">{p.description}</Text>
                    </VStack>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Does',
                  width: proportional(2),
                  renderCell: (p) => (
                    <Text type="supporting">
                      {ACTIONS.filter((a) => p.actions[a.key] === true)
                        .map((a) =>
                          a.key === 'reboot'
                            ? `${a.label.toLowerCase()} after ${p.timing.rebootAfterSeconds} s`
                            : a.label.toLowerCase(),
                        )
                        .join(', ') || 'nothing'}
                    </Text>
                  ),
                },
                {
                  key: 'timing',
                  header: 'Step every',
                  width: pixel(120),
                  renderCell: (p) => (
                    <Text type="code">{`${(p.timing.intervalMinMs / 1000).toFixed(1)}–${(p.timing.intervalMaxMs / 1000).toFixed(1)} s`}</Text>
                  ),
                },
                {
                  key: 'defaults',
                  header: 'Default for',
                  width: proportional(1),
                  renderCell: (p) => (
                    <HStack gap={1} wrap="wrap">
                      {Object.entries(data.defaults)
                        .filter(([, id]) => id === p.id)
                        .map(([ty]) => (
                          <Token
                            key={ty}
                            size="sm"
                            color="orange"
                            label={TYPE_LABEL[ty] ?? ty}
                          />
                        ))}
                    </HStack>
                  ),
                },
                {
                  key: 'after',
                  header: 'Adds',
                  width: proportional(1),
                  renderCell: (p) => (
                    <Text type="supporting">
                      {p.analyzersAfter.join(', ') || '—'}
                    </Text>
                  ),
                },
                {
                  key: 'edit',
                  header: '',
                  width: pixel(200),
                  renderCell: (p) => (
                    <HStack gap={2}>
                      <Button
                        label={p.editable ? `Edit ${p.name}` : `Copy ${p.name}`}
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setDraft(
                            p.editable
                              ? { ...p }
                              : {
                                  ...p,
                                  id: undefined,
                                  name: `${p.name} (copy)`,
                                  defaultsFor: [],
                                },
                          )
                        }
                      >
                        {p.editable ? 'Edit' : 'Copy'}
                      </Button>
                      {p.editable && (
                        <Button
                          label={`Delete ${p.name}`}
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setError('')
                            remove
                              .mutateAsync([p.id])
                              .catch((e: unknown) => setError(describeError(e)))
                          }}
                        >
                          Delete
                        </Button>
                      )}
                    </HStack>
                  ),
                },
              ]}
            />
          )}
        </Panel>
        <Text type="supporting">{`The Windows guest runs every action, the reboot included; the Linux guest's automated user is its console interaction module; CAPE keeps its own human module. ${data?.rebootUnsupported ?? ''}`}</Text>
      </VStack>
      {draft && data && (
        <Editor
          draft={draft}
          types={data.types}
          analyzers={data.analyzersAfter}
          onClose={() => setDraft(null)}
        />
      )}
    </PageFrame>
  )
}

function Editor({
  draft: initial,
  types,
  analyzers,
  onClose,
}: {
  draft: Draft
  types: string[]
  analyzers: string[]
  onClose: () => void
}) {
  const [d, setD] = useState<Draft>(initial)
  const [labels, setLabels] = useState(initial.actions.extraLabels.join('\n'))
  const [urls, setUrls] = useState(initial.actions.browseUrls.join('\n'))
  const [error, setError] = useState('')
  const save = useDataMutation(saveAutomationProfileWrite())
  const lines = (text: string) =>
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
  const toggle = (list: string[], value: string, on: boolean) =>
    on ? [...new Set([...list, value])] : list.filter((v) => v !== value)
  const submit = () => {
    setError('')
    save
      .mutateAsync([
        {
          ...d,
          actions: {
            ...d.actions,
            extraLabels: lines(labels),
            browseUrls: lines(urls),
          },
        },
      ])
      .then(onClose, (e: unknown) => setError(describeError(e)))
  }
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={
          <AppDialogHeader
            title={d.id ? `Edit ${initial.name}` : 'New automation profile'}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={4}>
              <TextInput
                label="Name"
                value={d.name}
                onChange={(name) => setD({ ...d, name })}
              />
              <TextArea
                label="Description"
                value={d.description}
                onChange={(description) => setD({ ...d, description })}
              />
              <Text weight="semibold">What the automated user does</Text>
              <Grid columns={{ minWidth: 260 }} gap={3}>
                {ACTIONS.map((a) => (
                  <Switch
                    key={a.key}
                    label={a.label}
                    description={a.description}
                    value={d.actions[a.key] === true}
                    onChange={(v) =>
                      setD({ ...d, actions: { ...d.actions, [a.key]: v } })
                    }
                  />
                ))}
              </Grid>
              <TextArea
                label="Extra button labels"
                description="One per line, up to 20: buttons the dialog clicker should also press."
                value={labels}
                onChange={setLabels}
              />
              <TextArea
                label="Browse"
                description="Up to five http(s) URLs the user opens in the default browser, inside the run's network mode."
                value={urls}
                onChange={setUrls}
              />
              <Text weight="semibold">Timing</Text>
              <Grid columns={{ minWidth: 180 }} gap={3}>
                <NumberInput
                  label="Start after (s)"
                  value={d.timing.startDelaySeconds}
                  min={0}
                  max={120}
                  onChange={(v) =>
                    setD({
                      ...d,
                      timing: { ...d.timing, startDelaySeconds: v },
                    })
                  }
                />
                <NumberInput
                  label="Step at least (ms)"
                  value={d.timing.intervalMinMs}
                  min={100}
                  max={30000}
                  onChange={(v) =>
                    setD({ ...d, timing: { ...d.timing, intervalMinMs: v } })
                  }
                />
                <NumberInput
                  label="Step at most (ms)"
                  value={d.timing.intervalMaxMs}
                  min={200}
                  max={60000}
                  onChange={(v) =>
                    setD({ ...d, timing: { ...d.timing, intervalMaxMs: v } })
                  }
                />
                {d.actions.reboot && (
                  <NumberInput
                    label="Reboot after (s)"
                    description="Seconds after the sample started."
                    value={d.timing.rebootAfterSeconds}
                    min={10}
                    max={600}
                    onChange={(v) =>
                      setD({
                        ...d,
                        timing: { ...d.timing, rebootAfterSeconds: v },
                      })
                    }
                  />
                )}
              </Grid>
              <Text weight="semibold">Runs with this profile also get</Text>
              <HStack gap={3} wrap="wrap">
                {analyzers.map((a) => (
                  <CheckboxInput
                    key={a}
                    label={a}
                    value={d.analyzersAfter.includes(a)}
                    onChange={(on) =>
                      setD({
                        ...d,
                        analyzersAfter: toggle(d.analyzersAfter, a, on),
                      })
                    }
                  />
                ))}
              </HStack>
              <Text weight="semibold">Default for these payload types</Text>
              <HStack gap={3} wrap="wrap">
                {types.map((t) => (
                  <CheckboxInput
                    key={t}
                    label={TYPE_LABEL[t] ?? t}
                    value={d.defaultsFor.includes(t)}
                    onChange={(on) =>
                      setD({ ...d, defaultsFor: toggle(d.defaultsFor, t, on) })
                    }
                  />
                ))}
              </HStack>
              {error && (
                <Banner status="error" title="Not saved" description={error} />
              )}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" variant="secondary" onClick={onClose} />
              <Button
                label="Save profile"
                variant="primary"
                onClick={submit}
                isDisabled={!d.name.trim()}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </AppDialog>
  )
}
