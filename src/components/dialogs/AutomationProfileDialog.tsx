// The editor of one automation profile (APIARY#4338 part B). Unsaved edits are
// asked about once, whichever way the dialog would go away (#652).
import { useMemo, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Grid } from '@astryxdesign/core/Grid'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import {
  AppDialog,
  AppDialogCancel,
  AppDialogHeader,
} from '#/components/AppDialog'
import type { AutomationProfile } from '#/data/types'
import { saveAutomationProfileWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { useDataMutation } from '#/lib/mutation'
import {
  checkLabels,
  checkUrls,
  labelCapacity,
  listOf,
  refusedLine,
  sameDraft,
  urlCapacity,
} from '#/lib/profileDraft'
import type { ProfileDraft } from '#/lib/profileDraft'
import { useUnsavedGuard } from '#/lib/useUnsavedGuard'

export const TYPE_LABEL: Record<string, string> = {
  pe: 'PE',
  elf: 'ELF',
  document: 'Document',
  url: 'URL',
  email: 'Email',
}
export const PROFILE_ACTIONS: Array<{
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

/** The list with `value` in it, or without. */
function toggle(list: string[], value: string, on: boolean): string[] {
  const next = new Set(list)
  if (on) next.add(value)
  else next.delete(value)
  return [...next]
}

export function AutomationProfileDialog({
  draft: initial,
  types,
  analyzers,
  onClose,
}: {
  draft: ProfileDraft
  types: string[]
  analyzers: string[]
  onClose: () => void
}) {
  const [d, setD] = useState<ProfileDraft>(initial)
  const [labels, setLabels] = useState(initial.actions.extraLabels.join('\n'))
  const [urls, setUrls] = useState(initial.actions.browseUrls.join('\n'))
  // A list's problems are pointed out once it was left, then as it changes.
  const [seen, setSeen] = useState({ labels: false, urls: false })
  const [error, setError] = useState('')
  const save = useDataMutation(saveAutomationProfileWrite())
  const draft: ProfileDraft = {
    ...d,
    actions: {
      ...d.actions,
      extraLabels: listOf(labels),
      browseUrls: listOf(urls),
    },
  }
  const isDirty = !sameDraft(draft, initial)
  const leaving = useUnsavedGuard(isDirty, () => '')
  const submit = () => {
    setError('')
    save.mutateAsync([draft]).then(onClose, (e: unknown) => {
      const words = describeError(e)
      const line = refusedLine(words, urls)
      setError(line ? `Line ${line} of Browse: ${words}` : words)
    })
  }
  // Every keystroke in one of the fields renders the dialog again. What does
  // not read a text field is built anew only when its own part of the draft
  // changes, so typing stays light.
  const automation = useMemo(
    () => (
      <>
        <Text weight="semibold">What the automated user does</Text>
        <Grid columns={{ minWidth: 260 }} gap={3}>
          {PROFILE_ACTIONS.map((a) => (
            <Switch
              key={a.key}
              label={a.label}
              description={a.description}
              value={d.actions[a.key] === true}
              onChange={(v) =>
                setD((now) => ({
                  ...now,
                  actions: { ...now.actions, [a.key]: v },
                }))
              }
            />
          ))}
        </Grid>
      </>
    ),
    [d.actions],
  )
  const settings = useMemo(
    () => (
      <>
        <Text weight="semibold">Timing</Text>
        <Grid columns={{ minWidth: 180 }} gap={3}>
          <NumberInput
            label="Start after (s)"
            value={d.timing.startDelaySeconds}
            min={0}
            max={120}
            onChange={(v) =>
              setD((now) => ({
                ...now,
                timing: { ...now.timing, startDelaySeconds: v },
              }))
            }
          />
          <NumberInput
            label="Step at least (ms)"
            value={d.timing.intervalMinMs}
            min={100}
            max={30000}
            onChange={(v) =>
              setD((now) => ({
                ...now,
                timing: { ...now.timing, intervalMinMs: v },
              }))
            }
          />
          <NumberInput
            label="Step at most (ms)"
            value={d.timing.intervalMaxMs}
            min={200}
            max={60000}
            onChange={(v) =>
              setD((now) => ({
                ...now,
                timing: { ...now.timing, intervalMaxMs: v },
              }))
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
                setD((now) => ({
                  ...now,
                  timing: { ...now.timing, rebootAfterSeconds: v },
                }))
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
                setD((now) => ({
                  ...now,
                  analyzersAfter: toggle(now.analyzersAfter, a, on),
                }))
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
                setD((now) => ({
                  ...now,
                  defaultsFor: toggle(now.defaultsFor, t, on),
                }))
              }
            />
          ))}
        </HStack>
      </>
    ),
    [
      d.actions.reboot,
      d.timing,
      d.analyzersAfter,
      d.defaultsFor,
      analyzers,
      types,
    ],
  )
  return (
    <AppDialog
      isOpen
      onClose={onClose}
      kind="large"
      isDirty={isDirty}
      leaving={leaving}
    >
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
              {automation}
              <TextArea
                label="Extra button labels"
                description={`One per line: buttons the dialog clicker should also press. ${labelCapacity(labels)}`}
                value={labels}
                onChange={setLabels}
                onBlur={() => setSeen((prev) => ({ ...prev, labels: true }))}
                status={seen.labels ? checkLabels(labels) : undefined}
                statusVariant="detached"
              />
              <TextArea
                label="Browse"
                description={`One http(s) URL per line, opened in this order in the default browser, inside the run's network mode. ${urlCapacity(urls)}`}
                value={urls}
                onChange={setUrls}
                onBlur={() => setSeen((prev) => ({ ...prev, urls: true }))}
                status={seen.urls ? checkUrls(urls) : undefined}
                statusVariant="detached"
                hasSpellCheck={false}
              />
              {settings}
              {error && (
                <Banner status="error" title="Not saved" description={error} />
              )}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack gap={2} hAlign="end">
              <AppDialogCancel />
              <Button
                label="Save profile"
                variant="primary"
                onClick={submit}
                isLoading={save.isPending}
                isDisabled={!d.name.trim()}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </AppDialog>
  )
}
