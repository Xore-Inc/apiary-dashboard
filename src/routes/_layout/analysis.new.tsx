import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { startQuery } from '#/lib/query'
import { recentWorkbenchRunsQuery } from '#/data/resources'
import { Deferred } from '#/components/Deferred'
import { isBackendGap } from '#/lib/backendGap'
import { WorkbenchRuns } from '#/components/analyzers/WorkbenchRuns'
import { ArchiveSelections } from '#/components/ArchiveSelections'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { FileInput } from '@astryxdesign/core/FileInput'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { PageFrame } from '#/components/PageFrame'
import { RunEditor } from '#/components/dialogs/run/RunEditor'
import { FILE_LIMIT_BYTES } from '#/components/dialogs/run/useRunDialog'
import type { RunEditorInit } from '#/components/dialogs/run/useRunDialog'
import { validateNewRun } from '#/lib/newRun'
import type { NewRunSearch } from '#/lib/newRun'
import { formatBytes } from '#/lib/format'
import { useIsAdmin } from '#/lib/session'
import { useHandedState, useTypedText } from '#/lib/useTypedText'

export const Route = createFileRoute('/_layout/analysis/new')({
  ssr: pageSsr,
  validateSearch: validateNewRun,
  // The form needs no data; the recent runs load beside it under their own
  // skeleton (#579), from the operator's one run list.
  loader: ({ context }) => {
    startQuery(context, recentWorkbenchRunsQuery('all'))
  },
  component: NewAnalysisPage,
  pendingComponent: NewAnalysisPage,
})

const FULL_CHIPS = [
  'Any sample',
  'Multiple OS',
  'Custom VM setup',
  'Deep investigation',
  'Full report',
]
const BROWSER_CHIPS = ['Links only', 'Fast check']

const isUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Where an analysis starts: the full behavioral analysis (a link, or a file or
 * email dropped in) and the browser-only check. Every entry opens the run editor
 * on this same page (`?edit=`, lib/newRun.ts) with what was given already in
 * it: the address or the file is handed over here, never through the URL. */
function NewAnalysisPage() {
  const isAdmin = useIsAdmin()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const [given, setGiven] = useHandedState<RunEditorInit>('run input', {})
  const [url, setUrl, urlField] = useTypedText('address')
  const [check, setCheck, checkField] = useTypedText('address to check')
  const wide = useMediaQuery('(min-width: 900px)')
  const description =
    'Run a sample through the analyzers of your choice, or check a link in a browser alone.'
  if (!isAdmin) {
    return (
      <PageFrame title="New analysis" description={description}>
        <EmptyState
          title="Operators start analysis runs"
          description="Your role is read-only. The results of the runs an operator starts appear under Analysis results."
        />
      </PageFrame>
    )
  }
  if (search.edit) {
    const init: RunEditorInit = {
      sample: { hash: search.hash },
      url: { url: given.url, kind: 'url' as const },
      file: { file: given.file, kind: 'file' as const },
      browser: { url: given.url, tab: 'browser' as const },
    }[search.edit]
    return (
      <RunEditor
        key={`${search.edit} ${search.hash ?? ''}`}
        search={search}
        init={init}
        lost={search.edit !== 'sample' && !init.url && !init.file}
      />
    )
  }
  const open = (edit: NewRunSearch['edit'], input: RunEditorInit = {}) => {
    setGiven(input)
    void navigate({ to: '.', search: (prev) => ({ ...prev, edit }) })
  }
  const urlOk = url === '' || isUrl(url)
  const checkOk = check === '' || isUrl(check)
  const zoneA = (
    <VStack gap={3}>
      <Heading level={3}>Analyze a URL</Heading>
      <TextInput
        ref={urlField}
        label="Address"
        value={url}
        onChange={setUrl}
        placeholder="https://example.test/page"
        description="Any link, opened in a live VM."
        status={
          urlOk
            ? undefined
            : {
                type: 'error',
                message:
                  'Enter an address that starts with http:// or https://.',
              }
        }
      />
      <Button
        label="Analyze URL"
        variant="primary"
        isDisabled={!url || !urlOk}
        onClick={() => open('url', { url })}
      />
    </VStack>
  )
  const zoneB = (
    <VStack gap={3}>
      <Heading level={3}>Analyze a file or email (.eml, .msg)</Heading>
      <FileInput
        label="File or email"
        isLabelHidden
        value={null}
        onChange={(f) => f && open('file', { file: f as File })}
        mode="dropzone"
        maxSize={FILE_LIMIT_BYTES}
        placeholder="Drag and drop here, or choose a file"
        description={`Up to ${formatBytes(FILE_LIMIT_BYTES)}. A file the honeypots have not captured is uploaded as an uploaded payload.`}
      />
    </VStack>
  )
  return (
    <PageFrame title="New analysis" description={description}>
      <VStack gap={6} maxWidth={1040}>
        <VStack gap={1}>
          <Heading level={2}>What do you want to analyze?</Heading>
          <Text type="supporting">
            Choose how deep to go. Every route opens the run options with your
            target already in place.
          </Text>
        </VStack>
        <Card padding={5}>
          <VStack gap={4}>
            <HStack gap={3} vAlign="center" wrap="wrap">
              <Heading level={3}>Full behavioral analysis</Heading>
              <StackItem size="fill" />
              <HStack gap={1} wrap="wrap">
                {FULL_CHIPS.map((c) => (
                  <Token key={c} size="sm" label={c} />
                ))}
              </HStack>
            </HStack>
            <HStack
              gap={wide ? 6 : 4}
              vAlign="start"
              wrap={wide ? 'nowrap' : 'wrap'}
            >
              <StackItem size="fill">{zoneA}</StackItem>
              <Text type="supporting">or</Text>
              <StackItem size="fill">{zoneB}</StackItem>
            </HStack>
            <HStack gap={2} vAlign="center">
              <Text type="supporting">Already captured by the honeypots?</Text>
              <Button
                data-replay
                label="Choose a captured sample"
                variant="secondary"
                size="sm"
                onClick={() => open('sample')}
              />
            </HStack>
          </VStack>
        </Card>
        <Card padding={4}>
          <VStack gap={3}>
            <HStack gap={3} vAlign="center" wrap="wrap">
              <Heading level={3}>Browser-only check</Heading>
              <StackItem size="fill" />
              <HStack gap={1} wrap="wrap">
                {BROWSER_CHIPS.map((c) => (
                  <Token key={c} size="sm" label={c} />
                ))}
              </HStack>
            </HStack>
            <Text type="supporting">
              Check a suspicious link in a browser only, without running a file.
            </Text>
            <HStack gap={2} vAlign="end" wrap="wrap">
              <StackItem size="fill">
                <TextInput
                  ref={checkField}
                  label="Address to check"
                  value={check}
                  onChange={setCheck}
                  placeholder="https://example.test/page"
                  status={
                    checkOk
                      ? undefined
                      : {
                          type: 'error',
                          message:
                            'Enter an address that starts with http:// or https://.',
                        }
                  }
                />
              </StackItem>
              <Button
                label="Check link"
                variant="secondary"
                isDisabled={!check || !checkOk}
                onClick={() => open('browser', { url: check })}
              />
            </HStack>
          </VStack>
        </Card>
        <VStack gap={3}>
          <Heading level={2}>Your recent runs</Heading>
          <Deferred query={recentWorkbenchRunsQuery('all')}>
            {(recent) =>
              isBackendGap(recent) ? (
                <Banner
                  status="warning"
                  title="Your runs did not load"
                  description={recent.gap}
                />
              ) : (
                <WorkbenchRuns runs={recent?.runs} />
              )
            }
          </Deferred>
        </VStack>
        <ArchiveSelections />
      </VStack>
    </PageFrame>
  )
}
