/**
 * Privacy and retention (addenda 4 to 6). Privacy follows the analyzers: when
 * the GitHub analysis is picked, the editor says plainly that the sample goes
 * to a public repository, shows what becomes public, and asks for an explicit
 * yes, because every visibility offered here is narrower than that.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Button } from '@astryxdesign/core/Button'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { MAX_QUEUE_LINKS } from './useRunDialog'
import type { RunEditorState } from './useRunDialog'

type Choice = 'only_me' | 'team' | 'link' | 'public'

export function PrivacyRadio({
  d,
  orientation,
}: {
  d: RunEditorState
  orientation: 'horizontal' | 'vertical'
}) {
  const privacy = d.state.privacy
  const row = orientation === 'horizontal'
  return (
    <RadioList
      label="Who can see this run"
      value={privacy.visibility}
      orientation={orientation}
      onChange={(v) =>
        d.setPrivacy({
          visibility: v === 'team' ? 'team' : v === 'link' ? 'link' : 'only_me',
        })
      }
    >
      <RadioListItem
        value="only_me"
        label="Only me"
        description={row ? undefined : 'You and admins.'}
      />
      <RadioListItem
        value="team"
        label="Team"
        description={
          row ? undefined : 'The operators. Viewers see their own runs only.'
        }
      />
      <RadioListItem
        value={'link' satisfies Choice}
        label="Link"
        description={
          row
            ? undefined
            : 'Only you and admins, plus share links made now: each with its own label, expiry and access code, shown once.'
        }
      />
      <RadioListItem
        value={'public' satisfies Choice}
        label="Public"
        isDisabled
        description={
          row
            ? undefined
            : 'Not offered: nobody gets in without signing in or holding a share link with its code.'
        }
      />
    </RadioList>
  )
}

/** The warning and the explicit yes for an analyzer that publishes. */
export function PublishNotice({ d }: { d: RunEditorState }) {
  const n = d.notice
  if (!n.publishes) return null
  return (
    <VStack gap={3}>
      <Banner
        status="warning"
        title="GitHub analysis makes the sample's results public"
        description={n.effect}
      />
      <CheckboxInput
        label="Publish this sample and its results to the public repository"
        description={n.conflict}
        value={d.publishConfirmed}
        onChange={(v) => d.patch({ confirmPublish: v, confirmedHash: d.hash })}
        status={
          d.publishConfirmed
            ? undefined
            : {
                type: 'warning',
                message: 'Confirm to continue, or untick GitHub analysis.',
              }
        }
      />
    </VStack>
  )
}

/** The share links a "Link" run is queued with (APIARY#4228): a label and an
 * expiry each; the codes come back once the run is queued. */
export function ShareLinksEditor({ d }: { d: RunEditorState }) {
  const links = d.state.privacy.shareLinks ?? []
  if (d.state.privacy.visibility !== 'link') return null
  const set = (next: typeof links) => d.setPrivacy({ shareLinks: next })
  const problem = d.fieldProblems.shareLinks
  return (
    <VStack gap={2}>
      <Text type="label">Share links</Text>
      <Text type="supporting">
        Each link opens the run’s summary report only, to someone signed in or
        holding that link’s code. Codes are shown once after Run; five wrong
        codes lock a link. Revoke a link on the report.
      </Text>
      {links.map((link, i) => (
        <HStack key={i} gap={2} vAlign="end" wrap="wrap">
          <StackItem size="fill">
            <TextInput
              label={`Label for link ${i + 1}`}
              value={link.label}
              onChange={(label) =>
                set(links.map((l, j) => (j === i ? { ...l, label } : l)))
              }
              placeholder="Who it is for"
            />
          </StackItem>
          <NumberInput
            label="Expires after (days)"
            value={link.expiresInDays}
            onChange={(n) =>
              set(
                links.map((l, j) => (j === i ? { ...l, expiresInDays: n } : l)),
              )
            }
            isIntegerOnly
            min={1}
            max={30}
          />
          <Button
            label={`Remove link ${i + 1}`}
            variant="ghost"
            size="sm"
            isDisabled={links.length === 1}
            onClick={() => set(links.filter((_, j) => j !== i))}
          />
        </HStack>
      ))}
      <HStack gap={2} vAlign="center">
        <Button
          label="Add a link"
          variant="secondary"
          size="sm"
          isDisabled={links.length >= MAX_QUEUE_LINKS}
          onClick={() => set([...links, { label: '', expiresInDays: 7 }])}
        />
        {problem && (
          <FieldStatus type="error" variant="detached" message={problem} />
        )}
      </HStack>
    </VStack>
  )
}

export function PrivacyPanel({
  d,
  shown,
}: {
  d: RunEditorState
  shown: Record<string, string>
}) {
  const problem = shown.autoDelete || d.fieldProblems.autoDelete
  return (
    <VStack gap={3}>
      <PrivacyRadio d={d} orientation="vertical" />
      <ShareLinksEditor d={d} />
      <PublishNotice d={d} />
      <NumberInput
        label="Auto-delete after (days)"
        value={d.state.privacy.autoDeleteDays}
        onChange={(n) => d.setPrivacy({ autoDeleteDays: n })}
        isIntegerOnly
        min={0}
        max={365}
        description="0 keeps the run. Otherwise, after this many days, every artifact of every analyzer the run used is deleted: sandbox exports, captures, recordings, logs, CAPE, Ghidra, Rev·Deck and static-tools results made for this run, its tools collection, and their search documents, then the run itself."
        status={problem ? { type: 'error', message: problem } : undefined}
      />
    </VStack>
  )
}
