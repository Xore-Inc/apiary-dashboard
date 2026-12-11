// The run report's local-LLM areas (APIARY#4146): the summary with
// recommendations, and the Sigma rules that passed the linter. Both are jobs on
// the shared GPU queue: an administrator asks for one, the drainer runs it when
// the card has room, and the page reads the job back through TanStack Query,
// asking again every few seconds only while the job waits or runs. Everything
// the model wrote is shown whole.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Heading } from '@astryxdesign/core/Heading'
import { Markdown } from '@astryxdesign/core/Markdown'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Panel } from '#/components/DashboardBlocks'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { runReportLlmQuery } from '#/data/resources'
import { requestRunReportLlmWrite } from '#/data/writes'
import type { RunReportLlm, RunReportLlmJob, RunReportTask } from '#/data/types'
import { formatDateTime, formatNumber } from '#/lib/format'
import { useDataMutation } from '#/lib/mutation'
import { useIsAdmin } from '#/lib/session'
import { useGuardedAction } from '#/lib/useGuardedAction'
import type { RunReportModel } from '#/lib/runReportModel'
import { saveFile } from '#/components/report/ResultsMenu'

/** How often the page asks again while a job waits or runs. */
const PENDING_REFETCH_MS = 5000

const WHAT: Record<
  RunReportTask,
  { title: string; noun: string; model: string }
> = {
  summary: {
    title: 'Summary and recommendations',
    noun: 'summary',
    model: 'the Rev·Deck model',
  },
  sigma: {
    title: 'Sigma rules',
    noun: 'Sigma rules',
    model: 'the rules model',
  },
}

const pending = (job: RunReportLlmJob | null | undefined) =>
  job?.status === 'queued' ||
  job?.status === 'running' ||
  job?.status === 'claimed'

/** The run's local-LLM jobs, read again while one of them waits or runs. */
export function useRunReportLlm(model: RunReportModel) {
  return useQuery({
    ...runReportLlmQuery(model.reportKind, model.reportId),
    refetchInterval: (query) => {
      const data: RunReportLlm | undefined = query.state.data
      return data && (pending(data.summary) || pending(data.sigma))
        ? PENDING_REFETCH_MS
        : false
    },
  })
}

function JobState({
  job,
  task,
}: {
  job: RunReportLlmJob
  task: RunReportTask
}) {
  const waiting =
    job.status === 'queued'
      ? `Waiting for the GPU${job.queueAhead ? `: ${formatNumber(job.queueAhead)} job(s) ahead` : ''}. It runs when the card has room, after interactive work.`
      : job.status === 'running'
        ? `${task === 'sigma' ? 'Writing and linting the rules' : 'Writing the summary'} since ${formatDateTime(job.startedAt)}.`
        : ''
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <RunStateToken state={job.status} />
        <Text type="code">{job.model}</Text>
        {job.finishedAt ? (
          <Text type="supporting">{`finished ${formatDateTime(job.finishedAt)}`}</Text>
        ) : (
          <Text type="supporting">{`asked ${formatDateTime(job.requestedAt)}`}</Text>
        )}
      </HStack>
      {waiting && <Text type="supporting">{waiting}</Text>}
      {job.status === 'failed' && (
        <Banner
          status="error"
          title={`The ${WHAT[task].noun} could not be made`}
          description={job.error || 'The drainer recorded no reason.'}
          collapsible={false}
        />
      )}
      {job.status === 'aborted' && (
        <Banner
          status="info"
          title="Aborted"
          description="The job was aborted from the GPU queue before it ran."
          collapsible={false}
        />
      )}
    </VStack>
  )
}

function GenerateButton({
  model,
  task,
  job,
}: {
  model: RunReportModel
  task: RunReportTask
  job: RunReportLlmJob | null
}) {
  const isAdmin = useIsAdmin()
  const write = useDataMutation(requestRunReportLlmWrite())
  const { error, guard } = useGuardedAction()
  const [busy, setBusy] = useState(false)
  if (pending(job)) return null
  if (!isAdmin)
    return job ? null : (
      <Text type="supporting">{`No ${WHAT[task].noun} yet. An administrator can ask the local model for one.`}</Text>
    )
  return (
    <VStack gap={1}>
      <Button
        label={
          job
            ? `Make the ${WHAT[task].noun} again`
            : `Make the ${WHAT[task].noun}`
        }
        variant={job ? 'secondary' : 'primary'}
        size="sm"
        isLoading={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await guard(() =>
              write.mutateAsync([model.reportKind, model.reportId, task]),
            )
          } finally {
            setBusy(false)
          }
        }}
      />
      {error && <Text type="supporting">{error}</Text>}
    </VStack>
  )
}

function SummaryBody({ job }: { job: RunReportLlmJob }) {
  const summary = job.summary
  if (!summary) return null
  return (
    <VStack gap={3}>
      {summary.cutByTokenLimit && (
        <Banner
          status="warning"
          title="The model stopped at its token limit"
          description="What it wrote until then is shown; the last section may end early."
          collapsible={false}
        />
      )}
      <Markdown headingLevelStart={3} contentWidth="100%">
        {summary.text}
      </Markdown>
      <Text type="supporting">
        {[
          `Written by ${job.model} on this host`,
          summary.seconds !== null ? `in ${summary.seconds} s` : '',
          summary.outputTokens !== null
            ? `${formatNumber(summary.outputTokens)} tokens`
            : '',
          summary.evidenceCut
            ? 'long parts of the run were shortened to fit the model'
            : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <HStack gap={2}>
        <Button
          label="Download the summary (Markdown)"
          size="sm"
          variant="secondary"
          onClick={() =>
            saveFile(
              'summary-and-recommendations.md',
              summary.text,
              'text/markdown',
            )
          }
        />
      </HStack>
    </VStack>
  )
}

function SigmaBody({ job }: { job: RunReportLlmJob }) {
  const sigma = job.sigma
  if (!sigma) return null
  const all = sigma.rules.map((r) => r.rule).join('---\n')
  return (
    <VStack gap={4}>
      <Text type="supporting">
        {`${formatNumber(sigma.rules.length)} rule(s) passed the Sigma linter (${sigma.linter.tool || 'pySigma'}${sigma.linter.pysigma ? ` ${sigma.linter.pysigma}` : ''}, ${formatNumber(sigma.linter.validators)} validators${sigma.linter.attackData ? `, ATT&CK tags checked against ${sigma.linter.attackData}` : ''}); ${formatNumber(sigma.rejected.length)} rejected and not offered.`}
      </Text>
      {sigma.rules.length === 0 && (
        <Banner
          status="warning"
          title="No rule passed the linter"
          description="The model was asked twice; nothing it wrote is offered. The reasons are listed below."
          collapsible={false}
        />
      )}
      {sigma.rules.map((rule) => (
        <VStack key={rule.rule} gap={2}>
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Heading level={4} accessibilityLevel={3}>
              {rule.title}
            </Heading>
            {rule.level && <Token size="sm" label={rule.level} />}
            <Token size="sm" color="green" label="linter passed" />
          </HStack>
          <CodeBlock
            code={rule.rule}
            language="yaml"
            title={`${rule.title}.yml`}
            width="100%"
            isWrapped
          />
          <MetadataList orientation="vertical">
            <MetadataListItem label="Log source">
              {Object.entries(rule.logsource)
                .map(([k, v]) => `${k}: ${v}`)
                .join(', ') || '—'}
            </MetadataListItem>
            <MetadataListItem label="Elasticsearch query">
              <Text type="code">{rule.query.join(' OR ') || '—'}</Text>
            </MetadataListItem>
            {rule.warnings.length > 0 && (
              <MetadataListItem label="Linter notes">
                {rule.warnings.join('; ')}
              </MetadataListItem>
            )}
          </MetadataList>
        </VStack>
      ))}
      {sigma.rules.length > 0 && (
        <HStack gap={2}>
          <Button
            label="Download the rules (YAML)"
            size="sm"
            variant="secondary"
            onClick={() => saveFile('sigma-rules.yml', all, 'application/yaml')}
          />
        </HStack>
      )}
      {sigma.rejected.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold">Rejected by the linter (not offered)</Text>
          {sigma.rejected.map((r, i) => (
            <Text
              key={`${r.title}-${i}`}
              type="supporting"
            >{`${r.title || `Rule ${i + 1}`}: ${r.errors.join('; ')}`}</Text>
          ))}
        </VStack>
      )}
      <Text type="supporting">{`Written by ${job.model} on this host${sigma.seconds !== null ? ` in ${sigma.seconds} s` : ''}${sigma.evidenceCut ? ' · long parts of the run were shortened to fit the model' : ''}.`}</Text>
    </VStack>
  )
}

/** One local-LLM area of the report: its state, its button, and what the model wrote. */
export function ReportLlmPanel({
  model,
  task,
}: {
  model: RunReportModel
  task: RunReportTask
}) {
  const { data, error } = useRunReportLlm(model)
  const job = data ? data[task] : null
  return (
    <Panel
      title={WHAT[task].title}
      action={<GenerateButton model={model} task={task} job={job} />}
    >
      <VStack gap={3}>
        <Text type="supporting">
          {task === 'summary'
            ? 'Written by the local model from this run’s record. Nothing leaves this host. Check what it says against the report before acting on it.'
            : 'Written by the local model from this run’s record and checked by the Sigma linter before they are offered. Nothing leaves this host.'}
        </Text>
        {error && (
          <Banner
            status="error"
            title="The jobs could not be read"
            description={String(error)}
            collapsible={false}
          />
        )}
        {job && <JobState job={job} task={task} />}
        {job &&
          (task === 'summary' ? (
            <SummaryBody job={job} />
          ) : (
            <SigmaBody job={job} />
          ))}
      </VStack>
    </Panel>
  )
}
