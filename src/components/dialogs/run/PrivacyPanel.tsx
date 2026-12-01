/**
 * Privacy and retention (addenda 4 to 6). Privacy follows the analyzers: when
 * the GitHub analysis is picked, the dialog says plainly that the sample goes
 * to a public repository, shows what becomes public, and asks for an explicit
 * yes, because every visibility offered here is narrower than that.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { VStack } from '@astryxdesign/core/Stack'
import { TRACKING } from '#/lib/runPlan'
import type { RunDialog } from './useRunDialog'

type Choice = 'only_me' | 'team' | 'link' | 'public'

export function PrivacyRadio({ d, orientation }: { d: RunDialog; orientation: 'horizontal' | 'vertical' }) {
  const privacy = d.state.privacy
  const row = orientation === 'horizontal'
  return (
    <RadioList label="Who can see this run" value={privacy.visibility} orientation={orientation} onChange={(v) => d.setPrivacy({ visibility: (v === 'team' ? 'team' : 'only_me') })}>
      <RadioListItem value="only_me" label="Only me" description={row ? undefined : 'You and admins.'} />
      <RadioListItem value="team" label="Team" description={row ? undefined : 'The operators. Viewers see their own runs only.'} />
      <RadioListItem value={'link' satisfies Choice} label="Link" isDisabled description={row ? undefined : `Make a share link with its own access code from the finished run (${TRACKING.linkAtQueue}).`} />
      <RadioListItem value={'public' satisfies Choice} label="Public" isDisabled description={row ? undefined : 'Not offered: nobody gets in without signing in or holding a share link with its code.'} />
    </RadioList>
  )
}

/** The warning and the explicit yes for an analyzer that publishes. */
export function PublishNotice({ d }: { d: RunDialog }) {
  const n = d.notice
  if (!n.publishes) return null
  return (
    <VStack gap={3}>
      <Banner status="warning" title="GitHub analysis makes the sample's results public" description={n.effect} />
      <CheckboxInput
        label="Publish this sample and its results to the public repository"
        description={n.conflict}
        value={d.state.confirmPublish}
        onChange={(v) => d.patch({ confirmPublish: v })}
        status={d.state.confirmPublish ? undefined : { type: 'warning', message: 'Confirm to continue, or untick GitHub analysis.' }}
      />
    </VStack>
  )
}

export function PrivacyPanel({ d, shown }: { d: RunDialog; shown: Record<string, string> }) {
  const problem = shown.autoDelete || d.fieldProblems.autoDelete
  return (
    <VStack gap={3}>
      <PrivacyRadio d={d} orientation="vertical" />
      <PublishNotice d={d} />
      <NumberInput
        label="Auto-delete after (days)"
        value={d.state.privacy.autoDeleteDays}
        onChange={(n) => d.setPrivacy({ autoDeleteDays: n })}
        isIntegerOnly
        min={0}
        max={365}
        description={`0 keeps the run. Otherwise the run record and the Linux sandbox's exported files are deleted after this many days. The other analyzers' stored results are not deleted yet (${TRACKING.autoDelete}).`}
        status={problem ? { type: 'error', message: problem } : undefined}
      />
    </VStack>
  )
}
