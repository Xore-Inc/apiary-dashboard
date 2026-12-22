/**
 * Launch an analysis run (APIARY #4102, addenda 3 to 6): pick the target,
 * choose what to run, set the options those analyzers take, and queue it.
 * Used by the New analysis page, Analysis results, Captured payloads, and a
 * payload's own page (which opens it with its hash).
 *
 * Simple and Pro are two layouts over one state (run/useRunDialog.ts), so
 * switching keeps everything entered. The analyzers, what each route can
 * honour and the bounds all come from the backend's catalogue for the sample.
 */
import { useState } from 'react'
import { ActionLink } from '#/components/ActionLink'
import { ARCHIVE_OLDEST_HREF, isRunLimitRefusal } from '#/lib/runArchive'
import { SparklesIcon } from '@heroicons/react/24/outline'
import { Button } from '@astryxdesign/core/Button'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { Icon } from '@astryxdesign/core/Icon'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { useToast } from '@astryxdesign/core/Toast'
import type { QueuedShare, WorkbenchRun } from '#/data/types'
import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Heading, Text } from '@astryxdesign/core/Text'
import { describeError } from '#/lib/actionError'
import { AppDialog } from '../AppDialog'
import { BrowserOnlyBody, ProBody, SimpleBody } from './run/Bodies'
import { PresetBar } from './run/PresetBar'
import { RUN_PANEL_ID, TopBar } from './run/TopBar'
import { useRunDialog } from './run/useRunDialog'
import type { RunDialog, RunDialogInit } from './run/useRunDialog'

type AnalysisRunDialogProps = {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  initialHash?: string
  initialUrl?: string
  initialFile?: File
  initialTab?: RunDialogInit['tab']
  initialMode?: RunDialogInit['mode']
  /** Called once the run is queued (a GitHub-only choice queues no workbench run, so it is not called then). */
  onQueued?: (queued: { run: WorkbenchRun; reused: boolean }) => void
}

/** Renders nothing while closed. Pages mount this dialog whether or not it is
 * open (the payload index does), and its queries answer from the cache only
 * on the client, so a closed dialog that read them would render differently
 * from the server and fail hydration. The dialog's state and data start with
 * each opening. */
export function AnalysisRunDialog(props: AnalysisRunDialogProps) {
  if (!props.isOpen) return null
  return <OpenAnalysisRunDialog {...props} />
}

function OpenAnalysisRunDialog({
  isOpen,
  onOpenChange,
  initialHash,
  initialUrl,
  initialFile,
  initialTab,
  initialMode,
  onQueued,
}: AnalysisRunDialogProps) {
  const toast = useToast()
  const d = useRunDialog(
    {
      hash: initialHash,
      url: initialUrl,
      file: initialFile,
      tab: initialTab,
      mode: initialMode,
    },
    isOpen,
    (queued) => {
      if (queued.github)
        void toast({
          body: 'GitHub analysis queued: the sample is being published for scanning.',
        })
      if (queued.run) onQueued?.({ run: queued.run, reused: queued.reused })
    },
  )
  const [failure, setFailure] = useState<string>()
  // APIARY#4228: the queue-time share links, shown once (their codes are not kept here or anywhere in plain).
  const [shares, setShares] = useState<QueuedShare[] | null>(null)
  const pro = d.mode === 'pro'

  const run = async () => {
    setFailure(undefined)
    try {
      const { shares: made, githubError } = await d.queue()
      if (githubError) void toast({ body: githubError, type: 'error' })
      if (made.length) setShares(made)
      else onOpenChange(false)
    } catch (e) {
      // The setup stays, so the operator can retry without entering it again.
      setFailure(
        e instanceof Error && e.message.startsWith('The ')
          ? e.message
          : describeError(e),
      )
    }
  }

  return (
    <AppDialog
      isOpen={isOpen}
      onClose={() => onOpenChange(false)}
      kind="large"
      width={pro ? 1080 : 560}
      maxHeight="90dvh"
      isDirty={d.dirty}
    >
      <Layout
        height="fill"
        padding={4}
        defaultHasDividers
        header={<TopBar d={d} />}
        content={
          <LayoutContent>
            <VStack id={RUN_PANEL_ID} role="tabpanel">
              {shares ? (
                <SharesMade shares={shares} />
              ) : d.state.tab === 'browser' ? (
                <BrowserOnlyBody d={d} />
              ) : pro ? (
                <ProBody d={d} />
              ) : (
                <SimpleBody d={d} />
              )}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            {shares ? (
              <Button
                label="Done"
                variant="primary"
                size="lg"
                onClick={() => onOpenChange(false)}
              />
            ) : (
              <Footer
                d={d}
                pro={pro}
                failure={failure}
                onRun={() => void run()}
              />
            )}
          </LayoutFooter>
        }
      />
    </AppDialog>
  )
}

function Footer({
  d,
  pro,
  failure,
  onRun,
}: {
  d: RunDialog
  pro: boolean
  failure?: string
  onRun: () => void
}) {
  const blocked = d.blockers[0]
  const run = (
    <Button
      label="Run analysis"
      variant="primary"
      size="lg"
      isLoading={d.busy}
      isDisabled={d.blockers.length > 0}
      onClick={onRun}
      width={pro ? undefined : '100%'}
    />
  )
  const status = failure ? (
    <VStack gap={1}>
      <FieldStatus type="error" variant="detached" message={failure} />
      {isRunLimitRefusal(failure) && (
        <ActionLink href={ARCHIVE_OLDEST_HREF}>
          Select your oldest runs to archive
        </ActionLink>
      )}
    </VStack>
  ) : blocked ? (
    <FieldStatus type="warning" variant="detached" message={blocked} />
  ) : null
  return (
    <VStack gap={2}>
      {status}
      <HStack gap={3} vAlign="end" wrap="wrap">
        {pro && (
          <StackItem size="fill">
            <PresetBar d={d} />
          </StackItem>
        )}
        {pro && (
          <Button
            label="Auto"
            variant="secondary"
            size="lg"
            icon={<Icon icon={SparklesIcon} />}
            isDisabled={!d.catalog}
            onClick={d.applyAuto}
          />
        )}
        {run}
      </HStack>
    </VStack>
  )
}

/** The links made when the run was queued, each with its code once. */
function SharesMade({ shares }: { shares: QueuedShare[] }) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return (
    <VStack gap={4}>
      <Heading level={3}>Share links made</Heading>
      <Banner
        status="warning"
        title="Copy each code now"
        description="An access code is shown only here. The server keeps its salted hash; five wrong codes lock that link. Signed-in users open a link without its code. Revoke a link on the run’s report."
      />
      {shares.map((share, i) => (
        <Card key={share.shareId ?? i} variant="muted" padding={3}>
          {share.error || !share.token ? (
            <Text type="supporting">{`${share.label || `Link ${i + 1}`}: not created (${share.error ?? 'no token'}).`}</Text>
          ) : (
            <MetadataList orientation="vertical">
              <MetadataListItem label="Label">
                {share.label || '—'}
              </MetadataListItem>
              <MetadataListItem label="Link">
                <Text type="code">{`${origin}/shared/${share.token}`}</Text>
              </MetadataListItem>
              <MetadataListItem label="Access code">
                {share.code ? (
                  <Text type="code">{share.code}</Text>
                ) : (
                  'No code was issued: the link opens for signed-in users only.'
                )}
              </MetadataListItem>
              <MetadataListItem label="Expires">
                {share.expiresAt
                  ? new Date(share.expiresAt).toUTCString()
                  : '—'}
              </MetadataListItem>
            </MetadataList>
          )}
        </Card>
      ))}
    </VStack>
  )
}
