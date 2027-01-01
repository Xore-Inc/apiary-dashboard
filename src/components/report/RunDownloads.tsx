// What a run can be downloaded as, and what is in it, before anything is
// (apiary-dashboard#725, APIARY#4700). The small bundle comes first: the
// backend says what it would hold and leave out, and the download names that
// plan. A plan that changed is refused by the backend and has to be confirmed
// again here; the full archive never takes its place.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import type {
  HandoffCategoryWire,
  HandoffFileWire,
  RunHandoffWire,
} from '#/data/contracts/evidence'
import { runHandoffQuery } from '#/data/resources'
import type { RunReportKind } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { formatBytes, formatNumber } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { downloadHandoff } from '#/lib/runHandoff'
import { useIsAdmin } from '#/lib/session'

const STATES: Record<string, { label: string; color: TokenColor }> = {
  included: { label: 'Included', color: 'green' },
  omitted: { label: 'Left out', color: 'default' },
  review: { label: 'Left out, to be reviewed', color: 'orange' },
}
const CATEGORIES: Record<string, string> = {
  verdict: 'Verdict and score',
  'run-times': 'Run times',
  platform: 'Platform',
  'attack-techniques': 'ATT&CK techniques',
  'indicator-hashes': 'Hashes',
  'indicator-addresses': 'Public addresses',
  'indicator-domains': 'Domain names',
  'indicator-urls': 'URLs',
  'indicator-file-paths': 'File paths',
  'indicator-registry-keys': 'Registry keys',
  'indicator-mutexes': 'Mutexes',
  signatures: 'Signature texts',
  'sample-name': 'Name of the sample',
  'file-type': 'File type',
  'run-record': 'The run’s full record',
  'sample-file': 'The sample itself',
  captures: 'Captures',
  'model-summary': 'Summary by the local LLM',
  'detection-rules': 'Detection rules',
}
const REASONS: Record<string, string> = {
  listed: 'Allowed in this bundle',
  'free-text': 'Free text can contain anything',
  'not-a-listed-form': 'Not in a form this bundle allows',
  'may-carry-credentials': 'Can contain credentials',
  'may-name-the-analysis-environment': 'Can name the analysis environment',
  'may-be-an-internal-name': 'Can be an internal name',
  'own-address': 'One of our own addresses',
  'own-name': 'One of our own names',
  'reverse-name-of-an-address': 'Only an address written backwards',
  'own-addresses-not-configured':
    'The list of our own addresses is not set, so none is passed on',
  'own-names-not-configured':
    'The list of our own names is not set, so none is passed on',
  'never-in-this-profile': 'Never part of this bundle',
}

const categoryColumns: TableColumn<HandoffCategoryWire>[] = [
  {
    key: 'category',
    header: 'Contents',
    width: proportional(2, { minWidth: 160 }),
    renderCell: (row) => (
      <Text>{CATEGORIES[row.category] ?? row.category}</Text>
    ),
  },
  {
    key: 'state',
    header: 'In the bundle',
    width: proportional(2, { minWidth: 176 }),
    renderCell: (row) => (
      <Token
        size="sm"
        color={(STATES[row.state] as { color: TokenColor } | undefined)?.color}
        label={
          (STATES[row.state] as { label: string } | undefined)?.label ??
          row.state
        }
      />
    ),
  },
  {
    key: 'count',
    header: 'Count',
    width: pixel(112),
    align: 'end',
    renderCell: (row) => (
      <Text type="supporting">
        {row.count === null ? 'Not counted' : formatNumber(row.count)}
      </Text>
    ),
  },
  {
    key: 'reason',
    header: 'Why',
    width: proportional(3, { minWidth: 200 }),
    renderCell: (row) => (
      <Text type="supporting">{REASONS[row.reason] ?? row.reason}</Text>
    ),
  },
]

const fileColumns: TableColumn<HandoffFileWire>[] = [
  {
    key: 'path',
    header: 'File',
    width: proportional(2, { minWidth: 200 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text type="code">{row.path}</Text>
        <Text type="supporting">{row.what}</Text>
      </VStack>
    ),
  },
  {
    key: 'bytes',
    header: 'Size',
    width: pixel(96),
    align: 'end',
    renderCell: (row) => (
      <Text type="supporting">{formatBytes(row.bytes)}</Text>
    ),
  },
  {
    key: 'sha256',
    header: 'SHA-256',
    width: proportional(3, { minWidth: 240 }),
    renderCell: (row) => (
      <Text type="code" wordBreak="break-all">
        {row.sha256}
      </Text>
    ),
  },
]

const rowKey = (row: HandoffCategoryWire) =>
  `${row.category} ${row.state} ${row.reason}`

function Preview({ plan }: { plan: RunHandoffWire }) {
  return (
    <VStack gap={4}>
      <Text type="supporting">
        {`Profile ${plan.profile}, revision ${plan.revision}.`}
      </Text>
      <VStack gap={2}>
        <Heading level={4} accessibilityLevel={3}>
          What is included and left out
        </Heading>
        <Table
          data={plan.categories}
          columns={categoryColumns}
          idKey={rowKey}
          density="compact"
          verticalAlign="top"
          aria-label="What is included and left out"
        />
      </VStack>
      <VStack gap={2}>
        <Heading level={4} accessibilityLevel={3}>
          Files
        </Heading>
        <Table
          data={plan.files}
          columns={fileColumns}
          idKey="path"
          density="compact"
          verticalAlign="top"
          aria-label="Files"
        />
      </VStack>
      <VStack gap={1}>
        <Heading level={4} accessibilityLevel={3}>
          Checking the files
        </Heading>
        <Text>
          The bundle also has a manifest.json with this same list. Compare the
          SHA-256 of each unpacked file with it.
        </Text>
        <Text>{plan.integrity}</Text>
      </VStack>
    </VStack>
  )
}

function SmallBundle({ kind, id }: { kind: RunReportKind; id: string }) {
  const read = useQuery({
    ...runHandoffQuery(kind, id),
    // The run may have changed since the page was last open.
    refetchOnMount: 'always',
  })
  const plan = orPending(read.data)
  const error = orPending(read.error)
  // The plan the administrator has looked at. Another one, whoever noticed the
  // change, is not downloaded before it is confirmed.
  const [confirmed, setConfirmed] = useState<string>()
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [failure, setFailure] = useState<string>()
  if (plan && confirmed === undefined) setConfirmed(plan.plan)
  const changed =
    plan && confirmed !== undefined && confirmed !== plan.plan
      ? plan
      : undefined

  const download = async (approved: string) => {
    setState('busy')
    setFailure(undefined)
    try {
      const answer = await downloadHandoff(kind, id, approved)
      setState(answer === 'saved' ? 'done' : 'idle')
      if (answer === 'changed') {
        setFailure(
          'The run or the rules changed since this preview. Nothing was downloaded.',
        )
        await read.refetch()
      }
    } catch (reason) {
      setState('idle')
      setFailure(
        `${reason instanceof Error ? reason.message : String(reason)} Nothing was downloaded.`,
      )
    }
  }

  if (error)
    return (
      <Banner
        status="error"
        title="The preview did not load"
        description={`${describeError(error)} Without it the small bundle cannot be downloaded.`}
        endContent={
          <Button
            label="Try again"
            size="sm"
            variant="secondary"
            onClick={() => void read.refetch()}
          />
        }
      />
    )
  if (plan === undefined) return <Skeleton height={320} />
  if (plan === null)
    return <Text>The backend offers no small bundle for this run.</Text>
  return (
    <VStack gap={4}>
      <Text>
        For passing results on inside the organisation. It holds only the facts
        listed below, never the sample or a capture. Downloading it sends it to
        nobody, and the download is written to the audit log.
      </Text>
      {failure && (
        <Banner
          status="error"
          title="The small bundle was not downloaded"
          description={failure}
        />
      )}
      {changed && (
        <Banner
          status="warning"
          title="The contents changed"
          description="The lists below are new. Check them again before you download."
          endContent={
            <Button
              label="Use the new contents"
              size="sm"
              variant="secondary"
              onClick={() => {
                setConfirmed(changed.plan)
                setFailure(undefined)
                setState('idle')
              }}
            />
          }
        />
      )}
      <Preview plan={plan} />
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button
          label="Download the small bundle (zip)"
          variant="primary"
          isLoading={state === 'busy'}
          isDisabled={changed !== undefined}
          onClick={() => void download(plan.plan)}
        />
        <Text type="supporting" role="status">
          {state === 'done' ? 'Downloaded with the contents shown here.' : ''}
        </Text>
      </HStack>
    </VStack>
  )
}

/** A run's two downloads, for administrators; anyone else asks for nothing. */
export function RunDownloads({
  kind,
  id,
  zipHref,
}: {
  kind: RunReportKind
  id: string
  zipHref: string
}) {
  if (!useIsAdmin())
    return (
      <EmptyState
        title="For administrators"
        description="A run’s data is downloaded by administrators only."
      />
    )
  return (
    <VStack gap={4}>
      <Panel title="Small bundle: report only">
        <SmallBundle key={`${kind} ${id}`} kind={kind} id={id} />
      </Panel>
      <Panel title="Full archive: all data of the run">
        <VStack gap={3}>
          <Text>
            The full record, the output of the local LLM, every capture, the
            logs and the sample, with a manifest. Its contents and size are not
            known before it is built.
          </Text>
          <Text>
            Confidential: it can name the analysis environment and contain
            credentials from captures.
          </Text>
          <Text>
            Dangerous files: malicious content is encrypted with the password
            infected. Unpack it only on a machine meant for that.
          </Text>
          <ActionLink href={zipHref}>Download all data (zip)</ActionLink>
        </VStack>
      </Panel>
    </VStack>
  )
}
