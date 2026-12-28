/**
 * Sets up an analysis run and queues it (APIARY #4102, addenda 3 to 6), as a
 * page inside the shell (apiary-dashboard#676): the target, what to run, the
 * options those analyzers take, who may see it, and the answer.
 *
 * Simple and Pro are two layouts over one state (useRunEditor.ts), so
 * switching keeps everything entered. The analyzers, what each route can
 * honour and the bounds all come from the backend's catalogue for the sample.
 */
import { useEffect, useRef, useState } from 'react'
import { SparklesIcon } from '@heroicons/react/24/outline'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { ActionLink } from '#/components/ActionLink'
import { ConfirmDialog } from '#/components/AppDialog'
import { PageFrame, PageTrail } from '#/components/PageFrame'
import { queuedMessage } from '#/components/analyzers/WorkbenchRuns'
import { describeError } from '#/lib/actionError'
import { isLiveRoute } from '#/lib/liveView'
import { pageFor } from '#/lib/nav'
import { comparisonHref } from '#/lib/newRun'
import type { NewRunSearch } from '#/lib/newRun'
import { ARCHIVE_OLDEST_HREF, isRunLimitRefusal } from '#/lib/runArchive'
import { useHandedState } from '#/lib/useTypedText'
import { useUnsavedGuard } from '#/lib/useUnsavedGuard'
import { BrowserOnlyBody, ProBody, SimpleBody } from './Bodies'
import { ComparePanel } from './ComparePanel'
import { PresetBar } from './PresetBar'
import { SharesMade } from './SharesMade'
import { EditorActions, EditorTabs, RUN_PANEL_ID } from './TopBar'
import { useRunEditor } from './useRunDialog'
import type { QueuedRun, RunEditorInit, RunEditorState } from './useRunDialog'

/** What the address names: another one is another editor. */
const editorOf = (search: NewRunSearch) =>
  `${search.edit ?? ''} ${search.hash ?? ''}`

export function RunEditor({
  search,
  init,
  lost,
}: {
  search: NewRunSearch
  init: RunEditorInit
  /** The address or file this editor was opened with is gone (a reload). */
  lost: boolean
}) {
  const name = `run editor ${editorOf(search)}`
  const d = useRunEditor(init, name)
  const [failure, setFailure] = useState<string>()
  const [queued, setQueued] = useHandedState<QueuedRun | null>(
    `${name} queued`,
    null,
  )
  // The access codes are shown once: leaving asks until they are copied.
  const [copied, setCopied] = useState(false)
  const unsaved = queued ? queued.shares.length > 0 && !copied : d.dirty
  const leaving = useUnsavedGuard(d.busy || unsaved, editorOf)
  const pro = d.mode === 'pro'
  const back = search.back ?? '/analysis/new'

  // The control that had the focus went away with what it was on.
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) panel.current?.focus()
  }, [queued])

  const run = async () => {
    setFailure(undefined)
    try {
      setQueued(await d.queue())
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
    <PageFrame
      title="New analysis"
      trail={
        search.back ? (
          <PageTrail
            title="New analysis"
            parent={{
              href: search.back,
              title: pageFor(search.back.split('?')[0]),
            }}
          />
        ) : undefined
      }
      actions={queued ? undefined : <EditorActions d={d} />}
      contentWidth={pro && !queued ? 1180 : 640}
      footer={
        queued ? undefined : (
          <Submit
            d={d}
            failure={failure}
            back={back}
            onRun={() => void run()}
          />
        )
      }
    >
      {queued ? (
        <VStack ref={panel} tabIndex={-1} gap={4} data-run-queued="">
          <Queued
            queued={queued}
            copied={copied}
            onCopied={() => setCopied(true)}
            back={search.back}
          />
        </VStack>
      ) : (
        <VStack gap={5}>
          {lost && !d.state.url && !d.state.file && (
            <Banner
              status="info"
              title="Choose what to analyze again"
              description="Addresses and files are not kept in the link or in the browser, so they are gone after a reload."
            />
          )}
          <EditorTabs d={d} />
          {d.comparing && <ComparePanel d={d} />}
          {pro && <PresetBar d={d} />}
          <VStack ref={panel} tabIndex={-1} id={RUN_PANEL_ID} role="tabpanel">
            {d.state.tab === 'browser' ? (
              <BrowserOnlyBody d={d} />
            ) : pro ? (
              <ProBody d={d} />
            ) : (
              <SimpleBody d={d} />
            )}
          </VStack>
        </VStack>
      )}
      <ConfirmDialog
        isOpen={leaving.status === 'blocked'}
        onOpenChange={(open) => !open && leaving.reset?.()}
        title={queued ? 'Leave without the codes?' : 'Discard this setup?'}
        description={
          queued
            ? 'The access codes are shown only here. Without them the links open for signed-in users only.'
            : 'What you entered for this run has not been queued.'
        }
        cancelLabel="Stay"
        actionLabel={queued ? 'Leave' : 'Discard'}
        actionVariant="destructive"
        onAction={() => leaving.proceed?.()}
      />
    </PageFrame>
  )
}

/** What keeps the run from starting, and the way out of the page either way. */
function Submit({
  d,
  failure,
  back,
  onRun,
}: {
  d: RunEditorState
  failure?: string
  back: string
  onRun: () => void
}) {
  const blocked = d.blockers[0]
  return (
    <HStack gap={3} vAlign="center" wrap="wrap">
      <StackItem size="fill">
        <VStack gap={1} role="status">
          {failure ? (
            <>
              <FieldStatus type="error" variant="detached" message={failure} />
              {isRunLimitRefusal(failure) && (
                <ActionLink href={ARCHIVE_OLDEST_HREF}>
                  Select your oldest runs to archive
                </ActionLink>
              )}
            </>
          ) : (
            blocked && (
              <FieldStatus
                type="warning"
                variant="detached"
                message={blocked}
              />
            )
          )}
          {d.comparing && (
            <Text type="supporting">
              {`Editing ${d.comparing.labels[d.comparing.active]}.`}
            </Text>
          )}
        </VStack>
      </StackItem>
      <Button label="Cancel" variant="ghost" href={back} />
      {d.mode === 'pro' && (
        <Button
          label="Auto"
          variant="secondary"
          icon={<Icon icon={SparklesIcon} />}
          isDisabled={!d.catalog}
          onClick={d.applyAuto}
        />
      )}
      {!d.comparing && (
        <Button
          label="Compare two setups"
          variant="secondary"
          isDisabled={d.blockers.length > 0}
          onClick={d.compare}
        />
      )}
      <Button
        label={d.comparing ? 'Run both' : 'Run analysis'}
        variant="primary"
        isLoading={d.busy}
        isDisabled={d.blockers.length > 0}
        onClick={onRun}
      />
    </HStack>
  )
}

/** The answer: what was queued, its links with their codes, where to go. */
function Queued({
  queued,
  copied,
  onCopied,
  back,
}: {
  queued: QueuedRun
  copied: boolean
  onCopied: () => void
  back?: string
}) {
  const { run, reused, shares, comparison } = queued
  const live = run?.children.find((c) => isLiveRoute(c.analyzerWire))
  return (
    <>
      {run && (
        <Banner
          status={reused ? 'info' : 'success'}
          {...queuedMessage({ run, reused })}
        />
      )}
      {comparison && (
        <Banner
          status={reused ? 'info' : 'success'}
          title={
            reused
              ? 'This comparison was already queued'
              : 'Both runs are queued'
          }
          description={`${comparison.name}: the second starts when the first has ended.`}
        />
      )}
      {shares.length > 0 && (
        <>
          <SharesMade shares={shares} />
          {!copied && (
            <HStack>
              <Button
                label="I have copied the codes"
                variant="primary"
                onClick={onCopied}
              />
            </HStack>
          )}
        </>
      )}
      <HStack gap={4} wrap="wrap" vAlign="center">
        {comparison && (
          <ActionLink href={comparisonHref(comparison.id)}>
            Open the comparison
          </ActionLink>
        )}
        {run && live && (
          <ActionLink href={`/live/${run.id}/${live.analyzerWire}`}>
            Watch the run
          </ActionLink>
        )}
        <ActionLink href="/payload-workbench/results">
          Analysis results
        </ActionLink>
        {back && (
          <ActionLink
            href={back}
          >{`Back to ${pageFor(back.split('?')[0])}`}</ActionLink>
        )}
        <ActionLink href="/analysis/new">Set up another</ActionLink>
      </HStack>
    </>
  )
}
