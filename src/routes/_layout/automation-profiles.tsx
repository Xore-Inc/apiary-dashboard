// /automation-profiles: the team's automation profiles (APIARY#4338 part B).
// What the automated user in a sandbox guest does, its timing, the analyzers a
// run with the profile adds, and the payload types it is the default for.
// Built-ins are read-only (save a copy); a profile's creator or an admin edits
// or deletes it. The run dialog and presets pick a profile by id or "the
// payload type's default".
import { useState } from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import {
  AutomationProfileDialog,
  PROFILE_ACTIONS,
  TYPE_LABEL,
} from '#/components/dialogs/AutomationProfileDialog'
import { Panel } from '#/components/DashboardBlocks'
import { PageFrame } from '#/components/PageFrame'
import { SkeletonLines } from '#/components/EntityBlocks'
import { automationProfilesQuery } from '#/data/resources'
import { deleteAutomationProfileWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { useDataMutation } from '#/lib/mutation'
import type { ProfileDraft } from '#/lib/profileDraft'
import { pageSsr } from '#/lib/pageSsr'
import { usePageQuery } from '#/lib/query'

export const Route = createFileRoute('/_layout/automation-profiles')({
  ssr: pageSsr,
  // A viewer is refused the read; no empty page behind an old link.
  beforeLoad: ({ context }) => {
    if (!context.user.roles.includes('admin')) throw redirect({ to: '/' })
  },
  component: ProfilesPage,
  pendingComponent: ProfilesPage,
})

const blank = (): ProfileDraft => ({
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
  const [draft, setDraft] = useState<ProfileDraft | null>(null)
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
                      {PROFILE_ACTIONS.filter((a) => p.actions[a.key] === true)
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
        <AutomationProfileDialog
          draft={draft}
          types={data.types}
          analyzers={data.analyzersAfter}
          onClose={() => setDraft(null)}
        />
      )}
    </PageFrame>
  )
}
